// ── List view: the list and a word's card beside it ───────────────────────
// In List view the rows only pick a word; the word itself is shown, and
// edited, on its real card (render.ts cardHtml) in a pane beside the list:
// a vertical slider of the collection's cards, one at a time, the next one
// peeking below. Picking a row scrolls the slider to its card; scrolling the
// slider picks the card in view, and its row turns teal. On a phone the
// pane is a page of its own, sliding in over the list (Back closes it).
//
// The cards live in :is(#my-cards-grid, #all-cards-grid) with the rows, so the editor, delete
// with Undo and the card transitions find them as in Cards view; the rows
// carry data-row (not data-id) for that reason.
//
// Choosing cards to print, editing the whole collection and searching keep
// the plain list (render.ts), which needs the whole width.

import { app, readOnly } from "./state.ts"
import { runTransition } from "./transitions.ts"
import { popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { esc, quoted } from "./ui.ts"
import { removeFromBar } from "./search-page.ts"

let picked: string | null = null
const allCardsFind = (id: string) => Object.values(app.collections).flatMap((c: any) => c.cards).find((c: any) => c.id === id)
// Three panes: the card floats over the words until closed (✕ or Esc); picking
// a word opens it again.
let paneClosed = false
/** The card floats over the words: any screen wider than a phone. */
const panes = () => document.documentElement.dataset.vp === "wide"
export const pickedWord = () => picked

/** The list and its pane are shown (List view, not printing or editing all). */
export function listDetailShown(): boolean {
    return app.collectionListView && !app.printSelectionMode && !app.editingCollection && !app.searching
}

const ICON_BACK = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`
const ICON_EDIT = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`

/** The list (rows as given) and the pane with every card, in order. */
// Another collection or page (by the sidebar, a link or Back/Forward): an
// open card closes, sliding out with the page change (its view-transition
// name in index.html), rather than staying open over words it isn't about.
let shownFor = ""
export function listDetailHtml(cards: any[], list: string, cardsHtml: string): string {
    const now = `${app.currentView}|${app.currentCollection ?? ""}`
    if (shownFor && now !== shownFor && !paneClosed) {
        paneClosed = true
        document.documentElement.setAttribute("data-card-closed", "")
    }
    shownFor = now
    if (!picked || !cards.some((c) => c.id === picked)) picked = cards[0]?.id ?? null
    const at = Math.max(0, cards.findIndex((c) => c.id === picked))
    return `<div class="list-detail">
        <div class="ld-list">${list}</div>
        <aside class="ld-pane" id="ld-pane" aria-label="Cards in ${esc(app.currentCollection ?? "")}"${paneClosed ? " hidden" : ""}>
            <button type="button" class="ld-close" data-ld="close-pane" aria-label="Close the card" title="Close (Esc)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
            <div class="ld-phone-head">
                <button type="button" class="ld-icon" data-ld="close" aria-label="Back to the list">${ICON_BACK}</button>
                <div class="ld-phone-title"><b>${esc(app.currentCollection ?? "")}</b><span id="ld-count">${at + 1} of ${cards.length}</span></div>
                <span aria-hidden="true"></span>
            </div>
            ${readOnly() ? "" : `<div class="ld-tools">
                <button type="button" class="btn btn-secondary" data-ld="edit">Edit word</button>
                <button type="button" class="btn-link ld-remove" data-ld="remove">Remove from list</button>
            </div>`}
            <div class="ld-slider" id="ld-slider" tabindex="-1">${cardsHtml}</div>
        </aside>
    </div>`
}

const slider = () => document.getElementById("ld-slider")
const cardEl = (id: string) => slider()?.querySelector<HTMLElement>(`:scope > [data-id="${CSS.escape(id)}"]`) ?? null
const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

// Rows and the count follow the picked word (no redraw: just their marks).
function markPicked(scrollRow: boolean) {
    const rows = document.querySelectorAll<HTMLElement>(":is(#my-cards-grid, #all-cards-grid) .ld-list [data-row]")
    let n = 0, at = 0
    rows.forEach((r) => {
        n++
        const on = r.dataset.row === picked
        if (on) at = n
        r.setAttribute("aria-current", String(on))
        if (on && scrollRow) r.scrollIntoView({ block: "nearest", behavior: reduce() ? "auto" : "smooth" })
    })
    const count = document.getElementById("ld-count")
    if (count) count.textContent = `${at} of ${n}`
}

// Scrolling the slider picks the card in view; a pick's own scroll doesn't
// pick the cards it passes on the way.
let steering = false
let observer: IntersectionObserver | null = null
function watch() {
    observer?.disconnect()
    const s = slider()
    if (!s) return
    observer = new IntersectionObserver(
        (entries) => {
            if (steering) return
            const best = entries.filter((e) => e.isIntersecting && e.intersectionRatio > 0.55).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
            const id = (best?.target as HTMLElement | undefined)?.dataset.id
            if (id && id !== picked) {
                picked = id
                markPicked(true)
            }
        },
        { root: s, threshold: [0.55] },
    )
    s.querySelectorAll<HTMLElement>(":scope > [data-id]").forEach((c) => observer!.observe(c))
}
function scrollToPicked(smooth: boolean) {
    const s = slider(), c = picked ? cardEl(picked) : null
    if (!s || !c) return
    steering = true
    // the card's top at the slider's, below its top fade
    const padTop = parseFloat(getComputedStyle(s).paddingTop) || 0
    s.scrollTo({ top: c.offsetTop - s.offsetTop - padTop, behavior: smooth && !reduce() ? "smooth" : "auto" })
    const done = () => {
        steering = false
        s.removeEventListener("scrollend", done)
    }
    s.addEventListener("scrollend", done)
    setTimeout(done, smooth ? 700 : 50)
}

/** After the list has been drawn: the slider on the picked card, its row marked. */
/** The card floats over the results of the bar's search too (search-page.ts). */
const detailShown = () => app.currentView === "allcards" || listDetailShown() || (app.searching && document.documentElement.hasAttribute("data-panes"))
export function afterListDetail() {
    if (!detailShown()) return closePage(false)
    addFooters()
    markPicked(revealRow) // after a removal: the new current row scrolled into view
    revealRow = false
    scrollToPicked(false)
    watch()
}

/** Each card's own actions on a strip along its bottom edge: Edit word and
 *  Remove from list act on that card, whichever is in view. */
function addFooters() {
    slider()?.querySelectorAll<HTMLElement>(":scope > [data-id]").forEach((w) => {
        const card = w.querySelector<HTMLElement>(".card")
        if (!card || card.querySelector(":scope > .ld-foot")) return
        const id = esc(w.dataset.id ?? "")
        // All my cards: the collections the word is in, each opening it
        if (app.currentView === "allcards") {
            const card0 = allCardsFind(w.dataset.id ?? "")
            const names: string[] = card0 ? (window as any).collectionsOfCard?.(card0) ?? [] : []
            return card.insertAdjacentHTML("beforeend", `<div class="ld-foot ld-foot-in"><span>In</span>${names.map((n) => `<button type="button" class="btn btn-secondary" data-ld="open" data-name="${esc(n)}">${esc(n)}</button>`).join("")}</div>`)
        }
        // a dictionary word, previewed while searching: Add to the collection
        if (id.startsWith("sr-"))
            return card.insertAdjacentHTML("beforeend", `<div class="ld-foot"><button type="button" class="btn btn-primary" data-sr="add" data-key="${id.slice(3)}">+ Add to ${esc(quoted(app.currentCollection ?? ""))}</button></div>`)
        // an archived collection, read: its cards have nothing to edit or remove
        if (readOnly()) return
        // while searching, a word of the collection's is shown in the list,
        // not edited here: Show in list ends the search on it
        const main = app.searching
            ? `<button type="button" class="btn btn-secondary ld-foot-edit" data-ld="show" data-for="${id}"><span>Show in list</span></button>`
            : `<button type="button" class="btn btn-secondary ld-foot-edit" data-ld="edit" data-for="${id}">${ICON_EDIT}<span>Edit word</span></button>`
        card.insertAdjacentHTML(
            "beforeend",
            `<div class="ld-foot">${main}<button type="button" class="btn-link ld-remove" data-ld="remove" data-for="${id}">Remove from list</button></div>`,
        )
    })
}
function setPaneClosed(closed: boolean) {
    if (paneClosed === closed) return
    const pane = document.getElementById("ld-pane")
    const apply = () => {
        paneClosed = closed
        pane?.toggleAttribute("hidden", closed)
        document.documentElement.toggleAttribute("data-card-closed", closed)
    }
    // the card is a drawer: its own CSS transition slides it in and out
    if (panes()) apply()
    else runTransition(apply, "swap")
    if (!closed) scrollToPicked(false)
    // closed: focus back on the word's row, where it was opened from
    else setTimeout(() => (picked ? document.querySelector<HTMLElement>(`:is(#my-cards-grid, #all-cards-grid) [data-row="${CSS.escape(picked)}"]`) : null)?.focus({ preventScroll: true }), 50)
}
export const cardPaneOpen = () => panes() && detailShown() && !paneClosed

// ── Removing the card that is shown ──────────────────────────────────────
// However a card is removed (its card's Remove, a row's, Delete in the
// editor, the bar's search), the card or page showing it stays open and
// moves to the card that takes its place (the next in the list, or the one
// before when it was the last); only an empty collection closes it. Called
// before the redraw, which then shows the new card (the usual crossfade)
// and scrolls its row into view. Undo changes nothing here: the card comes
// back in its place and the card shown stays as it is.
let revealRow = false
/** Returns whether the removed card was the one shown (its row is then
 *  under the card, or off the page on a phone: the caller offers Undo in a
 *  toast as well). */
export function stepOffRemoved(id: string): boolean {
    if (picked !== id) return false
    const shown = wordPageOpen || (panes() && detailShown() && !paneClosed)
    const s = slider()
    const ids = s ? [...s.querySelectorAll<HTMLElement>(":scope > [data-id]")].filter((w) => !w.classList.contains("is-pending-delete")).map((w) => w.dataset.id!) : []
    const at = ids.indexOf(id)
    const next = at === -1 ? null : (ids[at + 1] ?? ids[at - 1] ?? null)
    if (next) {
        picked = next
        revealRow = true
        return shown
    }
    // the last card: nothing left to show
    if (wordPageOpen) closePage()
    else if (panes() && !paneClosed) setPaneClosed(true)
    return shown
}

/** Every way of choosing a word to see (a list row, a search result) opens
 *  the card if it was closed: the card is where a chosen word is shown. */
export function openCard() {
    if (panes() && paneClosed) setPaneClosed(false)
}
export function pickWord(id: string) {
    picked = id
    markPicked(false)
    if (panes() && paneClosed) {
        setPaneClosed(false)
        return
    }
    if (document.documentElement.dataset.vp === "narrow") return openPage()
    // a row picked: the card is simply there (no scroll through the others)
    scrollToPicked(false)
}

// ── On a phone: the cards as a page of their own ─────────────────────────
export let wordPageOpen = false
function openPage() {
    if (wordPageOpen) return scrollToPicked(true)
    runTransition(() => {
        wordPageOpen = true
        document.body.classList.add("word-open")
        scrollToPicked(false)
    }, "forward")
    pushDialogEntry("word")
    setTimeout(() => slider()?.focus({ preventScroll: true }), 50)
}
/** Leaves the phone's word page (Back, or its back button). */
export function closePage(animate = true, fromHistory = false) {
    if (!wordPageOpen) return
    const shut = () => {
        wordPageOpen = false
        document.body.classList.remove("word-open")
    }
    if (animate) runTransition(shut, "back")
    else shut()
    if (!fromHistory) popDialogEntry("word")
    // its row, back on the list
    const row = picked ? document.querySelector<HTMLElement>(`:is(#my-cards-grid, #all-cards-grid) .ld-list [data-row="${CSS.escape(picked)}"]`) : null
    row?.focus({ preventScroll: true })
}

export function setupListDetail() {
    document.addEventListener("click", (e) => {
        const t = e.target as HTMLElement
        const row = t.closest<HTMLElement>(":is(#my-cards-grid, #all-cards-grid) [data-action='pick-word']")
        if (row?.dataset.row) {
            // the row's own buttons (the … chip) keep their jobs
            if (t.closest("button, a, input") && t.closest("button, a, input") !== row) return
            e.preventDefault()
            return pickWord(row.dataset.row)
        }
        const btn = t.closest<HTMLElement>("[data-ld]")
        const act = btn?.dataset.ld
        const id = btn?.dataset.for || picked
        if (!act || !id) return
        if (act === "open") {
            const name = btn?.dataset.name
            return name && (window as any).openCollection(name)
        }
        if (act === "close") return closePage()
        if (act === "close-pane") return setPaneClosed(true)
        if (act === "edit") return (window as any).openEditModal?.(id)
        if (act === "show") {
            // the search ends (as Done) with this word picked: in List its row
            // marked and in view with its card open; in Cards its card in view,
            // marked for a moment
            picked = id
            revealRow = true
            return (window as any).endSearch?.(() => {
                if (listDetailShown()) return openCard()
                const card = document.querySelector<HTMLElement>(`#my-cards-grid .card-wrapper[data-id="${CSS.escape(id)}"]`)
                if (!card) return
                card.scrollIntoView({ block: "center", behavior: reduce() ? "auto" : "smooth" })
                card.classList.add("is-shown-here")
                setTimeout(() => card.classList.remove("is-shown-here"), 1600)
            })
        }
        if (act === "remove") {
            // while searching: out at once, like adding, with Undo (search-page.ts)
            if (app.searching && panes()) return removeFromBar(id)
            // the card stays open on the next one (removeCard: stepOffRemoved);
            // the removed one's row says so, with Undo over it
            return (window as any).removeCard?.(id)
        }
    })
    // (No closing on a click outside: a click between rows or on the page
    // closed it by surprise. ✕ and Esc close it; picking a row opens it.)
    // Esc closes the floating card (three panes), unless a dialog or editor has it
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !cardPaneOpen()) return
        if (document.querySelector(".overlay.open, dialog[open], [contenteditable]:focus, :popover-open")) return
        setPaneClosed(true)
    })
    // ↑ ↓ on a row move between words, as in a list
    document.addEventListener("keydown", (e) => {
        const row = (e.target as HTMLElement).closest?.<HTMLElement>(":is(#my-cards-grid, #all-cards-grid) [data-action='pick-word']")
        if (!row) return
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            return pickWord(row.dataset.row!)
        }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
        const rows = [...document.querySelectorAll<HTMLElement>(":is(#my-cards-grid, #all-cards-grid) .ld-list [data-row]")]
        const next = rows[rows.indexOf(row) + (e.key === "ArrowDown" ? 1 : -1)]
        if (!next) return
        e.preventDefault()
        next.focus()
        pickWord(next.dataset.row!)
    })
    // the pane is as tall as the page's room (the canvas scrolls under it)
    const canvas = document.getElementById("main-canvas")
    if (canvas) new ResizeObserver(() => canvas.style.setProperty("--canvas-h", `${canvas.clientHeight}px`)).observe(canvas)
}
