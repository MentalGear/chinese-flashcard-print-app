// Change tracking, the groundwork for merging and sync.
//
// Every collection has a permanent id; every card an updatedAt; a collection's
// name and archived state share a metaUpdatedAt; a deleted card leaves a
// marker in its collection (deleted: id -> time), and a deleted collection
// one in the state (removedCollections: id -> time).
//
// Rather than stamping these at every place that edits a card, the save
// compares what it is about to write with what it wrote last time
// (stampChanges): whatever differs gets the current time. Every edit path
// (editor, hide, study, print stamps, import, other windows) is covered by
// construction.
import { shardId, shardOf } from "./memory.ts"
import type { AppState, Collection } from "./storage.ts"

/** Deletion markers older than this are dropped (a device offline longer
 *  than this may bring a deleted card back). A marker is a few dozen bytes. */
export const MARKER_DAYS = 365
// Starter cards and collections exist, with the same ids, on every new
// device: their markers are kept for good, or a device joining later would
// bring a deleted starter back.
const keepsForever = (id: string) => id.startsWith("starter-")

// The clock for change times: the device's clock, but never behind the
// newest change time seen from another device. A device whose clock is
// slow still stamps its later edits later than the ones it has seen, so
// "changed last wins" follows what the person did, not the clocks.
let seen = 0
export function observeTime(t: unknown) {
    if (typeof t === "number" && isFinite(t) && t > seen) seen = Math.min(t, trueNow() + 7 * 86400000)
}
export function clock(): number {
    return Math.max(trueNow(), seen + 1)
}

// A device clock that is far off is corrected by the web server's clock
// (the Date header of a request to this site). Off by more than 30 s only:
// the header has whole seconds. Relays refuse events dated too far ahead,
// and a fast clock would otherwise win every "changed last" comparison.
let offset = 0
export const trueNow = () => Date.now() + offset
export async function checkClock(url = globalThis.location?.href) {
    if (!url) return
    try {
        const t0 = Date.now()
        const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(4000) })
        const t1 = Date.now()
        const server = Date.parse(res.headers.get("date") || "")
        if (!isFinite(server)) return
        const off = server - (t0 + t1) / 2
        offset = Math.abs(off) > 30000 ? off : 0
        if (offset) console.info(`Sync: this device's clock is ${Math.round(off / 1000)} s off; using the server's time.`)
    } catch (err) {
        console.warn("Sync: could not check the clock", err)
    }
}

// What was last saved: per collection its name, archived state and meta time,
// and per card its text and its study progress, each with its change time.
type CardSnap = { key: string; at?: number; review: string; reviewAt?: number }
type Snapshot = Map<string, { name: string; archived: boolean; meta?: number; cards: Map<string, CardSnap> }>
let last: Snapshot | null = null
// And per word, its progress as saved and its change time (memory.ts).
let lastMemory: Map<string, { json: string; at: number; own: string; ownAt?: number }> | null = null

// A card's text as compared: everything but change times and study progress.
const cardKey = (c: any) => {
    const { updatedAt, review, reviewUpdatedAt, ...rest } = c
    return JSON.stringify(rest)
}
const reviewKey = (c: any) => JSON.stringify(c.review ?? null)

function eachCollection(state: AppState, f: (col: Collection, name: string, archived: boolean) => void) {
    for (const [name, col] of Object.entries(state.collections)) f(col, name, false)
    for (const [name, col] of Object.entries(state.archivedCollections)) f(col, name, true)
}

/** Remembers `state` as what is stored (after loading, or adopting data). */
export function rememberSaved(state: AppState) {
    const snap: Snapshot = new Map()
    eachCollection(state, (col, name, archived) => {
        if (!col.id) return
        snap.set(col.id, {
            name,
            archived,
            meta: col.metaUpdatedAt,
            cards: new Map(col.cards.map((c) => [c.id, { key: cardKey(c), at: c.updatedAt, review: reviewKey(c), reviewAt: c.reviewUpdatedAt }])),
        })
    })
    last = snap
    lastMemory = new Map(Object.entries(state.memory ?? {}).map(([k, v]) => [k, { json: JSON.stringify(v.review), at: v.at, own: JSON.stringify(v.own ?? null), ownAt: v.ownAt }]))
}

/**
 * Gives ids to collections that lack one, stamps change times on what changed
 * since the last save, and records deletions. Returns the ids of collections
 * that changed (for sync to publish) and whether any collection was removed.
 */
export function stampChanges(state: AppState, now = clock()): { changed: Set<string>; removed: Set<string> } {
    const changed = new Set<string>()
    const removed = new Set<string>()
    const present = new Set<string>()
    const cutoff = now - MARKER_DAYS * 86400000
    state.removedCollections ??= {}
    eachCollection(state, (col, name, archived) => {
        if (!col.id) col.id = crypto.randomUUID()
        col.deleted ??= {}
        present.add(col.id)
        const prev = last?.get(col.id)
        if (!prev) {
            col.metaUpdatedAt ??= col.createdAt || now
            // Data from before change times: as old as the collection's last change.
            for (const c of col.cards) {
                c.updatedAt ??= col.lastModified || now
                if (c.review && c.reviewUpdatedAt == null) c.reviewUpdatedAt = c.updatedAt
            }
            changed.add(col.id)
        } else {
            // A time that changed along with the contents came from a merge
            // and is kept; otherwise this device made the change, now.
            if (prev.name !== name || prev.archived !== archived) {
                if (col.metaUpdatedAt === prev.meta) col.metaUpdatedAt = now
                changed.add(col.id)
            }
            const ids = new Set<string>()
            for (const c of col.cards) {
                ids.add(c.id)
                const was = prev.cards.get(c.id)
                if (!was) {
                    c.updatedAt ??= now
                    changed.add(col.id)
                } else {
                    if (was.key !== cardKey(c)) {
                        if (c.updatedAt === was.at) c.updatedAt = now
                        changed.add(col.id)
                    }
                    if (was.review !== reviewKey(c)) {
                        if (c.reviewUpdatedAt === was.reviewAt) c.reviewUpdatedAt = now
                        changed.add(col.id)
                    }
                }
                // A card that is back (re-added, merged in) is no longer deleted.
                if (col.deleted[c.id] != null && col.deleted[c.id]! <= (c.updatedAt ?? 0)) delete col.deleted[c.id]
            }
            for (const id of prev.cards.keys()) {
                if (!ids.has(id)) {
                    col.deleted[id] ??= now
                    changed.add(col.id)
                }
            }
        }
        for (const [id, t] of Object.entries(col.deleted)) if (t < cutoff && !keepsForever(id)) delete col.deleted[id]
    })
    for (const id of last?.keys() ?? []) {
        if (!present.has(id)) {
            state.removedCollections[id] ??= now
            removed.add(id)
        }
    }
    // Words whose progress changed here get this time, and their part is
    // published. A time that changed along with it came from a merge: kept.
    // The same for the edits a word keeps (memory.ts keepOwn), on their time.
    for (const [k, v] of Object.entries(state.memory ?? {})) {
        const was = lastMemory?.get(k)
        const json = JSON.stringify(v.review)
        const own = JSON.stringify(v.own ?? null)
        let touched = false
        // (only progress gets a study time: an entry holding edits alone has none)
        if ((!was || was.json !== json) && v.review !== undefined) {
            if (!was ? !v.at : v.at === was.at) v.at = now
            touched = true
        }
        if (was ? was.own !== own : v.own !== undefined) {
            if (!was ? !v.ownAt : v.ownAt === was.ownAt) v.ownAt = now
            touched = true
        }
        if (touched) changed.add(shardId(shardOf(k)))
    }
    for (const [id, t] of Object.entries(state.removedCollections)) {
        if ((t < cutoff && !keepsForever(id)) || present.has(id)) delete state.removedCollections[id]
    }
    rememberSaved(state)
    return { changed, removed }
}
