import { app } from "./state.ts"

// App lifecycle
// The collection named in a "#collection=…" address, or null. (Its name is
// URI-encoded, so a raw "&" starts what follows: "&study=quiz".)
export function collectionFromHash(hash: string): string | null {
    if (!hash.startsWith("#collection=")) return null
    try {
        return decodeURIComponent(hash.substring(12).split("&")[0]!)
    } catch {
        return null
    }
}

// ── Dialogs ────────────────────────────────────────────────────────────
// Every overlay in index.html is a <dialog class="overlay">. openOverlay
// shows it as a modal (page behind inert, focus kept inside), then fades it
// in; closeOverlay fades it out and closes it, which returns focus.
// The fade length is set once, in CSS (--dialog-fade in index.html).
export const OVERLAY_FADE_MS = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dialog-fade")) || 180
export const closingTimers = new Map<string, ReturnType<typeof setTimeout>>()
export const overlayStack: string[] = [] // open dialogs, last = on top
// Run before any overlay opens (the card editor uses it to end editing).
const beforeOverlay: ((id: string) => void)[] = []
export function onOverlayOpen(f: (id: string) => void) {
    beforeOverlay.push(f)
}
/** What happens before a dialog opens, for a page that covers the screen
 *  the same way (Study): editing ends, a running transition stops. */
export function beforeCovering(id: string) {
    for (const f of beforeOverlay) f(id)
}
/** Study in an address: "#collection=…&study=quiz", or Quiz all's "#all&study=quiz". */
/** (…&scope=all: every collection, chosen from a collection's page; …&intro:
 *  the question before a collection's round, study.ts studyCollection.) */
export function studyFromHash(hash: string): { mode: "cards" | "quiz"; all: boolean; intro: boolean } | null {
    const m = hash.match(/[#&]study=(cards|quiz)\b/)
    return m ? { mode: m[1] as "cards" | "quiz", all: hash.startsWith("#all") || /&scope=all\b/.test(hash), intro: /&intro\b/.test(hash) } : null
}
// ── Dialogs change size smoothly ───────────────────────────────────────────
// A dialog's height follows its content, which CSS can't transition. So each
// dialog box is watched, and when its content makes it larger or smaller (the
// Print dialog switching orientation, a Settings tab, search results) it
// animates from the old size to the new one instead of jumping. Only while
// it is open: never as it opens or closes. Not when the window itself was
// resized, and not with reduced motion.
const RESIZE_MS = 220
const watched = new WeakSet<HTMLElement>()
// Continuous input (a slider being dragged) changes sizes many times a
// second; animating each change only makes them trail behind. While a slider
// moves, and for a moment after, <html data-live-input> is set: size
// animations (here, and the CSS ones keyed to it) stand aside.
let liveTimer: ReturnType<typeof setTimeout> | null = null
document.addEventListener(
    "input",
    (e) => {
        if ((e.target as HTMLInputElement)?.type !== "range") return
        document.documentElement.dataset.liveInput = ""
        if (liveTimer) clearTimeout(liveTimer)
        liveTimer = setTimeout(() => delete document.documentElement.dataset.liveInput, 300)
    },
    true,
)
const liveInput = () => "liveInput" in document.documentElement.dataset
function animateSizeChanges(box: HTMLElement) {
    if (watched.has(box) || typeof ResizeObserver === "undefined") return
    watched.add(box)
    let last: { w: number; h: number; vw: number; vh: number } | null = null
    let running: Animation | null = null
    new ResizeObserver(() => {
        const r = box.getBoundingClientRect()
        const now = { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight }
        const before = last
        last = now
        if (running || !before || !r.width) return // mid-animation, or first sight / hidden
        // Opening or closing is a scale and a fade (index.html, .dialog): the
        // box is its final size from the first frame. A size taken while it
        // was shut (0 × 0), or a change while it fades in or out (content drawn
        // as it opens), is not animated: it grew from nothing on every second
        // opening, a width and height animation under the scale.
        if (!before.w || !before.h || overlayFading() || !box.closest(".overlay.open")) return
        if (before.vw !== now.vw || before.vh !== now.vh) return // the window changed, not the content
        if (Math.abs(before.h - now.h) < 2 && Math.abs(before.w - now.w) < 2) return
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || liveInput()) return
        const overflow = box.style.overflow
        box.style.overflow = "hidden"
        running = box.animate(
            [
                { width: `${before.w}px`, height: `${before.h}px` },
                { width: `${now.w}px`, height: `${now.h}px` },
            ],
            { duration: RESIZE_MS, easing: "cubic-bezier(.2, 0, 0, 1)" },
        )
        running.finished
            .catch(() => {})
            .finally(() => {
                running = null
                box.style.overflow = overflow
                const end = box.getBoundingClientRect()
                last = { w: end.width, h: end.height, vw: innerWidth, vh: innerHeight }
            })
    }).observe(box)
}

// When a dialog last started opening or closing: while it fades, nothing
// else may animate the page (see runTransition).
let fadingUntil = 0
export const overlayFading = () => performance.now() < fadingUntil
export const anyOverlayOpen = () => !!document.querySelector("dialog.overlay.open")

/** modal false: a page beside the sidebar (Settings), not a window over all. */
export function openOverlay(id: string, modal = true) {
    const el = document.getElementById(id) as HTMLDialogElement | null
    if (!el) return
    if (!el.classList.contains("open")) fadingUntil = performance.now() + OVERLAY_FADE_MS
    const box = el.querySelector<HTMLElement>(".dialog")
    if (box) animateSizeChanges(box)
    if (!el.open) for (const f of beforeOverlay) f(id)
    clearTimeout(closingTimers.get(id))
    if (!el.open) {
        if (modal) el.showModal?.()
        else el.show?.()
        if (!el.dataset.cancelHandled) {
            // Escape is handled by the app's own key handler (history, confirms).
            el.addEventListener("cancel", (e) => e.preventDefault())
            el.dataset.cancelHandled = "1"
        }
    }
    const at = overlayStack.indexOf(id)
    if (at !== -1) overlayStack.splice(at, 1)
    overlayStack.push(id)
    requestAnimationFrame(() => el.classList.add("open"))
}
export function closeOverlay(id: string) {
    const el = document.getElementById(id) as HTMLDialogElement | null
    if (!el) return
    if (overlayStack.includes(id)) overlayStack.splice(overlayStack.indexOf(id), 1)
    if (el.classList.contains("open")) fadingUntil = performance.now() + OVERLAY_FADE_MS
    el.classList.remove("open")
    clearTimeout(closingTimers.get(id))
    closingTimers.set(id, setTimeout(() => el.open && !el.classList.contains("open") && el.close(), OVERLAY_FADE_MS))
}
export function topOverlay(): HTMLElement | null {
    const id = overlayStack[overlayStack.length - 1]
    return id ? document.getElementById(id) : null
}
// Dialogs without a history entry close with these on Escape.
export const OVERLAY_CLOSERS: Record<string, () => void> = {
    "archived-collection-options-modal": () => (window as any).closeArchivedOptionsModal(),
    "archive-collection-modal": () => (window as any).closeArchiveConfirmModal(),
    "delete-collection-modal": () => window.closeDeleteCollectionModal(),
    "pdf-ready-modal": () => (window as any).closePdfReadyModal(),
}

// ── History ────────────────────────────────────────────────────────────
// Pages (start, collection, archive) each get a history entry with their own
// address. An open dialog gets an entry too, so Back closes it; that entry
// keeps the page's state and address, so reloading stays on the page.
// Closing a dialog with its own button goes back over its entry, and any
// navigation started meanwhile waits until that has happened.
export type DialogName = "add" | "new" | "edit" | "collection" | "settings" | "study" | "print" | "word"
export let dialogPopPending = false
export let afterDialogPop: (() => void)[] = []

export function pushHistory(state: any, url?: string) {
    // A page's entry remembers the page it was opened from, so the way up
    // (goUp) can tell whether Back would land on the parent.
    const push = () => history.pushState(state.modal ? state : { ...state, from: pageState() }, "", url)
    if (dialogPopPending) afterDialogPop.push(push)
    else push()
}
export function replaceHistory(state: any, url?: string) {
    const replace = () => history.replaceState(state, "", url)
    if (dialogPopPending) afterDialogPop.push(replace)
    else replace()
}
/** Up to `parent` (a page's way back): Back itself when the entry below is
 *  that parent, so the history is the hierarchy, and the system Back and
 *  the on-screen one do the same thing; otherwise this entry becomes the
 *  parent's (opened by a link, a reload, or a page reached sideways), so
 *  Back never replays pages already left. `show` draws the parent. */
export function goUp(parent: { view: string; name?: string }, url: string, show: () => void) {
    const st = history.state
    const same = (a: any, b: any) => !!a && a.view === b.view && (a.view !== "collection" || a.name === b.name)
    if (!dialogPopPending && st && !st.modal && same(st.from, parent)) {
        history.back() // popstate draws the parent
        return
    }
    replaceHistory({ ...parent, from: st?.from?.from ?? null }, url)
    show()
}
export function pageState() {
    return app.currentView === "collection"
        ? { view: "collection", name: app.currentCollection }
        : { view: app.currentView }
}
export function pushDialogEntry(dialog: DialogName, extra: Record<string, unknown> = {}) {
    pushHistory({ ...pageState(), ...extra, modal: dialog })
}
// Called first on popstate: true when that Back came from a dialog closing
// itself (popDialogEntry); then runs any navigation that waited for it.
export function finishDialogPop(): boolean {
    if (!dialogPopPending) return false
    dialogPopPending = false
    const queued = afterDialogPop
    afterDialogPop = []
    queued.forEach((f) => f())
    return true
}
export function popDialogEntry(dialog: DialogName) {
    if (dialogPopPending || history.state?.modal !== dialog) return
    dialogPopPending = true
    history.back()
}

export let sharedConfirmAction: (() => void) | null = null
export function setConfirmAction(action: (() => void) | null) {
    sharedConfirmAction = action
}

// General confirmation using the shared confirm dialog: Cancel (or Escape)
// and the main action, and optionally a third answer between them (Save
// your changes?: Keep editing / Discard / Save). onCancel runs when it is
// closed without an answer.
let sharedCancel: (() => void) | null = null
let sharedAlt: (() => void) | null = null
export function confirmDialog(o: { title: string; desc: string; confirmLabel: string; onConfirm: () => void; cancelLabel?: string; onCancel?: () => void; altLabel?: string; onAlt?: () => void }) {
    const set = (id: string, text: string) => {
        const el = document.getElementById(id)
        if (el) el.textContent = text
    }
    set("confirm-modal-title", o.title)
    set("confirm-modal-desc", o.desc)
    set("confirm-card-hanzi", "")
    set("confirm-card-english", "")
    const hint = document.getElementById("confirm-modal-hint")
    if (hint) hint.style.display = "none"
    set("btn-confirm-shared", o.confirmLabel)
    set("btn-confirm-cancel", o.cancelLabel ?? "Cancel")
    const alt = document.getElementById("btn-confirm-alt")
    if (alt) {
        alt.hidden = !o.altLabel
        alt.textContent = o.altLabel ?? ""
    }
    sharedConfirmAction = o.onConfirm
    sharedCancel = o.onCancel ?? null
    sharedAlt = o.onAlt ?? null
    openOverlay("shared-confirm-modal")
}
;(window as any).closeConfirmModal = () => {
    closeOverlay("shared-confirm-modal")
    sharedConfirmAction = null
    sharedAlt = null
    const cancel = sharedCancel
    sharedCancel = null
    cancel?.()
}

document.getElementById("btn-confirm-shared")?.addEventListener("click", () => {
    if (sharedConfirmAction) {
        const act = sharedConfirmAction
        sharedCancel = null
        window.closeConfirmModal()
        act()
    }
})
document.getElementById("btn-confirm-alt")?.addEventListener("click", () => {
    const act = sharedAlt
    sharedCancel = null
    window.closeConfirmModal()
    act?.()
})
