import { closePage, setupListDetail, wordPageOpen } from "./list-detail.ts"
import { setupEditList } from "./edit-list.ts"
import "./custom-study.ts"
import "./history.ts"
import { mergeStates } from "./merge.ts"
import { endNewCollection, setupNewCollection } from "./new-collection.ts"
import { completedMeanings } from "./meanings.ts"
import { setupSayTargets } from "./say-target.ts"
import { canSay, sayWord } from "./audio.ts"
import { renderProgress } from "./progress.ts"
import { loadLog, onLogChange } from "./reviewlog.ts"
import { renderBars } from "./bars.ts"
import { ensureEntriesFor, loadDictionary } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import * as storage from "./storage.ts"
import { collectionMotion, PREF_KEYS, PRINT_SIZES, printSizeText } from "./prefs.ts"
import { isIOS, openMeanings, setupFieldClear } from "./ui.ts"
import { PAGE_DEPTH, instantly, runTransition, type Hero, type TransitionKind } from "./transitions.ts"
import { adoptState, currentState, ensureIds, onSaved, saveState } from "./persist.ts"
import { mergeIncoming } from "./merge.ts"
import { initSync, scheduleSend } from "./sync.ts"
import { offerPairingFromLink } from "./sync-ui.ts"
import { rememberSaved } from "./changes.ts"
import { OVERLAY_CLOSERS, closeOverlay, collectionFromHash, confirmDialog, finishDialogPop, pageState, pushDialogEntry, goUp, pushHistory, replaceHistory, studyFromHash, topOverlay } from "./dialogs.ts"
import { leaveStudy } from "./study.ts"
import { setStudyMode } from "./study-prefs.ts"
import { applyListScale, renderCollectionGrid, renderCollections, renderMyCards, rerenderCurrentView, updateToggles, viewSwitchHtml } from "./render.ts"
import { togglePrintSelection } from "./print.ts"
import { endSearch, setupSearchPage, setupBarSearch, setupToneStrip } from "./search-page.ts"
import { setupUpdates } from "./update.ts"
import { deferUntilEditorCloses, dictionaryEntryFor, externalPending, finishCollectionEditing, finishEditing, setupCardEditor, startEditing, type FocusTarget } from "./editor.ts"
import { findCopiedEdits, restoreFromDictionary } from "./repair.ts"
import { speak, chineseVoice } from "./review.ts"
import { applyEnglishLayout, applyHanziStyle, applyTextSizes, applyTexture, applyTheme, setupThemePicker, trackViewport } from "./appearance.ts"
import { updateStorageStatus } from "./backup.ts"
import "./prefs.ts"
import "./ui.ts"
import "./transitions.ts"
import "./persist.ts"
import "./dialogs.ts"
import "./render.ts"
import "./print.ts"
import "./editor.ts"
import "./collections.ts"
import "./appearance.ts"
import "./backup.ts"
import "./study.ts"
import { applyPendingDeletes, isPendingDelete } from "./pending-delete.ts"

// The app moved from GitHub Pages to its own address. Cards saved in the
// browser belong to the address they were saved at, so the old copy says
// where the app went and how to take the cards along.
export const HOME = "https://chinese-cards.netlify.app/"
function showMovedNotice() {
    if (!location.hostname.endsWith("github.io")) return
    // a preview build on GitHub Pages (preview-build) isn't the old copy
    if (location.pathname.includes("/preview-build/")) return
    const note = document.createElement("div")
    note.className = "moved-notice"
    note.setAttribute("role", "note")
    note.innerHTML = `<p><strong>Chinese Cards has moved to <a href="${HOME}">chinese-cards.netlify.app</a>.</strong>
      Cards saved here stay here: to take them along, export a backup in Settings → Backup and import it there, or turn on Settings → Sync on both.</p>`
    document.body.prepend(note)
}

export async function init() {
    ;(window as any).__started = true
    document.getElementById("startup-error")?.remove()
    showMovedNotice()
    applyTheme()
    trackViewport()
    applyTexture()
    applyTextSizes()
    applyListScale()
    applyEnglishLayout()
    window
        .matchMedia?.("(prefers-color-scheme: dark)")
        .addEventListener?.("change", () => applyTheme())
    applyHanziStyle()

    // Nothing can be changed until the saved cards are loaded; a change made
    // earlier would be saved over them.
    document.body.inert = true
    let loaded: storage.AppState
    try {
        loaded = await storage.loadState()
        await loadLog() // after the database exists (storage.ts creates it)
    } finally {
        document.body.inert = false
    }
    adoptState({ ...loaded, currentCollection: app.currentCollection })
    rememberSaved(loaded)
    // Writes what loading converted (progress moved from cards to words,
    // memory.ts). Only records that differ are written: usually none.
    saveState()
    // Cards left waiting for deletion when the app last closed go now.
    applyPendingDeletes()
    storage.requestPersistence().then(() => updateStorageStatus())

    // Another window (installed app or browser tab) saved: take its data.
    // While a card is being edited, wait until the editor closes.
    storage.onOtherWindowSaved((state, adopt) => {
        const apply = () => {
            adopt()
            adoptState({ ...state, currentCollection: app.currentCollection })
            rememberSaved(state)
            if (app.currentView === "collection" && !Object.hasOwn(app.collections, app.currentCollection)) {
                pushHistory({ view: "start" }, "#start")
                showView("start")
            } else rerenderCurrentView()
        }
        // While editing, this window may change things after that copy was
        // read (a card hidden, the edits themselves), so it isn't taken whole:
        // it is merged in card by card when the editor closes, the newer
        // change winning, as sync merges another device's. No navigation or
        // drawing here: closing the editor draws once, after its own edits.
        if (app.editingCardId || app.editingCollection)
            deferUntilEditorCloses(() => {
                adoptState({ ...mergeStates(currentState(), state).state, currentCollection: app.currentCollection })
                saveState() // what this window had that the other didn't
            })
        else apply()
    })

    // Sync: another device's changes are merged in like another window's.
    initSync({
        current: currentState,
        pending: externalPending,
        applyIncoming(incoming, removed, memory) {
            const apply = () => {
                const { state, report } = mergeIncoming(currentState(), incoming, removed, undefined, memory)
                if (!report.added && !report.updated && !report.removed && !report.memory) return
                adoptState(state)
                saveState()
                if (app.currentView === "collection" && !Object.hasOwn(app.collections, app.currentCollection)) {
                    pushHistory({ view: "start" }, "#start")
                    showView("start")
                } else rerenderCurrentView()
            }
            if (app.editingCardId || app.editingCollection) deferUntilEditorCloses(apply)
            else apply()
        },
    })
        .catch((err) => console.error("Sync could not start:", err))
        .then(() => {
            // A pairing link (#pair=…): the secret leaves the address and
            // history at once; then the person is asked.
            if (pairHash) offerPairingFromLink(pairHash)
        })
    // Each answer in study saves; the collection is sent at most every 20 s
    // while studying, and once more when study closes.
    const studying = () => app.studying
    onSaved(() => scheduleSend(studying() ? 20000 : 3000))
    onLogChange(() => {
        scheduleSend(studying() ? 20000 : 3000)
        if (app.currentView === "progress") renderProgress()
    })
    document.addEventListener("studyclose", () => scheduleSend(500))

    // The saved view is read before the first page is drawn: read after,
    // a reload in list view drew cards under a pressed List switch.
    app.collectionListView = localStorage.getItem(PREF_KEYS.listView) === "1"
    const pairHash = /^#pair=/.test(window.location.hash) ? window.location.hash : ""
    if (pairHash) replaceHistory({ view: "start" }, "#start")
    const name = collectionFromHash(window.location.hash)
    const studyAt = studyFromHash(window.location.hash)
    const entryBefore = history.state // a reload keeps it: was Study opened from its page?
    // a reload stays on the page its address names
    const PAGES: Record<string, "progress" | "archive" | "custom" | "allcards"> = { "#progress": "progress", "#archive": "archive", "#custom-study": "custom", "#all-cards": "allcards" }
    const page = PAGES[window.location.hash.split("&")[0]!]
    if (name !== null) {
        if (Object.hasOwn(app.collections, name)) {
            app.currentCollection = name
            showView("collection")
        } else {
            showView("start")
        }
    } else if (page) {
        showView(page)
    } else {
        showView("start")
    }
    // Give the first entry its page state, so Back to it restores correctly.
    history.replaceState(entryBefore?.modal === "study" ? { ...pageState(), modal: "study" } : pageState(), "")
    // Study's address ("…&study=quiz"): Study again, over its page, at once.
    if (studyAt && (studyAt.all || app.currentView === "collection")) {
        app.studyScope = studyAt.all ? "all" : "collection"
        setStudyMode(studyAt.mode)
        ;(window as any).openStudy(false, "load")
    } else if (studyAt) history.replaceState(pageState(), "", "#start") // its collection is gone
    hideSplash()

    // Start the dictionary (in its worker, off the main thread) once the app
    // is idle, so search and the editor open without waiting. Startup itself
    // doesn't wait for it.
    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500))
    idle(() =>
        loadDictionary()
            .then(repairCopiedCards)
            .catch((err: unknown) => console.warn("Dictionary preload or card repair failed:", err)),
    )

    window.addEventListener("popstate", (event) => {
        // Safari's swipe back (or forward) has already slid the page: the
        // change is made at once, not animated a second time.
        if ((event as any).hasUAVisualTransition) return instantly(() => onPopState(event))
        onPopState(event)
    })
    const onPopState = (event: PopStateEvent) => {
        // Back while editing a card keeps the edits and closes the editor.
        // A dialog closed itself: its entry is gone and the page is unchanged.
        if (finishDialogPop()) return
        // Back (or Forward) off Study's entry: Study slides away, the page
        // under it stays. Onto its entry (Forward): Study comes back.
        const to = event.state
        const onPage = to?.view === app.currentView && (to.view !== "collection" || to.name === app.currentCollection)
        if (app.studying && !to?.study) {
            leaveStudy(onPage)
            if (onPage) return
        } else if (!app.studying && to?.study && onPage) {
            app.studyScope = to.scope === "all" ? "all" : "collection"
            setStudyMode(to.study)
            ;(window as any).openStudy(false, "history")
            return
        }
        // Back from New collection: the home page, as it was.
        if (app.creating) {
            endNewCollection()
            return
        }
        // Back while searching ends the search, on the same collection.
        if (app.searching) {
            endSearch()
            return
        }
        if (app.editingCollection) {
            // Back while the collection is edited keeps the edits.
            document.querySelectorAll<HTMLElement>(".overlay.open").forEach((el) => closeOverlay(el.id))
            if (!finishCollectionEditing(true)) pushDialogEntry("edit") // name taken: stay
            return
        }
        if (app.editingCardId) {
            // A dialog the editor opened (Hide or Delete) closes with it.
            document.querySelectorAll<HTMLElement>(".overlay.open").forEach((el) => closeOverlay(el.id))
            finishEditing(true)
            return
        }
        // Back from a word's page (List view on a phone): the list.
        if (wordPageOpen) {
            closePage(true, true)
            return
        }
        // Close all modals first
        const hadDialog = !!document.querySelector(".overlay.open")
        document
            .querySelectorAll<HTMLElement>(".overlay.open")
            .forEach((el) => closeOverlay(el.id))

        // Back from a dialog to the page it was opened on: nothing else changes.
        const st = event.state
        const samePage =
            st?.view === app.currentView &&
            (st.view !== "collection" || st.name === app.currentCollection)
        if (hadDialog && samePage) return

        if (event.state && event.state.view) {
            if (event.state.view === "collection") {
                // The collection may have been renamed, archived or deleted
                // since this history entry was made.
                if (!Object.hasOwn(app.collections, event.state.name || "")) {
                    history.replaceState({ view: "start" }, "", "#start")
                    showView("start")
                    return
                }
                app.currentCollection = event.state.name
                showView("collection")
            } else if (event.state.view === "archive") {
                showView("archive")
            } else if (event.state.view === "progress") {
                showView("progress")
            } else if (event.state.view === "custom" || event.state.view === "allcards") {
                showView(event.state.view)
            } else {
                showView("start")
            }
        } else {
            const h = window.location.hash
            const fromHash = collectionFromHash(h)
            if (fromHash !== null && Object.hasOwn(app.collections, fromHash)) {
                app.currentCollection = fromHash
                showView("collection")
            } else if (h === "#archive") {
                showView("archive")
            } else if (h === "#progress") {
                showView("progress")
            } else if (h === "#custom-study") {
                showView("custom")
            } else if (h === "#all-cards") {
                showView("allcards")
            } else {
                showView("start")
            }
        }
    }

    setupEventListeners()
    updateToggles()

    // Older data gains collection ids and change times on its first save.
    const unstamped = [app.collections, app.archivedCollections].some((m) => Object.values(m).some((c) => !c.id))
    if (ensureIds() || unstamped) saveState()

    // Print options, restored (the Print dialog shows them when opened).
    app.includeNotesInPrint = localStorage.getItem(PREF_KEYS.printNotes) !== "0" // on unless switched off
    app.showCutLines = localStorage.getItem(PREF_KEYS.cutLines) === "1"
    if (localStorage.getItem(PREF_KEYS.printSize) === "a8") app.printSize = "a8"
    if (localStorage.getItem(PREF_KEYS.printOrientation) === "landscape") app.printOrientation = "landscape"
    // Speaker buttons show where words can be said: recordings, or a Chinese voice.
    canSay().then((v) => document.documentElement.classList.toggle("has-voice", v))
    // iOS can't print from a web app: PDF only, Print buttons hidden.
    if (isIOS()) {
        document.body.classList.add("is-ios")
        app.pdfDownloadMode = true
    }
}

// Which text of a card was clicked, if any: the field, the meaning (for a
// translation) and the character position, so the editor can put the
// cursor there. A click on a field's row but beside its text (after a
// short meaning, say) edits that field, with the cursor at the end.
function clickedText(e: MouseEvent): FocusTarget | undefined {
    const target = e.target as HTMLElement
    const fieldEl = target.closest<HTMLElement>("[data-field]")
    if (!fieldEl || !e.detail) return undefined // keyboard: the usual first field
    // The note cell (list view) counts as a whole, empty or not: a click in
    // it means "write a note", with the cursor at the end.
    const rowItem = target.closest("li")
    const atNoteEnd: FocusTarget | undefined = {
        field: fieldEl.dataset.field as FocusTarget["field"],
        text: rowItem && fieldEl.contains(rowItem) ? (rowItem.textContent ?? undefined) : undefined,
        offset: 1e9,
    }
    const doc = document as any
    let node: Node | null = null
    let offset = 0
    if (doc.caretPositionFromPoint) {
        const p = doc.caretPositionFromPoint(e.clientX, e.clientY)
        node = p?.offsetNode ?? null
        offset = p?.offset ?? 0
    } else if (doc.caretRangeFromPoint) {
        const r = doc.caretRangeFromPoint(e.clientX, e.clientY)
        node = r?.startContainer ?? null
        offset = r?.startOffset ?? 0
    }
    if (!node || node.nodeType !== Node.TEXT_NODE || !fieldEl.contains(node)) return atNoteEnd
    const range = document.createRange()
    range.selectNodeContents(node)
    const hit = [...range.getClientRects()].some((r) => e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top - 2 && e.clientY <= r.bottom + 2)
    if (!hit) return atNoteEnd
    const item = (node.parentElement as HTMLElement).closest("li")
    return { field: fieldEl.dataset.field as FocusTarget["field"], text: item?.textContent ?? undefined, offset }
}

/** On a card's field (pinyin, meanings, note), not its "…" chip. */
const onField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("[data-field]") && !(t as HTMLElement).closest(".def-more")

// ── Hold to edit (touch) ─────────────────────────────────────────────────────
let lastPointer = ""
let holdOpenedAt = 0
const HOLD_MS = 450
// The finger that held a card open is still down when the editor appears
// under it, so its release would act on whatever is there now: its click
// ticked a meaning off, and the mouse events a touch release brings
// focused a meaning, which opened the "Add a meaning" line (32 px). The
// touch that opened the editor ends with no effect: its touchend is
// cancelled, which cancels the click and the mouse events with it. The
// listener sits on the touched element itself: a touch's events go to
// the element it began on, which the editor has just replaced, and a
// removed element's events never reach the document.
let holdTouchOpen = false
document.addEventListener("pointerdown", (e) => (lastPointer = e.pointerType), true)
function endHoldQuietly(target: EventTarget | null) {
    target?.addEventListener(
        "touchend",
        (e) => {
            if (!holdTouchOpen) return
            holdTouchOpen = false
            e.preventDefault()
        },
        { once: true, passive: false },
    )
}
function hintHold(card: HTMLElement) {
    card.classList.remove("hint-hold")
    void card.offsetWidth // restart the hint's animation
    card.classList.add("hint-hold")
    setTimeout(() => card.classList.remove("hint-hold"), 1600)
}
export function setupHoldToEdit() {
    const grid = document.getElementById("my-cards-grid")
    if (!grid) return
    let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number; el: HTMLElement } | null = null
    const stop = () => {
        if (!hold) return
        clearTimeout(hold.timer)
        hold.el.classList.remove("is-holding")
        hold = null
    }
    grid.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "touch" || app.printSelectionMode) return
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action='edit-card']")
        const id = el?.closest<HTMLElement>("[data-id]")?.dataset.id
        if (!el || !id || isPendingDelete(id) || !onField(e.target)) return
        stop()
        holdTouchOpen = false
        endHoldQuietly(e.target)
        el.classList.add("is-holding")
        const at = { target: e.target, clientX: e.clientX, clientY: e.clientY, detail: 1 } as unknown as MouseEvent
        hold = {
            el,
            x: e.clientX,
            y: e.clientY,
            timer: setTimeout(() => {
                stop()
                holdOpenedAt = Date.now()
                holdTouchOpen = true
                navigator.vibrate?.(12)
                startEditing(id, clickedText(at))
            }, HOLD_MS),
        }
    })
    grid.addEventListener("pointermove", (e) => {
        if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stop() // scrolling, not holding
    })
    for (const type of ["pointerup", "pointercancel", "pointerleave"] as const) grid.addEventListener(type, stop)
    // Holding a card is not asking for the text menu.
    grid.addEventListener("contextmenu", (e) => {
        if (lastPointer === "touch" && (e.target as HTMLElement).closest("[data-action='edit-card']")) e.preventDefault()
    })
}

// Clicks on content built from user data (collection names, card ids,
// dictionary entries) are handled here, reading data-* attributes, so no
// user text ever becomes JavaScript.
export function setupDelegatedActions() {
    const actions: Record<string, (el: HTMLElement, e: MouseEvent) => void> = {
        "open-collection": (el) => window.openCollection(el.dataset.name || ""),
        "archived-options": (el) => (window as any).openArchivedCollectionOptions(el.dataset.name || ""),
        "edit-card": (el, e) => {
            const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
            if (!id || isPendingDelete(id)) return
            // A card's characters say the word (say-target.ts listens):
            // a click or a tap there isn't for editing.
            if (e.detail && (e.target as HTMLElement).closest("[data-say]")) return
            // A click edits only on a field (pinyin, meanings, note): the
            // characters and the card's empty parts are not for editing.
            // Enter on the focused card (no click: detail 0) still opens it.
            if (e.detail && !onField(e.target)) return
            // Touch: a tap doesn't edit (cards are easy to tap while scrolling);
            // holding does (setupHoldToEdit). The tap says so.
            if (lastPointer === "touch" && e.detail) {
                if (Date.now() > holdOpenedAt + 800) hintHold(el)
                return
            }
            startEditing(id, clickedText(e))
        },
        // The card's "…" chip: the rest of its meanings slide open (or shut)
        // in place. Not an edit.
        "more-meanings": (el) => {
            const row = el.closest<HTMLElement>(".def-more")
            const open = !row?.classList.contains("is-open")
            row?.classList.toggle("is-open", open)
            el.setAttribute("aria-expanded", String(open))
            // Shut, what it holds takes no focus or click (it is only faded out).
            row?.querySelector(".def-more-reveal")?.toggleAttribute("inert", !open)
            const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
            if (id) open ? openMeanings.add(id) : openMeanings.delete(id)
        },
        "undo-delete": (el) => {
            const at = el.closest<HTMLElement>("[data-id], [data-row]")
            const id = at?.dataset.id ?? at?.dataset.row
            if (id) (window as any).undoDelete(id)
        },
        speak: (el) => {
            const card = getMyCards().find((c) => c.id === el.closest<HTMLElement>("[data-id]")?.dataset.id)
            if (card) sayWord(card.simp)
        },
        // Choosing cards to print: a tap anywhere on the card picks it.
        "select-card": (el) => {
            const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
            if (id) {
                togglePrintSelection(id)
                el.setAttribute("aria-pressed", String(app.selectedForPrint.has(id)))
            }
        },
    }
    document.addEventListener("click", (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]")
        const run = el && actions[el.dataset.action || ""]
        if (run) run(el, e)
    })
    document.addEventListener("change", (e) => {
        const el = e.target as HTMLElement
        if (el.dataset?.action !== "toggle-print") return
        const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
        if (id) togglePrintSelection(id)
    })
    // Enter or Space on a focusable row or tile acts as a click.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return
        const el = e.target as HTMLElement
        if (el.getAttribute?.("role") === "button" && el.dataset.action) {
            e.preventDefault()
            el.click()
        }
    })
}

export function setupEventListeners() {
    setupDelegatedActions()
    setupCardEditor()
    setupHoldToEdit()
    setupThemePicker()
    setupSearchPage()
    setupBarSearch()
    setupToneStrip()
    setupEditList()
    setupUpdates()
    setupSayTargets()
    setupNewCollection()
    setupFieldClear()
    setupListDetail()
    forgetKokoro()

    // Escape closes the top dialog: the same way Back does when the dialog
    // has a history entry, otherwise with its own close function.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return
        const top = topOverlay()
        if (!top) {
            // Study is a page, but Escape leaves it as it would a dialog.
            if (app.studying) {
                e.preventDefault()
                ;(window as any).closeStudy()
            }
            return
        }
        e.preventDefault()
        if (top.id === "shared-confirm-modal") (window as any).closeConfirmModal()
        else if (history.state?.modal) history.back()
        else (OVERLAY_CLOSERS[top.id] ?? (() => closeOverlay(top.id)))()
    })

}

;(window as any).showStartView = () => {
    app.showStruggling = false
    if (app.currentView === "start" && app.nextView === "start") return
    // Home is every page's parent: up, not a new page on top.
    goUp({ view: "start" }, "#start", () => showView("start"))
}
;(window as any).openCollection = (name: string) => {
    app.currentCollection = name
    app.printSelectionMode = false
    app.selectedForPrint.clear()
    pushHistory({ view: "collection", name }, `#collection=${encodeURIComponent(name)}`)
    showView("collection")
    // The card editor lists dictionary meanings: fetch this collection's
    // while the person looks at the cards, so tapping one opens its editor at
    // once. The worker answers; nothing waits on the page.
    ensureEntriesFor(getMyCards()).catch((err: unknown) => console.warn("Dictionary lookup failed:", err))
}

// Cards that received another card's edits (repair.ts) get their own back,
// and cards stored with meanings left out get them behind their chip
// (meanings.ts completedMeanings). Runs on every start; it finds nothing
// once they are repaired. A repair is an ordinary change, so sync carries it
// to the other devices.
async function repairCopiedCards() {
    const collections = [...Object.values(app.collections), ...Object.values(app.archivedCollections)] as any[]
    const all = collections.flatMap((col) => col.cards)
    await ensureEntriesFor(all) // their dictionary meanings, from the worker
    const defsOf = (c: any) => dictionaryEntryFor(c)?.definitions as string[] | undefined
    const found = findCopiedEdits(all, defsOf)
    const incomplete = all.filter((c) => !found.some((f) => f.card === c) && completedMeanings(c, defsOf(c) ?? []))
    if (!found.length && !incomplete.length) return
    const run = () => {
        for (const { card, from } of found) restoreFromDictionary(card, from, defsOf(card))
        for (const card of incomplete) {
            const fields = completedMeanings(card, defsOf(card) ?? [])
            if (fields) Object.assign(card, fields)
        }
        const changed = new Set([...found.map((f) => f.card), ...incomplete])
        for (const col of collections) if (col.cards.some((c: any) => changed.has(c))) col.lastModified = Date.now()
        saveState()
        rerenderCurrentView()
        if (found.length) console.info(`Repaired ${found.length} card(s) that had another card's pinyin and meanings:`, found.map((f) => `${f.card.simp} (had ${f.from.simp}'s)`).join(", "))
        if (incomplete.length) console.info(`Put the left-out meanings of ${incomplete.length} card(s) behind their "…":`, incomplete.map((c) => c.simp).join(" "))
    }
    // Not under an open editor, nor while one closes (the redraw would cut
    // its animation short): once every editor is shut and has finished.
    const editing = () => !!(app.editingCardId || app.editingCollection)
    if (!editing()) return run()
    const wait = setInterval(() => {
        if (editing()) return
        clearInterval(wait)
        setTimeout(() => (editing() ? repairCopiedCards() : run()), 600) // reopened meanwhile: try again later
    }, 300)
}

/** A collection's card on the home page (or its row) and the page it opens
 *  to share a transition name, so one grows into the other ("open") or
 *  shrinks back into it ("close"), its name gliding between the card and
 *  the top bar's title. Null when the card isn't on the page to grow from. */
function collectionHero(name: string, way: "open" | "close"): Hero | null {
    const find = () => document.querySelector<HTMLElement>(`#collections-grid [data-name="${CSS.escape(name)}"]`)
    if (way === "open" && !find()) return null
    const canvas = document.getElementById("main-canvas")!
    const named: HTMLElement[] = []
    const name_ = (el: HTMLElement | null | undefined, n: string) => {
        if (!el) return
        el.style.viewTransitionName = n
        named.push(el)
    }
    const clear = () => named.splice(0).forEach((el) => (el.style.viewTransitionName = ""))
    const card = () => {
        const el = find()
        if (el && way === "close") el.scrollIntoView({ block: "nearest" })
        name_(el, "coll-hero")
        name_(el?.querySelector<HTMLElement>(".collection-card-title"), "coll-title")
    }
    const page = () => {
        // (the top bar's title takes coll-title from index.html: the bar
        // redraws it a moment later, and a named element replaced
        // mid-transition ends the transition)
        name_(canvas, "coll-hero")
    }
    return way === "open"
        ? { before: card, after: () => (clear(), page()), clear }
        : { before: page, after: () => (clear(), card()), clear }
}

export let firstViewShown = false
export function showView(view: "start" | "collection" | "archive" | "progress" | "custom" | "allcards") {
    app.nextView = view
    // Leaving the page (by any route: button, keyboard, Back) keeps the edits
    // of a card being edited, before the collection is closed.
    if (app.editingCardId) finishEditing(true, false)
    if (app.editingCollection) finishCollectionEditing(true, false)
    // Leaving a collection (or opening another) carries out its deletions
    // and ends a search for words to add.
    applyPendingDeletes()
    endSearch(false)
    endNewCollection(false)
    const update = () => {
        app.currentView = view
        if (view !== "archive") document.documentElement.classList.remove("archive-empty")
        if (view !== "collection") {
            app.currentCollection = ""
            app.printSelectionMode = false
            app.selectedForPrint.clear()
        }
        document.getElementById("start-view")!.style.display =
            view === "start" ? "block" : "none"
        document.getElementById("archive-view")!.style.display =
            view === "archive" ? "block" : "none"
        document.getElementById("collection-view")!.style.display =
            view === "collection" ? "block" : "none"
        document.getElementById("progress-view")!.style.display = view === "progress" ? "block" : "none"
        document.getElementById("custom-view")!.style.display = view === "custom" ? "block" : "none"
        document.getElementById("allcards-view")!.style.display = view === "allcards" ? "block" : "none"

        // one list with its floating card at a time: its ids (ld-pane, ld-slider) are the page's
        const other = document.getElementById(view === "allcards" ? "my-cards-grid" : "all-cards-grid")
        if (other) other.innerHTML = ""
        if (view === "start") renderCollections()
        else if (view === "archive") (window as any).renderArchivedCollections()
        else if (view === "progress") renderProgress()
        else if (view === "custom") (window as any).renderCustomStudy()
        else if (view === "allcards") (window as any).renderAllCards()
        else renderMyCards()
        // Every page starts at its top: the page scroller is shared, so the
        // home page came back scrolled as far as Progress or a long
        // collection had been (a new collection, at the top, looked gone).
        document.getElementById("main-canvas")?.scrollTo(0, 0)
        renderBars()
    }

    if (!firstViewShown) {
        // First render after load: no animation.
        firstViewShown = true
        update()
        return
    }
    // The motion says where you went (index.html, VIEW TRANSITIONS): pages
    // below Home slide in from the right and back out, a collection too
    // unless Settings has it grow out of its card and shrink back into it;
    // pages side by side fade through.
    const from = app.currentView
    const coll = app.currentCollection // the one opened, or the one being left
    const grow = collectionMotion() === "grow" // else it slides, as Progress and Archive do
    const hero = !grow
        ? null
        : from === "start" && view === "collection" ? collectionHero(coll, "open") : from === "collection" && view === "start" ? collectionHero(coll, "close") : null
    // Beside the sidebar every page is a sibling of the others: the new one
    // crossfades over the old in place ("pane"), the sidebar still; no push
    // from the right, no fade-through to the background.
    const panes = document.documentElement.hasAttribute("data-panes")
    const kind: TransitionKind = panes
        ? "pane"
        : hero
          ? from === "start" ? "open" : "close"
          : PAGE_DEPTH[view] > PAGE_DEPTH[from] ? "forward" : PAGE_DEPTH[view] < PAGE_DEPTH[from] ? "back" : "swap"
    runTransition(update, kind, hero ?? undefined)
}

;(window as any).showProgressView = () => {
    pushHistory({ view: "progress" }, "#progress")
    showView("progress")
}
;(window as any).showCustomStudy = () => {
    if (app.currentView === "custom") return
    pushHistory({ view: "custom" }, "#custom-study")
    showView("custom")
}
;(window as any).showAllCards = () => {
    if (app.currentView === "allcards") return
    pushHistory({ view: "allcards" }, "#all-cards")
    showView("allcards")
}
;(window as any).showArchiveView = () => {
    pushHistory({ view: "archive" }, "#archive")
    showView("archive")
}
// Only the words you struggle with (forgotten twice or more, or likely
// forgotten now), and back.
;(window as any).toggleShowStruggling = () => {
    runTransition(() => {
        app.showStruggling = !app.showStruggling
        renderMyCards()
    }, "swap")
}
;(window as any).renderArchivedCollections = () => {
    renderCollectionGrid("archived-collections-grid", app.archivedCollections, true)
}

/** The splash fades out once the first screen is drawn: shown at least
 *  ~0.4s from the page's start, so it is seen rather than flashed. */
function hideSplash() {
    const splash = document.getElementById("splash")
    if (!splash) return
    setTimeout(() => {
        splash.classList.add("is-gone")
        setTimeout(() => splash.remove(), 600)
    }, Math.max(0, 400 - performance.now()))
}

document.addEventListener("DOMContentLoaded", () => {
    init().catch((err) => {
        console.error("Startup failed:", err)
        alert("Chinese Cards could not load your saved cards. Please reload.")
    })
})

// Kokoro, a voice tried as a second Hear button and removed (it sounded
// distorted): free what it left in browsers that pressed it, its model
// (kept by Transformers.js, about 92 MB), its voice and its setting.
function forgetKokoro() {
    try {
        localStorage.removeItem("chinese-cards-kokoro")
        if (!("caches" in self)) return
        for (const name of ["transformers-cache", "kokoro-voices"])
            caches.delete(name).catch((err) => console.warn(`Couldn't remove the ${name} cache:`, err))
    } catch (err) {
        console.warn("Couldn't clear what Kokoro left:", err)
    }
}
