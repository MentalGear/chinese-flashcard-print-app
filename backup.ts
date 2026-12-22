import { currentLog, mergeIncomingPart } from "./reviewlog.ts"
import { app } from "./state.ts"
import * as storage from "./storage.ts"
import { isIOS } from "./ui.ts"
import { adoptState, currentState, ensureIds, saveState } from "./persist.ts"
import { mergeStates } from "./merge.ts"
import { showView } from "./app.ts"

// ── Backup (export / import) ────────────────────────────────────────────────

export async function updateStorageStatus() {
    const el = document.getElementById("storage-status")
    if (!el) return
    const persisted = await storage.isPersisted()
    const where =
        storage.getBackend() === "indexeddb"
            ? "Cards are saved in this browser (IndexedDB)."
            : "Cards are saved in this browser (localStorage)."
    el.textContent = persisted
        ? `${where} The browser has agreed not to clear them automatically.`
        : `${where} The browser may clear them when disk space runs low, so export a backup now and then.`
}

;(window as any).exportBackup = async () => {
    // Everything that can't be rebuilt: the cards, the study progress (it
    // was left out before), and the review log.
    const json = storage.buildBackup(
        {
            collections: app.collections,
            archivedCollections: app.archivedCollections,
            currentCollection: app.currentCollection,
            memory: app.memory,
        },
        currentLog(),
    )
    const date = new Date().toISOString().slice(0, 10)
    const filename = `chinese-cards-backup-${date}.json`
    const file = new File([json], filename, { type: "application/json" })

    if (isIOS() && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: "Chinese Cards backup" })
            return
        } catch (err) {
            if ((err as Error).name === "AbortError") return
            console.error(err)
        }
    }
    const url = URL.createObjectURL(file)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

;(window as any).chooseBackupFile = () => {
    const input = document.getElementById(
        "backup-file-input",
    ) as HTMLInputElement | null
    if (!input) return
    input.value = ""
    input.click()
}

;(window as any).importBackupFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    let incoming: storage.AppState
    let dropped = 0
    let log: Record<string, any> = {}
    try {
        const parsed = storage.parseBackup(await file.text())
        incoming = parsed.state
        dropped = parsed.dropped
        log = parsed.log
    } catch (err) {
        console.error(err)
        alert(
            /^This (file|backup)/.test((err as Error).message)
                ? (err as Error).message
                : "This file could not be read as a backup.",
        )
        return
    }
    const total = Object.keys(incoming.collections).length + Object.keys(incoming.archivedCollections).length
    if (total === 0) {
        alert("The backup has no collections in it.")
        return
    }
    // Card by card: a card already here is kept if it was changed since;
    // anything deleted here since the backup comes back.
    const { state, report } = mergeStates(currentState(), incoming, Date.now())
    adoptState(state)
    ensureIds()
    saveState()
    // The review log merges by the larger count, so restoring twice adds nothing.
    for (const [id, part] of Object.entries(log)) await mergeIncomingPart(part, id)
    showView(app.currentView === "archive" ? "archive" : "start")
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
    const parts = [
        report.added ? `added ${plural(report.added, "collection")}` : "",
        report.updated ? `updated ${plural(report.updated, "collection")}` : "",
        report.memory ? `brought back study progress for ${plural(report.memory, "word")}` : "",
    ].filter(Boolean)
    alert(
        (parts.length
            ? `Restored the backup: ${parts.join(" and ")}. Cards you changed since the backup kept your changes.`
            : "Everything in this backup is already here.") +
            (dropped ? ` ${plural(dropped, "card")} ${dropped === 1 ? "was" : "were"} left out because ${dropped === 1 ? "it had" : "they had"} no characters.` : ""),
    )
}
