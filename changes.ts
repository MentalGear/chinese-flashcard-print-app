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
import type { AppState, Collection } from "./storage.ts"

/** Deletion markers older than this are dropped (devices offline longer
 *  than this may bring a deleted card back). */
export const MARKER_DAYS = 90

// What was last saved: per collection its name, archived state and meta time,
// and per card its contents (without updatedAt) and updatedAt.
type Snapshot = Map<string, { name: string; archived: boolean; meta?: number; cards: Map<string, { key: string; at?: number }> }>
let last: Snapshot | null = null

// A card as compared: everything but its own change time.
const cardKey = (c: any) => {
    const { updatedAt, ...rest } = c
    return JSON.stringify(rest)
}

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
            cards: new Map(col.cards.map((c) => [c.id, { key: cardKey(c), at: c.updatedAt }])),
        })
    })
    last = snap
}

/**
 * Gives ids to collections that lack one, stamps change times on what changed
 * since the last save, and records deletions. Returns the ids of collections
 * that changed (for sync to publish) and whether any collection was removed.
 */
export function stampChanges(state: AppState, now = Date.now()): { changed: Set<string>; removed: Set<string> } {
    const changed = new Set<string>()
    const removed = new Set<string>()
    const seen = new Set<string>()
    const cutoff = now - MARKER_DAYS * 86400000
    state.removedCollections ??= {}
    eachCollection(state, (col, name, archived) => {
        if (!col.id) col.id = crypto.randomUUID()
        col.deleted ??= {}
        seen.add(col.id)
        const prev = last?.get(col.id)
        if (!prev) {
            col.metaUpdatedAt ??= col.createdAt || now
            // Data from before change times: as old as the collection's last change.
            for (const c of col.cards) c.updatedAt ??= col.lastModified || now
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
                } else if (was.key !== cardKey(c)) {
                    if (c.updatedAt === was.at) c.updatedAt = now
                    changed.add(col.id)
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
        for (const [id, t] of Object.entries(col.deleted)) if (t < cutoff) delete col.deleted[id]
    })
    for (const id of last?.keys() ?? []) {
        if (!seen.has(id)) {
            state.removedCollections[id] ??= now
            removed.add(id)
        }
    }
    for (const [id, t] of Object.entries(state.removedCollections)) {
        if (t < cutoff || seen.has(id)) delete state.removedCollections[id]
    }
    rememberSaved(state)
    return { changed, removed }
}
