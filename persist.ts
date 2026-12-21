import { app } from "./state.ts"
import * as storage from "./storage.ts"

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
    storage
        .saveState({ collections: app.collections, archivedCollections: app.archivedCollections, currentCollection: app.currentCollection })
        .then(() => {
            saveErrorShown = false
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
