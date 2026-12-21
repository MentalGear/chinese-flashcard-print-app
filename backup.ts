import { app } from "./state.ts"
import * as storage from "./storage.ts"
import { isIOS } from "./ui.ts"
import { ensureIds, saveState } from "./persist.ts"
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
    const json = storage.buildBackup({
        collections: app.collections,
        archivedCollections: app.archivedCollections,
        currentCollection: app.currentCollection,
    })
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
    try {
        const parsed = storage.parseBackup(await file.text())
        incoming = parsed.state
        dropped = parsed.dropped
    } catch (err) {
        console.error(err)
        alert(
            /^This (file|backup)/.test((err as Error).message)
                ? (err as Error).message
                : "This file could not be read as a backup.",
        )
        return
    }
    const target: storage.AppState = {
        collections: app.collections,
        archivedCollections: app.archivedCollections,
        currentCollection: app.currentCollection,
    }
    const count = storage.mergeInto(target, incoming)
    if (count === 0) {
        alert("The backup has no collections in it.")
        return
    }
    ensureIds()
    saveState()
    showView(app.currentView === "archive" ? "archive" : "start")
    alert(
        `Imported ${count} collection${count === 1 ? "" : "s"}. Existing collections were kept; any with the same name were imported with "(imported)" added.` +
            (dropped ? ` ${dropped} card${dropped === 1 ? " was" : "s were"} left out because they had no characters.` : ""),
    )
}
