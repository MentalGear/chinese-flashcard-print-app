import { OVERLAY_FADE_MS, anyOverlayOpen, onOverlayOpen, overlayFading } from "./dialogs.ts"


// ── Transitions ─────────────────────────────────────────────────────────────
// Every animated change goes through runTransition. The kind is put on <html>
// as data-nav for the length of the transition and index.html styles it:
// "forward"/"back" move between pages (direction from page depth), "swap"
// changes the view in place, "cards" animates cards inside a collection (only
// then does each card get its own transition name).
export type TransitionKind = "forward" | "back" | "swap" | "cards" | "edit" | "theme"
export const PAGE_DEPTH: Record<"start" | "collection" | "archive" | "progress", number> = { start: 0, archive: 1, collection: 1, progress: 1 }
// Changes to the cards in a collection (add, remove, hide, show) run as one
// smooth transition: the changed card fades and shrinks a little in place
// while the others glide to their new spots. If a dialog has just closed, it
// first finishes fading so it isn't caught in the transition.
export function animateCards(update: () => void) {
    setTimeout(() => runTransition(update, "cards"), OVERLAY_FADE_MS + 10)
}

// A View Transition covers the whole document: it snapshots the page, open
// dialogs included, and shows the snapshots until it ends. A dialog that is
// fading in or out at that moment freezes mid-fade and jumps. So:
//  - no transition starts while a dialog is fading in or out;
//  - none while a dialog is open, except "theme", which is made for that
//    (Settings crossfades its own colors while it stands still);
//  - opening a dialog ends a running transition at once.
// The change itself always happens; only its animation is left out, and it
// is behind the dialog anyway.
let running: { skipTransition?: () => void } | null = null
onOverlayOpen(() => running?.skipTransition?.())

export function runTransition(update: () => void, kind: TransitionKind) {
    const root = document.documentElement
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const blocked = overlayFading() || (anyOverlayOpen() && kind !== "theme")
    if (!(document as any).startViewTransition || reduce || blocked) {
        update()
        return
    }
    root.dataset.nav = kind
    const done = () => {
        delete root.dataset.nav
    }
    try {
        const t = (document as any).startViewTransition(update)
        running = t
        t.ready?.catch(() => {})
        t.updateCallbackDone?.catch(() => {})
        t.finished
            ?.catch(() => {})
            .finally(() => {
                if (running === t) running = null
                done()
            })
    } catch {
        done()
        update()
    }
}
