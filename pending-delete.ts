// ── Deleting a card, with time to undo ─────────────────────────────────────
// Delete doesn't ask first. The card stays where it was, small and faded,
// with "Undo delete" over it, and is removed for good when the collection is
// left (or, if the app closed meanwhile, at the next start). While it waits
// it is out of use everywhere: study, quiz, print, counts. inUse() is the one
// test for that, so a card waiting for deletion can't slip into any of them.
//
// The waiting list is kept on this device (localStorage), not synced: the
// deletion itself syncs, as any deletion does, once it is carried out.
import { keepOwn } from "./memory.ts"
import { app } from "./state.ts"
import { saveState } from "./persist.ts"

const KEY = "chinese-cards-pending-deletes"
// card id → the collection's id (older lists held its name). By id, a delete
// waiting in a collection that is then renamed or archived still happens.
type Pending = Record<string, string>

function load(): Pending {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || "{}")
        return v && typeof v === "object" ? v : {}
    } catch (err) {
        console.warn("Pending deletions unreadable, none kept:", err)
        return {}
    }
}
let pending: Pending = load()
function store() {
    try {
        localStorage.setItem(KEY, JSON.stringify(pending))
    } catch (err) {
        console.warn("Pending deletions not saved:", err)
    }
}

export const isPendingDelete = (id: string | undefined) => !!id && Object.hasOwn(pending, id)
/** A card that counts: not waiting to be deleted. */
export const inUse = (c: any) => !!c && !isPendingDelete(c.id)

export function markForDelete(cardId: string, collection: string) {
    const col = app.collections[collection] ?? app.archivedCollections[collection]
    pending[cardId] = col?.id || collection
    store()
}
/** The collection a waiting delete belongs to, wherever it is now. */
function holder(ref: string): { col: any; name: string; archived: boolean } | null {
    for (const [map, archived] of [[app.collections, false], [app.archivedCollections, true]] as const)
        for (const [name, col] of Object.entries(map)) if ((col as any).id === ref) return { col, name, archived }
    // an older list: by name
    if (Object.hasOwn(app.collections, ref)) return { col: app.collections[ref], name: ref, archived: false }
    if (Object.hasOwn(app.archivedCollections, ref)) return { col: app.archivedCollections[ref], name: ref, archived: true }
    return null
}
export function undoDelete(cardId: string) {
    delete pending[cardId]
    store()
}

/** Removes every card waiting for deletion. Returns how many went. */
export function applyPendingDeletes(): number {
    let removed = 0
    for (const [id, ref] of Object.entries(pending)) {
        const h = holder(ref)
        const at = h ? h.col.cards.findIndex((c: any) => c.id === id) : -1
        if (h && at !== -1) {
            keepOwn(app.memory, h.col.cards[at]) // its own work stays with the word
            h.col.cards.splice(at, 1)
            h.col.lastModified = Date.now()
            removed++
        }
    }
    pending = {}
    store()
    if (removed) saveState()
    return removed
}
