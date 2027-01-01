import { keepOwn, restoreOwn } from "./memory.ts"
import { app } from "./state.ts"
import type { Collection } from "./storage.ts"
import { saveState } from "./persist.ts"
import { closeOverlay, openOverlay, popDialogEntry, pushDialogEntry, replaceHistory, setConfirmAction, OVERLAY_FADE_MS } from "./dialogs.ts"
import { renderCollections, renderMyCards } from "./render.ts"
import { renderSidebar } from "./sidebar.ts"
import { runTransition } from "./transitions.ts"

/** Collections arriving in or leaving a list (archive, restore, delete), as
 *  one transition: every collection's tile or row, and its sidebar row, is
 *  named after it, so the one that goes scales out of its place, one that
 *  comes fades in, and the rest glide to where they now are (index.html,
 *  view-transition-class coll-vt). Waits for a closing dialog's fade. */
const COLL_SEL = "#collections-grid [data-name], #archived-collections-grid [data-name], [data-side-open], #collections-grid :is(.collection-card.dashed, .list-add)"
function nameCollections() {
    const seen = new Set<string>()
    document.querySelectorAll<HTMLElement>(COLL_SEL).forEach((el) => {
        const key = el.dataset.name ?? el.dataset.sideOpen ?? "+new" // the New collection tile glides too
        let h = 0
        for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0
        const n = `coll-${el.hasAttribute("data-side-open") ? "s" : "t"}-${(h >>> 0).toString(36)}`
        if (seen.has(n)) return
        seen.add(n)
        el.style.viewTransitionName = n
        el.style.setProperty("view-transition-class", "coll-vt")
    })
}
function unnameCollections() {
    document.querySelectorAll<HTMLElement>(COLL_SEL).forEach((el) => {
        el.style.viewTransitionName = ""
        el.style.removeProperty("view-transition-class")
    })
}
export function collectionChange(mutate: () => void) {
    setTimeout(() => {
        nameCollections()
        runTransition(() => {
            mutate()
            renderSidebar()
            nameCollections()
        }, "cards")
        // names only for this change: cleared once it has played
        setTimeout(unnameCollections, 700)
    }, document.querySelector(".overlay.open, .overlay.closing") ? OVERLAY_FADE_MS + 10 : 0)
}

export let selectedCollectionName: string | null = null
export let isRenameMode = false

// New collection: new-collection.ts. This dialog renames a collection.
;(window as any).renameCollection = (oldName: string) => {
    selectedCollectionName = oldName
    isRenameMode = true
    const title = document.getElementById("col-modal-title")
    if (title) title.textContent = "Edit collection"
    const deleteBtn = document.getElementById(
        "btn-delete-collection-from-modal",
    )
    const archiveBtn = document.getElementById(
        "btn-archive-collection-from-modal",
    )
    const duplicateBtn = document.getElementById(
        "btn-duplicate-collection-from-modal",
    )

    if (deleteBtn) deleteBtn.style.display = "none"
    if (archiveBtn) archiveBtn.style.display = "block"
    if (duplicateBtn) {
        duplicateBtn.style.display = "block"
    }

    ;(document.getElementById("col-rename-input") as HTMLInputElement).value =
        oldName
    openOverlay("collection-name-modal")
    pushDialogEntry("collection")
    setTimeout(() => document.getElementById("col-rename-input")?.focus(), 50)
}
;(window as any).duplicateCollection = (name: string) => {
    const titleEl = document.getElementById("confirm-modal-title")
    const descEl = document.getElementById("confirm-modal-desc")
    const hanziEl = document.getElementById("confirm-card-hanzi")
    const englishEl = document.getElementById("confirm-card-english")
    const hintEl = document.getElementById("confirm-modal-hint")
    const confirmBtn = document.getElementById("btn-confirm-shared")

    if (titleEl) titleEl.textContent = "Duplicate Collection?"
    if (descEl) descEl.textContent = `Create a copy of "${name}"?`
    if (hanziEl) hanziEl.textContent = ""
    if (englishEl) englishEl.textContent = ""
    if (hintEl) hintEl.style.display = "none"
    if (confirmBtn) confirmBtn.textContent = "Duplicate"

    setConfirmAction(() => {
        let newName = name + " (Copy)"
        let i = 1
        // A name is used once, archived collections included.
        while (Object.hasOwn(app.collections, newName) || Object.hasOwn(app.archivedCollections, newName)) {
            newName = name + " (Copy " + ++i + ")"
        }
        // A new collection: its own id and history (saving gives the id),
        // and cards of its own (new ids): deleting or editing a card in one
        // never touches the other.
        const { id, deleted, metaUpdatedAt, ...copy } = JSON.parse(JSON.stringify(app.collections[name]))
        copy.cards = copy.cards.map((c: any) => ({ ...c, id: crypto.randomUUID() }))
        app.collections[newName] = { ...copy, lastModified: Date.now(), createdAt: Date.now() }
        saveState()

        // Close the rename modal of the ORIGINAL collection if it's open
        window.closeCollectionNameModal()

        // Switch to start view first
        ;(window as any).showStartView()

        // Wait for transition/state to settle before opening the rename modal for the COPY
        setTimeout(() => {
            ;(window as any).renameCollection(newName)
        }, 400)
    })

    // Close original modal to prevent intercepting pointer events during confirmation
    window.closeCollectionNameModal()
    openOverlay("shared-confirm-modal")
}
;(window as any).editCurrentCollection = () => {
    if (app.currentCollection) (window as any).startCollectionEditing()
}
/** Renames the open collection (collection editing's Save). False if the
 *  name is taken, after saying so. */
;(window as any).renameCurrentCollection = (name: string): boolean => {
    const old = app.currentCollection
    if (!old || name === old) return true
    if (nameTaken(name)) {
        alert(nameTakenMessage(name))
        return false
    }
    app.collections[name] = app.collections[old]!
    app.collections[name]!.lastModified = Date.now()
    delete app.collections[old]
    app.currentCollection = name
    replaceHistory({ view: "collection", name }, `#collection=${encodeURIComponent(name)}`)
    saveState()
    return true
}
// The collection's own actions while it is edited (in its header).
document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-col-action]")
    if (!b || !app.currentCollection) return
    const name = app.currentCollection
    // Keep what was edited, then act on the collection.
    if (!(window as any).finishCollectionEditing(true)) return
    if (b.dataset.colAction === "archive") (window as any).archiveCollection(app.currentCollection || name)
    else if (b.dataset.colAction === "duplicate") (window as any).duplicateCollection(app.currentCollection || name)
})
;(window as any).closeCollectionNameModal = () => {
    closeOverlay("collection-name-modal")
    popDialogEntry("collection")
}

// Enter in the name field saves, like the Save button.
document.getElementById("col-rename-input")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return
    e.preventDefault()
    document.getElementById("btn-save-rename")?.click()
})

document
    .getElementById("btn-save-rename")
    ?.addEventListener("click", () => {
        const input = document.getElementById(
            "col-rename-input",
        ) as HTMLInputElement
        const name = input.value.trim()
        if (!name) return

        if (isRenameMode && selectedCollectionName) {
            if (name !== selectedCollectionName) {
                if (nameTaken(name)) {
                    alert(nameTakenMessage(name))
                    return
                }
                app.collections[name] = app.collections[selectedCollectionName]!
                app.collections[name]!.lastModified = Date.now()
                delete app.collections[selectedCollectionName]
                if (app.currentCollection === selectedCollectionName) {
                    app.currentCollection = name
                    // The address follows the new name, once the dialog's own
                    // history entry is gone (closing it starts that).
                    window.closeCollectionNameModal()
                    replaceHistory({ view: "collection", name }, `#collection=${encodeURIComponent(name)}`)
                }
                saveState()
                renderCollections()
                if (app.currentView === "collection") renderMyCards()
            }
        }
        window.closeCollectionNameModal()
    })

/** A new collection takes first place on the home page where it can be
 *  seen: the page scrolls to the top, the others slide along to make room,
 *  the new one grows into its place, and a ring around it fades away. */
export function showNewCollection(name: string) {
    const canvas = document.getElementById("main-canvas")
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const onHome = app.currentView === "start"
    const draw = () => {
        const grid = document.getElementById("collections-grid")
        const items = () => [...(grid?.querySelectorAll<HTMLElement>("[data-name]") ?? [])]
        const before = new Map(onHome ? items().map((el) => [el.dataset.name!, el.getBoundingClientRect()] as const) : [])
        if (onHome) renderCollections()
        else (window as any).showStartView()
        const fresh = items().find((el) => el.dataset.name === name)
        if (!fresh) return
        if (!reduce) {
            for (const el of items()) {
                const was = before.get(el.dataset.name!)
                if (el === fresh || !was) continue
                const now = el.getBoundingClientRect()
                const dx = was.left - now.left, dy = was.top - now.top
                if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" })
            }
            fresh.animate([{ opacity: 0, transform: "scale(.82)" }, { opacity: 1, transform: "none" }], { duration: 460, delay: 140, easing: "cubic-bezier(.2, 1.2, .4, 1)", fill: "backwards" })
        }
        fresh.classList.add("is-just-made")
        setTimeout(() => fresh.classList.remove("is-just-made"), 1800)
    }
    if (canvas && canvas.scrollTop > 0 && onHome && !reduce) {
        canvas.scrollTo({ top: 0, behavior: "smooth" })
        let done = false
        const go = () => { if (!done) { done = true; draw() } }
        canvas.addEventListener("scrollend", go, { once: true })
        setTimeout(go, 600) // a browser without scrollend
    } else {
        if (canvas) canvas.scrollTop = 0
        draw()
    }
}

// A name may be used once, across active and archived collections, so
// archiving, restoring and renaming never overwrite another collection.
export function nameTaken(name: string) {
    return Object.hasOwn(app.collections, name) || Object.hasOwn(app.archivedCollections, name)
}
export function nameTakenMessage(name: string) {
    return Object.hasOwn(app.archivedCollections, name)
        ? `An archived collection is already called "${name}". Choose another name, or restore that one from the archive.`
        : `A collection called "${name}" already exists. Choose another name.`
}

export let collectionPendingDelete: { name: string; archived: boolean } | null = null

;(window as any).archiveCollection = (name: string) => {
    if (Object.hasOwn(app.collections, name)) {
        if (Object.hasOwn(app.archivedCollections, name)) {
            alert(`An archived collection is already called "${name}". Rename this one before archiving it.`)
            return
        }
        const move = () => {
            app.archivedCollections[name] = app.collections[name]!
            app.archivedCollections[name]!.lastModified = Date.now()
            delete app.collections[name]
            saveState()
        }
        // on Home its tile scales out; from its own page, the way home carries it
        if (app.currentView === "start") return collectionChange(() => (move(), renderCollections()))
        move()
        if (app.currentCollection === name) app.currentCollection = ""
        ;(window as any).showStartView()
    }
}
;(window as any).restoreCollection = (name: string) => {
    if (Object.hasOwn(app.archivedCollections, name)) {
        if (Object.hasOwn(app.collections, name)) {
            alert(`A collection called "${name}" already exists. Rename it before restoring this one.`)
            return
        }
        // its tile leaves the Archive and its row arrives in the sidebar; read
        // on its own page, the page stays and its editing comes back
        collectionChange(() => {
            app.collections[name] = app.archivedCollections[name]!
            app.collections[name]!.lastModified = Date.now()
            delete app.archivedCollections[name]
            saveState()
            if (app.currentView === "collection" && app.currentCollection === name) renderMyCards()
            else (window as any).renderArchivedCollections()
        })
    }
}
;(window as any).openArchivedCollectionOptions = (name: string) => {
    selectedCollectionName = name
    const label = document.getElementById("archived-col-name-label")
    if (label) label.textContent = name
    openOverlay("archived-collection-options-modal")
}
;(window as any).closeArchivedOptionsModal = () => {
    closeOverlay("archived-collection-options-modal")
    selectedCollectionName = null
}
export function askDeleteCollection(name: string, archived: boolean) {
    collectionPendingDelete = { name, archived }
    const label = document.getElementById("delete-col-name")
    if (label) label.textContent = name
    openOverlay("delete-collection-modal")
}
;(window as any).deleteArchivedCollection = (name: string) => askDeleteCollection(name, true)
/** Delete, from the open collection's own page (an archived one's too). */
;(window as any).deleteOpenCollection = () => {
    const name = app.currentCollection
    if (name) askDeleteCollection(name, !Object.hasOwn(app.collections, name) && Object.hasOwn(app.archivedCollections, name))
}
;(window as any).deleteCollection = (name: string) => askDeleteCollection(name, false)
;(window as any).closeDeleteCollectionModal = () => {
    closeOverlay("delete-collection-modal")
}

document
    .getElementById("btn-confirm-delete-col")
    ?.addEventListener("click", () => {
        const pending = collectionPendingDelete
        if (pending) {
            collectionPendingDelete = null
            const map = pending.archived ? app.archivedCollections : app.collections
            const drop = () => {
                // its cards' own work stays with their words (memory.ts keepOwn)
                for (const c of map[pending.name]?.cards ?? []) keepOwn(app.memory, c)
                delete map[pending.name]
                saveState()
            }
            if (app.currentView === "collection" && app.currentCollection === pending.name) {
                // from its own page: back to where it was listed (an archived
                // one, read on its page, to the Archive)
                drop()
                app.currentCollection = ""
                ;(window as any)[pending.archived ? "showArchiveView" : "showStartView"]()
            } else
                // on Home or in the Archive: its tile scales out, the rest close up
                collectionChange(() => {
                    drop()
                    if (app.currentView === "start") renderCollections()
                    else if (app.currentView === "archive") (window as any).renderArchivedCollections()
                })
            window.closeDeleteCollectionModal()
            window.closeCollectionNameModal()
            closeOverlay("archived-collection-options-modal")
        }
    })

document
    .getElementById("btn-delete-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            window.deleteCollection(selectedCollectionName)
        }
    })

document
    .getElementById("btn-duplicate-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).duplicateCollection(selectedCollectionName)
        }
    })
;(window as any).closeArchiveConfirmModal = () => {
    closeOverlay("archive-collection-modal")
}

document
    .getElementById("btn-archive-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            const label = document.getElementById("archive-col-name")
            if (label) label.textContent = selectedCollectionName
            openOverlay("archive-collection-modal")
        }
    })

document
    .getElementById("btn-confirm-archive")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            const name = selectedCollectionName
            // Close the dialogs first: their history entry goes, and the move
            // to the start page waits for that (pushHistory).
            ;(window as any).closeArchiveConfirmModal()
            window.closeCollectionNameModal()
            ;(window as any).archiveCollection(name)
        }
    })

document
    .getElementById("btn-restore-archived")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).restoreCollection(selectedCollectionName)
            ;(window as any).closeArchivedOptionsModal()
        }
    })

document
    .getElementById("btn-delete-archived")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).deleteArchivedCollection(selectedCollectionName)
        }
    })
