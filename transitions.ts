import { OVERLAY_FADE_MS, anyOverlayOpen, onOverlayOpen, overlayFading } from "./dialogs.ts"
import { app } from "./state.ts"


// ── Transitions ─────────────────────────────────────────────────────────────
// Every animated change goes through runTransition. The kind is put on <html>
// as data-nav for the length of the transition and index.html styles it:
// "forward"/"back" move between pages (direction from page depth), "swap"
// changes the view in place, "cards" animates cards inside a collection (only
// then does each card get its own transition name).
// "study-in"/"study-out" move Study over the page and off it again: the
// same slide as "forward"/"back", but of the whole screen, bars included.
export type TransitionKind = "forward" | "back" | "open" | "close" | "swap" | "cards" | "edit" | "theme" | "study-in" | "study-out" | "pane"
/** Elements that move between pages as one ("open"/"close"): named in the
 *  old state (before), renamed for the new (after), cleared when it ends. */
export interface Hero {
    before(): void
    after(): void
    clear(): void
}
export const PAGE_DEPTH: Record<"start" | "collection" | "archive" | "progress" | "custom" | "allcards", number> = { start: 0, archive: 1, collection: 1, progress: 1, custom: 1, allcards: 1 }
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

// The cards (and rows) that carry a transition name, and which of them the
// page's edge cuts (or that were cut in the state before): marked .vt-cut,
// which takes their name away (index.html).
// Every card is measured first, then marked: a mark between two measures
// made the browser lay the page out again for the next one, once a card
// (a 2,497-card collection took 17 seconds to open Add).
function markCut(cut: Set<string>) {
    const page = document.getElementById("main-canvas")?.getBoundingClientRect()
    if (!page) return
    const named: [HTMLElement, string][] = []
    for (const el of document.querySelectorAll<HTMLElement>("#my-cards-grid :is(.card-wrapper, .cl-row, .cl-editor, .sr-row)")) {
        const name = el.style.getPropertyValue("--vt-name").trim()
        if (!name) continue
        named.push([el, name])
        // its pill can reach past its edge; a hidden one has no box
        const r = el.getBoundingClientRect()
        if (!r.height) continue
        const pill = el.querySelector(".ce-pill")?.getBoundingClientRect()
        const top = Math.min(r.top, pill?.top ?? r.top), bottom = Math.max(r.bottom, pill?.height ? pill.bottom : r.bottom)
        if (top < page.top - 0.5 || bottom > page.bottom + 0.5) cut.add(name)
    }
    for (const [el, name] of named) if (cut.has(name)) el.classList.add("vt-cut")
}

// A card with an edit bar, before or after the change, lifts above its
// neighbours for the transition: each card is a layer of its own then,
// stacked in page order, so the next row's cards were drawn over the bar
// where it hangs past its card's edge (index.html: view-transition-class
// "lift"). Collected over both states, so a closing editor's bar stays on
// top as it fades as much as an opening one's.
function markLift(lift: Set<string>) {
    const els = [...document.querySelectorAll<HTMLElement>("#my-cards-grid :is(.card-wrapper, .cl-row, .cl-editor)")]
    for (const el of els) {
        const name = el.style.getPropertyValue("--vt-name").trim()
        if (name && el.querySelector(".ce-pill")) lift.add(name)
    }
    for (const el of els) {
        if (!lift.has(el.style.getPropertyValue("--vt-name").trim())) continue
        el.style.setProperty("view-transition-class", "lift")
        el.classList.add("vt-lift")
    }
}

// While the browser has already animated a navigation itself (Safari's
// swipe back or forward: popstate's hasUAVisualTransition), the page's own
// transition would play the move a second time: inside instantly(), every
// change is made at once.
let instant = 0
export function instantly<T>(f: () => T): T {
    instant++
    try {
        return f()
    } finally {
        instant--
    }
}
export function runTransition(update: () => void, kind: TransitionKind, hero?: Hero) {
    const root = document.documentElement
    // Beside the sidebar a fade-through (Cards / List, New collection, a
    // mode) is the calm crossfade in place instead, as page changes are.
    if (kind === "swap" && root.hasAttribute("data-panes")) kind = "pane"
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    // Study covers the screen as a dialog does: nothing behind it animates
    // (a whole-screen snapshot would flash Study), only Study's own coming
    // and going.
    const covered = anyOverlayOpen() || (app.studying && kind !== "study-in" && kind !== "study-out")
    const blocked = overlayFading() || (covered && kind !== "theme")
    if (!(document as any).startViewTransition || reduce || blocked || instant > 0) {
        update()
        return
    }
    root.dataset.nav = kind
    // Cards move as layers of their own only when wholly inside the page:
    // a transition's layers are drawn above everything, unclipped, so a card
    // half under a bar showed over it whole (browsers that don't honour the
    // bars' z-index on their layers drew it above them too). One cut by the
    // page's edge stays in the page's snapshot, clipped like the card; it
    // fades with the page instead of moving.
    const cut = kind === "cards" || kind === "edit" ? new Set<string>() : null
    if (cut) markCut(cut)
    const lift = cut ? new Set<string>() : null
    if (lift) markLift(lift)
    hero?.before()
    const done = () => {
        hero?.clear()
        delete root.dataset.nav
        if (cut) document.querySelectorAll(".vt-cut").forEach((el) => el.classList.remove("vt-cut"))
        document.querySelectorAll<HTMLElement>(".vt-lift").forEach((el) => {
            el.classList.remove("vt-lift")
            el.style.removeProperty("view-transition-class")
        })
    }
    try {
        const t = (document as any).startViewTransition(() => {
            update()
            if (cut) markCut(cut) // the new state: cut before or now
            if (lift) markLift(lift) // and lifted if it had a bar before or has one now
            hero?.after()
        })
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
