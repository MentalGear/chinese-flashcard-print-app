// ── Deleting a card, with time to undo ─────────────────────────────────────
// Delete doesn't ask first. The card stays where it was, small and faded,
// with "Undo delete" over it, and is removed for good when the collection is
// left (or, if the app closed meanwhile, at the next start). While it waits
// it is out of use everywhere: study, quiz, print, counts. inUse() is the one
// test for that, so a card waiting for deletion can't slip into any of them.
//
// The waiting list is kept on this device (localStorage), not synced: the
// deletion itself syncs, as any deletion does, once it is carried out.
import { app } from "./state.ts"
import { saveState } from "./persist.ts"

const KEY = "chinese-cards-pending-deletes"
type Pending = Record<string, string> // card id → collection name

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
/** A card that counts: not hidden and not waiting to be deleted. */
export const inUse = (c: any) => !!c && !c.hidden && !isPendingDelete(c.id)

export function markForDelete(cardId: string, collection: string) {
    pending[cardId] = collection
    store()
}
export function undoDelete(cardId: string) {
    delete pending[cardId]
    store()
}

/** Removes every card waiting for deletion. Returns how many went. */
export function applyPendingDeletes(): number {
    let removed = 0
    const touched = new Set<string>()
    for (const [id, name] of Object.entries(pending)) {
        const col = Object.hasOwn(app.collections, name) ? app.collections[name] : null
        const at = col ? col.cards.findIndex((c: any) => c.id === id) : -1
        if (col && at !== -1) {
            col.cards.splice(at, 1)
            touched.add(name)
            removed++
        }
    }
    for (const name of touched) app.collections[name]!.lastModified = Date.now()
    pending = {}
    store()
    if (removed) saveState()
    return removed
}
