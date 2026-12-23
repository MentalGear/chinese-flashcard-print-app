// Sync between paired devices, through public Nostr relays, without accounts.
//
// Each collection is one encrypted, signed Nostr event (kind 30078, an app's
// replaceable data), split into parts when large. Relays keep the latest
// version per collection. Every device merges what it receives card by card
// (merge.ts) and publishes any collection whose merged version differs from
// what the relays have. That one rule covers changes made here, changes made
// offline, a newly paired device's own cards, and a relay that missed an
// update: all converge.
//
// Nothing is published until at least one relay has sent what it stores, so
// a device never replaces a newer version it hasn't seen yet.
import type { AppState, Collection } from "./storage.ts"
import { mergeCollection, metaWins, stable, type Entry } from "./merge.ts"
import { cleanMemory, isShardId, mergeMemory, shardId, shards, type Memory } from "./memory.ts"
import { currentLog, isLogId, mergeIncomingPart } from "./reviewlog.ts"
import { checkClock, observeTime, trueNow } from "./changes.ts"
import * as storage from "./storage.ts"
import { RelaySet, type NostrEvent, type RelayStatus } from "./relay.ts"
import {
    deriveKeys,
    fromBase64Url,
    labelFor,
    parsePart,
    seal,
    splitSealed,
    toBase64Url,
    unseal,
    type Part,
    type SyncKeys,
} from "./sync-crypto.ts"

/** Widely used public relays that accept app data from anyone. */
export const DEFAULT_RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net"]
const KIND = 30078
const RECORD = "sync"
/** Kept in localStorage so tests (or a self-hosted relay) can replace the list. */
const RELAYS_OVERRIDE = "chinese-cards-sync-relays"

export type PairMethod = "passkey" | "code"
interface SyncRecord {
    secret: string
    method: PairMethod
    pairedAt: number
}

export interface SyncInfo {
    on: boolean
    method?: PairMethod
    relays: { url: string; status: RelayStatus; detail: string }[]
    /** Time the relays last confirmed a published change, or sent one. */
    lastSynced?: number
    /** Collections waiting to be published (no relay reachable). */
    waiting: number
}

interface Hooks {
    /** The app's data now (read at the moment of use). */
    current(): AppState
    /** Merges incoming collections into the app's data, saves and redraws
     *  (or queues them, while a card is being edited). */
    applyIncoming(incoming: Entry[], removed: Record<string, number>, memory: Memory): void
    /** True while incoming changes wait to be merged: nothing is published
     *  then, or the unmerged copy would go out. */
    pending(): boolean
}

let hooks: Hooks | null = null
let record: SyncRecord | null = null
let keys: SyncKeys | null = null
let pubkey = ""
let relays: RelaySet | null = null
let nostr: typeof import("nostr-tools/pure") | null = null
// Nothing is read or published until every relay that could be reached has
// sent what it stores (or STORED_WAIT_MS has passed since the first did):
// publishing after the first, fastest relay could replace a newer version
// that a slower one holds and this device hasn't seen yet.
const STORED_WAIT_MS = 5000
let stored = false
let storedTimer: ReturnType<typeof setTimeout> | null = null
let lastSynced: number | undefined
let waiting = 0
// Bumped when sync stops, so work begun for an earlier pairing ends.
let epoch = 0

// Every version received, per collection label and generation (a version's
// parts share a generation), so that every complete version any relay holds
// is merged, not only the newest one.
type Version = { at: number; count: number; data: Map<number, string> }
const versions = new Map<string, Map<string, Version>>()
const opened = new Set<string>() // label:gen already merged
const verified = new Set<string>() // event ids whose signature checked out
const labelAt = new Map<string, number>() // label -> newest created_at seen
// Per collection id, the canonical text of the version the relays hold
// (the newest received or published).
const onRelays = new Map<string, { text: string; at: number }>()
const labels = new Map<string, string>() // collection id -> label
// The newest signed event per d tag (received or published), and per relay
// the event ids it is known to hold since it last connected. A relay missing
// the newest event (it lost it, was offline, or refused it) is sent a copy:
// one relay having it is not enough, as a device may reach only another.
const latest = new Map<string, NostrEvent>()
const seenOn = new Map<string, Set<string>>()
const storedRelays = new Set<string>()
const seen = (relay: string) => seenOn.get(relay) ?? (seenOn.set(relay, new Set()), seenOn.get(relay)!)

const listeners = new Set<(info: SyncInfo) => void>()
export function onSyncChange(f: (info: SyncInfo) => void): () => void {
    listeners.add(f)
    return () => listeners.delete(f)
}
export function syncInfo(): SyncInfo {
    return { on: !!record, method: record?.method, relays: relays?.status() ?? [], lastSynced, waiting }
}
function notify() {
    const info = syncInfo()
    listeners.forEach((f) => f(info))
}

function relayUrls(): string[] {
    try {
        const list = JSON.parse(localStorage.getItem(RELAYS_OVERRIDE) || "null")
        if (Array.isArray(list) && list.length && list.every((u) => typeof u === "string" && /^wss?:\/\//.test(u))) return list
    } catch (err) {
        console.warn("Sync: ignoring an unreadable relay list", err)
    }
    return DEFAULT_RELAYS
}

/** Called once the cards are loaded: resumes sync if this device is paired. */
export async function initSync(h: Hooks) {
    hooks = h
    try {
        record = (await storage.readRecord<SyncRecord>(RECORD)) ?? null
    } catch (err) {
        console.error("Sync: could not read the pairing", err)
        record = null
    }
    if (record) await start()
}

/** Pairs this device (a new secret, or one from another device) and starts. */
export async function turnOn(secret: Uint8Array, method: PairMethod) {
    stop()
    record = { secret: toBase64Url(secret), method, pairedAt: Date.now() }
    await storage.writeRecord(RECORD, record)
    await start()
}

/** Unpairs this device. Its cards stay; other devices keep syncing. */
export async function turnOff() {
    stop()
    record = null
    await storage.writeRecord(RECORD, undefined)
    notify()
}

/** The pairing secret, to show as a QR code or link on this device. */
export function pairingSecret(): Uint8Array | null {
    return record ? fromBase64Url(record.secret) : null
}

function stop() {
    epoch++
    relays?.close()
    relays = null
    keys = null
    stored = false
    if (storedTimer) clearTimeout(storedTimer)
    storedTimer = null
    if (sendTimer) clearTimeout(sendTimer)
    sendTimer = null
    if (readTimer) clearTimeout(readTimer)
    readTimer = null
    waiting = 0
    versions.clear()
    opened.clear()
    verified.clear()
    labelAt.clear()
    onRelays.clear()
    labels.clear()
    latest.clear()
    seenOn.clear()
    storedRelays.clear()
}

async function start() {
    if (!record) return
    const run = epoch
    const [k] = await Promise.all([deriveKeys(fromBase64Url(record.secret)), checkClock()])
    nostr ??= await import("nostr-tools/pure")
    if (run !== epoch) return
    keys = k
    pubkey = nostr.getPublicKey(k.signing)
    relays = new RelaySet(relayUrls(), { kinds: [KIND], authors: [pubkey] }, {
        onEvent: received,
        onStored: (relay) => {
            storedRelays.add(relay)
            if (stored) return scheduleRead()
            const pendingRelays = relays?.status().filter((r) => r.status !== "offline" && !storedRelays.has(r.url)) ?? []
            if (pendingRelays.length === 0) return allStored()
            storedTimer ??= setTimeout(allStored, STORED_WAIT_MS)
        },
        onStatus: (relay, status) => {
            // A new connection sends everything again: start its record afresh.
            if (status !== "connected") {
                seenOn.delete(relay)
                storedRelays.delete(relay)
                // A relay going offline may be the one everything waited for.
                if (!stored && storedRelays.size && relays?.status().every((r) => r.status === "offline" || storedRelays.has(r.url))) allStored()
            }
            notify()
        },
    })
    notify()
}

function allStored() {
    if (storedTimer) clearTimeout(storedTimer)
    storedTimer = null
    if (stored) return
    stored = true
    scheduleRead()
}

// ── receiving ───────────────────────────────────────────────────────────────

function received(ev: NostrEvent, relay: string) {
    if (!nostr || ev.pubkey !== pubkey || ev.kind !== KIND) return
    const d = ev.tags.find((t) => t[0] === "d")?.[1]
    const m = d?.match(/^([A-Za-z0-9_-]{22})\.(\d{1,4})$/)
    const part = parsePart(ev.content)
    if (!m || !part || part.index !== Number(m[2])) return
    // Verified once per exact event: the id, signature and date together (an
    // id alone could come back from a relay with other fields changed).
    const sig = `${ev.id}:${ev.sig}:${ev.created_at}`
    if (!verified.has(sig)) {
        if (!nostr.verifyEvent(ev)) {
            console.warn("Sync: dropped an event with a bad signature")
            return
        }
        verified.add(sig)
    }
    seen(relay).add(ev.id)
    const label = m[1]!
    const known = latest.get(d!)
    if (!known || newer(ev, known)) latest.set(d!, ev)
    labelAt.set(label, Math.max(labelAt.get(label) ?? 0, ev.created_at))
    if (opened.has(`${label}:${part.gen}`)) return
    const gens = versions.get(label) ?? new Map<string, Version>()
    const v = gens.get(part.gen) ?? { at: ev.created_at, count: part.count, data: new Map() }
    if (v.count !== part.count) return
    v.at = Math.max(v.at, ev.created_at)
    v.data.set(part.index, part.data)
    gens.set(part.gen, v)
    versions.set(label, gens)
    if (stored) scheduleRead()
}

// Which of two versions of a replaceable event a relay keeps (NIP-01).
const newer = (a: NostrEvent, b: NostrEvent) => a.created_at > b.created_at || (a.created_at === b.created_at && a.id < b.id)

/** Sends each relay that has sent what it stores the newest events it lacks. */
async function repair() {
    if (!relays) return
    const run = epoch
    const connected = new Set(relays.status().filter((r) => r.status === "connected").map((r) => r.url))
    for (const relay of storedRelays) {
        if (!connected.has(relay)) continue
        for (const ev of latest.values()) {
            if (run !== epoch || !relays) return
            if (seen(relay).has(ev.id)) continue
            const ok = await relays.publish(ev, [relay])
            if (ok.length) seen(relay).add(ev.id)
        }
    }
}

let readTimer: ReturnType<typeof setTimeout> | null = null
function scheduleRead() {
    if (readTimer) clearTimeout(readTimer)
    readTimer = setTimeout(() => {
        readTimer = null
        readAll().catch((err) => console.error("Sync: reading failed", err))
    }, 300)
}

/** Decrypts every complete version not read yet and merges them all. */
async function readAll() {
    if (!keys || !hooks) return
    const k = keys
    const run = epoch
    const byId = new Map<string, Entry>()
    const removed: Record<string, number> = {}
    let memory: Memory = Object.create(null)
    let any = false
    for (const [label, gens] of versions) {
        // Oldest first, so the newest version decides what the relays hold.
        for (const [gen, v] of [...gens].sort((a, b) => a[1].at - b[1].at)) {
            if (v.data.size < v.count) continue
            const sealed = Array.from({ length: v.count }, (_, i) => v.data.get(i)!).join("")
            opened.add(`${label}:${gen}`)
            gens.delete(gen)
            let payload: any
            try {
                payload = await unseal(k, sealed, label)
            } catch (err) {
                console.warn("Sync: could not decrypt a collection (made with another pairing?)", err)
                continue
            }
            if (run !== epoch) return
            const parsed = readPayload(payload)
            if (!parsed) continue
            labels.set(parsed.id, label)
            const held = onRelays.get(parsed.id)
            if (!held || v.at >= held.at) onRelays.set(parsed.id, { text: parsed.canonical, at: v.at })
            any = true
            if (parsed.log) {
                // A part of the review log (reviewlog.ts): counts only grow,
                // so it merges by the larger count, in any order.
                void mergeIncomingPart(parsed.log, parsed.id)
                continue
            }
            if (parsed.memory) {
                // A part of the study progress (memory.ts): merged per word.
                const part = cleanMemory(parsed.memory)
                for (const v of Object.values(part)) observeTime(v.at)
                memory = mergeMemory(memory, part).memory
                continue
            }
            if (parsed.removed != null) {
                removed[parsed.id] = Math.max(removed[parsed.id] ?? 0, parsed.removed)
                observeTime(parsed.removed)
                continue
            }
            // The stored data is cleaned the same way as a loaded backup.
            const col = storage.cleanCollection(parsed.col)
            if (!col) continue
            col.id = parsed.id
            observeTimes(col)
            const e: Entry = { name: parsed.name, archived: parsed.archived, col }
            const prev = byId.get(parsed.id)
            if (!prev) byId.set(parsed.id, e)
            else {
                // Two versions of one collection: merged like any two copies.
                const meta = metaWins(e, prev) ? e : prev
                byId.set(parsed.id, { name: meta.name, archived: meta.archived, col: mergeCollection(prev.col, e.col).col })
            }
        }
        if (!gens.size) versions.delete(label)
    }
    if (any) {
        lastSynced = Date.now()
        hooks.applyIncoming([...byId.values()], removed, memory)
    }
    notify()
    scheduleSend(0)
}

// Times from other devices move this device's change clock forward.
function observeTimes(col: Collection) {
    observeTime(col.metaUpdatedAt)
    for (const c of col.cards) {
        observeTime(c.updatedAt)
        observeTime(c.reviewUpdatedAt)
    }
    for (const t of Object.values(col.deleted ?? {})) observeTime(t)
}

function readPayload(p: any): { id: string; canonical: string; removed?: number; name: string; archived: boolean; col?: Collection; memory?: Memory; log?: any } | null {
    if (!p || p.v !== 1 || typeof p.id !== "string") return null
    if (isLogId(p.id)) return p.log && typeof p.log === "object" ? { id: p.id, log: p.log, name: "", archived: false, canonical: canonical(p) } : null
    if (isShardId(p.id)) return p.memory && typeof p.memory === "object" ? { id: p.id, memory: p.memory, name: "", archived: false, canonical: canonical(p) } : null
    if (typeof p.removed === "number") return { id: p.id, removed: p.removed, name: "", archived: false, canonical: canonical(p) }
    if (typeof p.name !== "string" || !p.name.trim() || !p.col || !Array.isArray(p.col.cards)) return null
    return { id: p.id, name: p.name, archived: !!p.archived, col: { ...p.col, id: p.id }, canonical: canonical(p) }
}

// ── publishing ──────────────────────────────────────────────────────────────

/** The same text for the same content, whatever the order of cards or of
 *  keys (merging rebuilds objects; two devices holding the same content
 *  must agree that it is the same, or both republish it forever). */
function canonical(p: any): string {
    if (p.removed != null) return stable({ id: p.id, removed: p.removed })
    if (p.memory) return stable({ id: p.id, memory: p.memory })
    if (p.log) return stable({ id: p.id, log: p.log })
    const cards = [...p.col.cards].sort((a: any, b: any) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    return stable({ id: p.id, name: p.name, archived: !!p.archived, col: { ...p.col, id: undefined, cards } })
}

function payloads(state: AppState) {
    const out: any[] = []
    const add = (map: Record<string, Collection>, archived: boolean) => {
        for (const [name, col] of Object.entries(map)) if (col.id) out.push({ v: 1, id: col.id, name, archived, col: { ...col, id: undefined } })
    }
    add(state.collections, false)
    add(state.archivedCollections, true)
    // Study progress, in its parts (memory.ts); an empty part isn't sent.
    shards(state.memory ?? {}).forEach((part, i) => {
        if (Object.keys(part).length) out.push({ v: 1, id: shardId(i), memory: part })
    })
    // The review log, in its parts (reviewlog.ts).
    for (const [id, part] of Object.entries(currentLog())) out.push({ v: 1, id, log: part })
    const live = new Set(out.map((p) => p.id))
    // A removal is published only for collections the relays hold.
    for (const [id, t] of Object.entries(state.removedCollections ?? {})) {
        if (!live.has(id) && onRelays.has(id)) out.push({ v: 1, id, removed: t })
    }
    return out
}

let sendTimer: ReturnType<typeof setTimeout> | null = null
let sendAt = 0
let sending = false
/** Publishes what differs from the relays, `delay` ms from now (or sooner,
 *  if a publish is already due earlier: changes in a row wait at most the
 *  first one's delay). */
export function scheduleSend(delay = 3000) {
    if (!relays) return
    if (sendTimer && sendAt <= Date.now() + delay) return
    if (sendTimer) clearTimeout(sendTimer)
    sendAt = Date.now() + delay
    sendTimer = setTimeout(() => {
        sendTimer = null
        sendAll().catch((err) => console.error("Sync: publishing failed", err))
    }, delay)
}

async function sendAll() {
    if (!stored || !keys || !nostr || !relays || !hooks) return
    if (sending || readTimer) return scheduleSend(500)
    // Incoming changes not merged yet (a card is being edited): publishing
    // now would send the copy without them.
    if (hooks.pending()) return scheduleSend(2000)
    const run = epoch
    sending = true
    try {
        const todo = payloads(hooks.current()).filter((p) => onRelays.get(p.id)?.text !== canonical(p))
        waiting = todo.length
        notify()
        for (const p of todo) {
            if (run !== epoch || !relays) return
            // What is sent is fixed now: cards are changed in place, and an
            // edit made while the relays answer must not be recorded as sent.
            const snap = JSON.parse(JSON.stringify(p))
            const text = canonical(snap)
            const at = await publish(snap)
            if (run !== epoch) return
            if (at) {
                onRelays.set(p.id, { text, at })
                waiting--
                lastSynced = Date.now()
                notify()
            }
        }
    } finally {
        sending = false
    }
    // Relays missing the newest version of anything get a copy.
    await repair().catch((err) => console.error("Sync: repairing a relay failed", err))
    // Refused or not answered (rate limits, a dropped connection): try again later.
    if (waiting && run === epoch) scheduleSend(30000)
}

/** Publishes one collection; returns its created_at if every part was stored somewhere. */
async function publish(p: any): Promise<number | 0> {
    const k = keys!
    const label = labels.get(p.id) ?? (await labelFor(k, p.id))
    labels.set(p.id, label)
    const sealed = await seal(k, p, label)
    const gen = toBase64Url(crypto.getRandomValues(new Uint8Array(6)))
    // Replaceable events: the newer created_at stays. Above any version seen
    // for this collection, so a device whose clock is behind (or another
    // device's ahead) still replaces what it has merged.
    const at = Math.max(Math.floor(trueNow() / 1000), (labelAt.get(label) ?? 0) + 1)
    labelAt.set(label, at)
    opened.add(`${label}:${gen}`)
    let ok = true
    for (const [i, content] of splitSealed(sealed, gen).entries()) {
        const ev = nostr!.finalizeEvent({ kind: KIND, created_at: at, tags: [["d", `${label}.${i}`]], content }, k.signing) as NostrEvent
        verified.add(`${ev.id}:${ev.sig}:${ev.created_at}`)
        latest.set(`${label}.${i}`, ev)
        const storedOn = await relays!.publish(ev)
        for (const url of storedOn) seen(url).add(ev.id)
        if (!storedOn.length) ok = false
    }
    return ok ? at : 0
}
