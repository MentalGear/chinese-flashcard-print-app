import { app } from "./state.ts"
import * as storage from "./storage.ts"
import { stampChanges } from "./changes.ts"

/** Called after each save that changed collections (sync publishes them). */
const savedListeners: ((changed: Set<string>, removed: Set<string>) => void)[] = []
export function onSaved(f: (changed: Set<string>, removed: Set<string>) => void) {
    savedListeners.push(f)
}

/** The app's data, as storage and merging see it (the same objects). */
export function currentState(): storage.AppState {
    return {
        collections: app.collections,
        archivedCollections: app.archivedCollections,
        currentCollection: app.currentCollection,
        removedCollections: app.removedCollections,
        memory: app.memory,
    }
}

/** Swaps in data from elsewhere (a merge, another window). */
export function adoptState(state: storage.AppState) {
    app.collections = state.collections
    app.archivedCollections = state.archivedCollections
    app.removedCollections = state.removedCollections ?? {}
    app.memory = state.memory ?? Object.create(null)
    if (state.currentCollection !== undefined) app.currentCollection = state.currentCollection
}

// Gives every collection a createdAt and every card an id (older data and
// imported backups may lack them). Returns true if anything changed.
export function ensureIds(): boolean {
    let changed = false
    ;[app.collections, app.archivedCollections].forEach((map) => {
        Object.values(map).forEach((col) => {
            if (!col.createdAt) {
                col.createdAt = col.lastModified || Date.now()
                changed = true
            }
            col.cards.forEach((card) => {
                if (!card.id) {
                    card.id = crypto.randomUUID()
                    changed = true
                }
            })
        })
    })
    return changed
}

export let saveErrorShown = false

export function saveState() {
    const state = currentState()
    const { changed, removed } = stampChanges(state)
    app.removedCollections = state.removedCollections!
    storage
        .saveState(state)
        .then(() => {
            saveErrorShown = false
            if (changed.size || removed.size) for (const f of savedListeners) f(changed, removed)
        })
        .catch((err) => {
            console.error("Saving failed:", err)
            if (saveErrorShown) return
            saveErrorShown = true
            const full = (err as Error)?.name === "QuotaExceededError"
            alert(
                err instanceof storage.SaveBlockedError
                    ? err.message
                    : full
                      ? "Your cards could not be saved because storage is full. Export a backup from Settings, then free up disk space."
                      : "Your latest changes could not be saved. Export a backup from Settings to keep a copy.",
            )
        })
}
