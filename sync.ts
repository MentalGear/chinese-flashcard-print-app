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
    /** Merges incoming collections into the app's data, saves and redraws. */
    applyIncoming(incoming: AppState): void
}

let hooks: Hooks | null = null
let record: SyncRecord | null = null
let keys: SyncKeys | null = null
let pubkey = ""
let relays: RelaySet | null = null
let nostr: typeof import("nostr-tools/pure") | null = null
let stored = false
let lastSynced: number | undefined
let waiting = 0
let lastCreated = 0

// Parts received, per label and index; and per collection id, the canonical
// text of the version the relays are known to hold (received or published).
const parts = new Map<string, Map<number, { at: number; part: Part }>>()
const opened = new Map<string, string>() // label -> sealed text last read
const onRelays = new Map<string, string>()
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
    relays?.close()
    relays = null
    keys = null
    stored = false
    waiting = 0
    parts.clear()
    opened.clear()
    onRelays.clear()
    labels.clear()
    latest.clear()
    seenOn.clear()
    storedRelays.clear()
}

async function start() {
    if (!record) return
    keys = await deriveKeys(fromBase64Url(record.secret))
    nostr ??= await import("nostr-tools/pure")
    pubkey = nostr.getPublicKey(keys.signing)
    relays = new RelaySet(relayUrls(), { kinds: [KIND], authors: [pubkey] }, {
        onEvent: received,
        onStored: (relay) => {
            stored = true
            storedRelays.add(relay)
            scheduleRead()
        },
        onStatus: (relay, status) => {
            // A new connection sends everything again: start its record afresh.
            if (status !== "connected") {
                seenOn.delete(relay)
                storedRelays.delete(relay)
            }
            notify()
        },
    })
    notify()
}

// ── receiving ───────────────────────────────────────────────────────────────

function received(ev: NostrEvent, relay: string) {
    if (!nostr || ev.pubkey !== pubkey || ev.kind !== KIND) return
    const d = ev.tags.find((t) => t[0] === "d")?.[1]
    const m = d?.match(/^([A-Za-z0-9_-]{22})\.(\d{1,4})$/)
    const part = parsePart(ev.content)
    if (!m || !part || part.index !== Number(m[2])) return
    const known = latest.get(d!)
    if (known?.id === ev.id) {
        seen(relay).add(ev.id)
        return
    }
    if (known && !newer(ev, known)) return
    if (!nostr.verifyEvent(ev)) {
        console.warn("Sync: dropped an event with a bad signature")
        return
    }
    seen(relay).add(ev.id)
    latest.set(d!, ev)
    const byIndex = parts.get(m[1]!) ?? new Map()
    byIndex.set(part.index, { at: ev.created_at, part })
    parts.set(m[1]!, byIndex)
    if (stored) scheduleRead()
}

// Which of two versions of a replaceable event a relay keeps (NIP-01).
const newer = (a: NostrEvent, b: NostrEvent) => a.created_at > b.created_at || (a.created_at === b.created_at && a.id < b.id)

/** Sends each relay that has sent what it stores the newest events it lacks. */
async function repair() {
    if (!relays) return
    const connected = new Set(relays.status().filter((r) => r.status === "connected").map((r) => r.url))
    for (const relay of storedRelays) {
        if (!connected.has(relay)) continue
        for (const ev of latest.values()) {
            if (!relays || seen(relay).has(ev.id)) continue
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

/** Joins complete sets of parts, decrypts new versions and merges them. */
async function readAll() {
    if (!keys || !hooks) return
    const k = keys
    const incoming: AppState = { collections: Object.create(null), archivedCollections: Object.create(null), currentCollection: "", removedCollections: {} }
    let any = false
    for (const [label, byIndex] of parts) {
        // The newest part names the current version; its parts must all be here.
        const newest = [...byIndex.values()].sort((a, b) => b.at - a.at)[0]!.part
        const set = Array.from({ length: newest.count }, (_, i) => byIndex.get(i)?.part)
        if (set.some((p) => !p || p.gen !== newest.gen || p.count !== newest.count)) continue
        const sealed = set.map((p) => p!.data).join("")
        if (opened.get(label) === sealed) continue
        let payload: any
        try {
            payload = await unseal(k, sealed, label)
        } catch (err) {
            console.warn("Sync: could not decrypt a collection (made with another pairing?)", err)
            opened.set(label, sealed)
            continue
        }
        opened.set(label, sealed)
        const parsed = readPayload(payload)
        if (!parsed) continue
        labels.set(parsed.id, label)
        onRelays.set(parsed.id, parsed.canonical)
        if (parsed.removed != null) incoming.removedCollections![parsed.id] = parsed.removed
        else {
            const map = parsed.archived ? incoming.archivedCollections : incoming.collections
            let name = parsed.name
            for (let n = 2; Object.hasOwn(map, name); n++) name = `${parsed.name} (${n})`
            map[name] = parsed.col!
        }
        any = true
    }
    if (any) {
        lastSynced = Date.now()
        // The stored data is cleaned the same way as a loaded backup.
        hooks.applyIncoming(storage.normalizeState(incoming))
    }
    notify()
    scheduleSend(0)
}

function readPayload(p: any): { id: string; canonical: string; removed?: number; name: string; archived: boolean; col?: Collection } | null {
    if (!p || p.v !== 1 || typeof p.id !== "string") return null
    if (typeof p.removed === "number") return { id: p.id, removed: p.removed, name: "", archived: false, canonical: canonical(p) }
    if (typeof p.name !== "string" || !p.name.trim() || !p.col || !Array.isArray(p.col.cards)) return null
    return { id: p.id, name: p.name, archived: !!p.archived, col: { ...p.col, id: p.id }, canonical: canonical(p) }
}

// ── publishing ──────────────────────────────────────────────────────────────

/** The same text for the same content, whatever the order of cards. */
function canonical(p: any): string {
    if (p.removed != null) return JSON.stringify({ id: p.id, removed: p.removed })
    const cards = [...p.col.cards].sort((a: any, b: any) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const deleted = Object.fromEntries(Object.entries(p.col.deleted ?? {}).sort())
    return JSON.stringify({ id: p.id, name: p.name, archived: !!p.archived, col: { ...p.col, id: undefined, cards, deleted } })
}

function payloads(state: AppState) {
    const out: any[] = []
    const add = (map: Record<string, Collection>, archived: boolean) => {
        for (const [name, col] of Object.entries(map)) if (col.id) out.push({ v: 1, id: col.id, name, archived, col: { ...col, id: undefined } })
    }
    add(state.collections, false)
    add(state.archivedCollections, true)
    const live = new Set(out.map((p) => p.id))
    // A removal is published only for collections the relays hold.
    for (const [id, t] of Object.entries(state.removedCollections ?? {})) {
        if (!live.has(id) && onRelays.has(id)) out.push({ v: 1, id, removed: t })
    }
    return out
}

let sendTimer: ReturnType<typeof setTimeout> | null = null
let sending = false
/** Publishes what differs from the relays, `delay` ms from now. */
export function scheduleSend(delay = 2000) {
    if (!relays) return
    if (sendTimer) clearTimeout(sendTimer)
    sendTimer = setTimeout(() => {
        sendTimer = null
        sendAll().catch((err) => console.error("Sync: publishing failed", err))
    }, delay)
}

async function sendAll() {
    if (!stored || !keys || !nostr || !relays || !hooks) return
    if (sending) return scheduleSend(500)
    sending = true
    try {
        const todo = payloads(hooks.current()).filter((p) => onRelays.get(p.id) !== canonical(p))
        waiting = todo.length
        notify()
        for (const p of todo) {
            if (!relays) return
            if (await publish(p)) {
                onRelays.set(p.id, canonical(p))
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
    if (waiting) scheduleSend(30000)
}

async function publish(p: any): Promise<boolean> {
    const k = keys!
    const label = labels.get(p.id) ?? (await labelFor(k, p.id))
    labels.set(p.id, label)
    const sealed = await seal(k, p, label)
    const gen = toBase64Url(crypto.getRandomValues(new Uint8Array(6)))
    // Replaceable events: a newer created_at replaces; never go back in time.
    lastCreated = Math.max(Math.floor(Date.now() / 1000), lastCreated + 1)
    let ok = true
    for (const [i, content] of splitSealed(sealed, gen).entries()) {
        const ev = nostr!.finalizeEvent({ kind: KIND, created_at: lastCreated, tags: [["d", `${label}.${i}`]], content }, k.signing)
        latest.set(`${label}.${i}`, ev as NostrEvent)
        const stored = await relays!.publish(ev as NostrEvent)
        for (const url of stored) seen(url).add(ev.id)
        if (!stored.length) ok = false
    }
    return ok
}
