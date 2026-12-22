import { OVERLAY_FADE_MS } from "./dialogs.ts"


// ── Transitions ─────────────────────────────────────────────────────────────
// Every animated change goes through runTransition. The kind is put on <html>
// as data-nav for the length of the transition and index.html styles it:
// "forward"/"back" move between pages (direction from page depth), "swap"
// changes the view in place, "cards" animates cards inside a collection (only
// then does each card get its own transition name).
export type TransitionKind = "forward" | "back" | "swap" | "cards" | "edit" | "theme"
export const PAGE_DEPTH: Record<"start" | "collection" | "archive", number> = { start: 0, archive: 1, collection: 1 }
// Changes to the cards in a collection (add, remove, hide, show) run as one
// smooth transition: the changed card fades and shrinks a little in place
// while the others glide to their new spots. If a dialog has just closed, it
// first finishes fading so it isn't caught in the transition.
export function animateCards(update: () => void) {
    setTimeout(() => runTransition(update, "cards"), OVERLAY_FADE_MS + 10)
}

export function runTransition(update: () => void, kind: TransitionKind) {
    const root = document.documentElement
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (!(document as any).startViewTransition || reduce) {
        update()
        return
    }
    root.dataset.nav = kind
    const done = () => {
        delete root.dataset.nav
    }
    try {
        const t = (document as any).startViewTransition(update)
        t.ready?.catch(() => {})
        t.updateCallbackDone?.catch(() => {})
        t.finished?.catch(() => {}).finally(done)
    } catch {
        done()
        update()
    }
}
