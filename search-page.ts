// ── Adding cards: the collection in its edit mode, with a search ───────────
// Add slides a search in above the collection's first row (the field and the
// HSK filter, outside the grid so a redraw keeps the caret). The words found
// come first, as the collection's own cards or rows: one in the collection
// drawn as usual, one that isn't drawn dashed with Add on its edge. Then the
// collection's other cards, a step back, each with Remove, as in edit mode.
// Add and Remove happen at once; a card removed stays where it was, dashed,
// with Add, which puts back the very card, edits and all. Done keeps it all;
// Cancel undoes this session's adds and removes; Escape or leaving the page
// is Done.
import { dictionaryEntryFor, dictionaryReady, ensureEntriesFor, entriesFor, loadDictionary, searchDictionary, type Entry } from "./dictionary.ts"
import { app, getMyCards, listShown } from "./state.ts"
import { esc } from "./ui.ts"
import { saveState } from "./persist.ts"
import { cardCountText, cardHtml, cardListHtml, renderMyCards, type SearchResult } from "./render.ts"
import { runTransition } from "./transitions.ts"
import { renderBars } from "./bars.ts"
import { inUse } from "./pending-delete.ts"
import { keepOwn, restoreOwn, wordKey } from "./memory.ts"
import { newCardMeanings } from "./meanings.ts"
import { popDialogEntry, pushDialogEntry } from "./dialogs.ts"

export const SEARCH_DELAY_MS = 250
const MAX_RESULTS = 60
let inputTimer: ReturnType<typeof setTimeout> | undefined

/** A word as a card: its main meanings on its face, chosen (so editing it
 *  later never brings in one that wasn't showing), and the dictionary's
 *  minor ones behind its "…" chip (meanings.ts newCardMeanings). */
export function cardFor(e: Entry): any {
    const { ownMeanings, ...meanings } = newCardMeanings(e.definitions)
    return { id: crypto.randomUUID(), simp: e.simp, pinyin: e.pinyin, ...meanings, hsk: e.hsk, addedAt: Date.now() }
}

// The dictionary searches in its worker. The page shows the last results it
// has until the ones for what is typed now arrive, then draws again.
type Results = { key: string; list: Entry[] }
let results: Results | null = null
let asking = "" // the search being answered
let searchFailed = false
const wanted = () => ({ term: app.searchTerm.trim(), hsk: app.currentFilterHsk as number | "all", key: `${app.searchTerm.trim()}\u0000${app.currentFilterHsk}` })
function ask() {
    const w = wanted()
    if (asking === w.key) return
    asking = w.key
    searchDictionary(w.term, w.hsk, MAX_RESULTS).then(
        (list) => {
            if (asking !== w.key) return // typed on since
            asking = ""
            searchFailed = false
            results = { key: w.key, list }
            if (app.searching) renderMyCards()
        },
        (err) => {
            if (asking === w.key) asking = ""
            console.warn("Search failed:", err)
            searchFailed = true
            if (app.searching) renderMyCards()
        },
    )
}

// The results drawn last, by key. A key is the word plus its place among
// entries with the same characters and reading (药 yào is two entries).
const shown = new Map<string, any>()
function keyOf(e: Entry): string {
    const k = wordKey(e)
    const same = entriesFor(e.simp, e.pinyin)
    return same.length > 1 ? `${k}#${same.indexOf(e)}` : k
}
// The collection's card for this entry, if any.
const inCollection = (e: any) => getMyCards().find((c: any) => inUse(c) && wordKey(c) === wordKey(e) && dictionaryEntryFor(c) === e)

// One word as a result: the collection's own card if it is there, else a
// card made from the dictionary entry, drawn dashed.
function resultHtml(e: any): string {
    const key = keyOf(e)
    shown.set(key, e)
    const mine = inCollection(e)
    const result: SearchResult = { state: mine ? (app.searchAdded.has(mine.id) ? "added" : "in") : "ghost", key }
    const card = mine ?? { ...cardFor(e), id: `sr-${key}` }
    return listShown() ? cardListHtml(card, result) : cardHtml(card, "both", { result })
}

const note = (title: string, text: string) => `<div class="search-empty sr-note-block"><p class="search-empty-title">${title}</p><p>${text}</p></div>`

// The words found (or what stands in for them), and which of the
// collection's cards they showed.
function foundHtml(): { html: string; ids: Set<string> } {
    const ids = new Set<string>()
    shown.clear()
    if (!app.searchTerm.trim()) return { html: "", ids }
    const w = wanted()
    if (results?.key !== w.key) ask()
    if (!results) {
        if (searchFailed) return { html: note("The dictionary didn't load", "Check the connection, then search again."), ids }
        return { html: note(dictionaryReady() ? "Searching…" : "Getting the dictionary…", "One moment."), ids }
    }
    if (!results.list.length) {
        const where = app.currentFilterHsk === "all" ? "" : ` in HSK ${app.currentFilterHsk}`
        return { html: note(`No words found for “${esc(app.searchTerm.trim())}”${where}`, "Try English, pinyin without tones, or fewer letters."), ids }
    }
    for (const e of results.list) {
        const mine = inCollection(e)
        if (mine) ids.add(mine.id)
    }
    return { html: results.list.map(resultHtml).join(""), ids }
}
// The collection's own cards, after the words found (those not among them),
// each with Remove; one removed this session stays where it was, dashed,
// with Add to put it back.
function ownCardHtml(card: any, state: "in" | "ghost"): string {
    const result: SearchResult = { state, key: `id:${card.id}`, own: true }
    return listShown() ? cardListHtml(card, result) : cardHtml(card, "both", { result })
}
function ownHtml(found: Set<string>): string {
    const live = getMyCards().filter((c: any) => inUse(c) && !found.has(c.id))
    const here = new Set(getMyCards().map((c: any) => wordKey(c)))
    const gone = [...removedHere.entries()].filter(([k, r]) => k.startsWith("id:") && !here.has(wordKey(r.card)))
    // in the collection's order, the removed ones where they were
    const all: { card: any; state: "in" | "ghost"; at: number }[] = [
        ...live.map((c: any) => ({ card: c, state: "in" as const, at: getMyCards().indexOf(c) })),
        ...gone.map(([, r]) => ({ card: r.card, state: "ghost" as const, at: r.at - 0.5 })),
    ].sort((a, b) => a.at - b.at)
    return all.map((x) => ownCardHtml(x.card, x.state)).join("")
}

/** The cards area while adding (render.ts draws it in place of the cards). */
export function searchPageHtml(): string {
    const found = foundHtml()
    const own = ownHtml(found.ids)
    const head = (t: string) => (found.html && own ? `<p class="sr-divider">${t}</p>` : "")
    if (listShown()) return `${found.html ? `<div class="list-table sr-list">${found.html}</div>` : ""}${head("In this collection")}${own ? `<div class="list-table sr-list sr-own-list">${own}</div>` : ""}`
    return `${found.html}${head("In this collection")}${own}`
}

// Only the one result changes after Add or Remove, so the others stay put
// (and the search field keeps its caret).
function redrawResult(key: string, cls: string) {
    const old = document.querySelector<HTMLElement>(`#my-cards-grid [data-sr-key="${CSS.escape(key)}"]`)
    const e = shown.get(key)
    let html = ""
    if (key.startsWith("id:")) {
        const id = key.slice(3)
        const live = getMyCards().find((c: any) => c.id === id)
        const card = live ?? removedHere.get(key)?.card
        if (card) html = ownCardHtml(card, live ? "in" : "ghost")
    } else if (e) html = resultHtml(e)
    if (!old || !html) return renderMyCards()
    const t = document.createElement("template")
    t.innerHTML = html.trim()
    const next = t.content.firstElementChild as HTMLElement | null
    if (!next) return
    next.classList.add(cls)
    old.replaceWith(next)
    next.querySelector<HTMLElement>("[data-sr]")?.focus({ preventScroll: true })
    renderBars() // Done's count
    const count = document.getElementById("card-count")
    if (count) count.textContent = cardCountText()
}

// Cards Remove took out during this search (key → the card and its place),
// so Add puts back the very card, its edits and notes with it, where it was.
const removedHere = new Map<string, { card: any; at: number }>()
// The collection's cards as the search began, in their order: what Cancel
// goes back to.
let startCards: any[] = []
function addWord(key: string) {
    const name = app.currentCollection
    const e = shown.get(key)
    const back = removedHere.get(key)
    if (!name || !Object.hasOwn(app.collections, name)) return
    // a word found (not in the collection), or one of its own cards removed
    if (back ? getMyCards().some((c: any) => wordKey(c) === wordKey(back.card)) : !e || inCollection(e)) return
    const col = app.collections[name]!
    if (back) {
        removedHere.delete(key)
        restoreOwn(app.memory, back.card) // (the same card: just no longer kept apart)
        col.cards.splice(Math.min(back.at, col.cards.length), 0, back.card)
    } else {
        const card = cardFor(e!)
        restoreOwn(app.memory, card) // what the word kept when it last left a collection
        col.cards = [card, ...col.cards]
        app.searchAdded.add(card.id)
    }
    col.lastModified = Date.now()
    saveState()
    redrawResult(key, "sr-just-added")
}
function removeWord(key: string) {
    const name = app.currentCollection
    const e = shown.get(key)
    // a word found that is in the collection, or one of its own cards
    const mine = key.startsWith("id:") ? getMyCards().find((c: any) => c.id === key.slice(3)) : e && inCollection(e)
    if (!name || !mine || !Object.hasOwn(app.collections, name)) return
    const col = app.collections[name]!
    const at = col.cards.findIndex((c: any) => c.id === mine.id)
    if (at === -1) return
    col.cards.splice(at, 1)
    col.lastModified = Date.now()
    // one added during this search just goes; one that was there is kept
    // for Add (its study history is kept by word anyway: memory.ts)
    if (!app.searchAdded.delete(mine.id)) {
        removedHere.set(key, { card: mine, at })
        keepOwn(app.memory, mine)
    }
    saveState()
    redrawResult(key, "sr-just-removed")
}

/** How many words this search has put in the collection (for Done). */
export const addedCount = () => getMyCards().filter((c: any) => app.searchAdded.has(c.id)).length

;(window as any).startSearch = () => {
    if (!app.currentCollection || app.searching) return
    loadDictionary().catch(() => {})
    // to tell the collection's own words among the results (inCollection)
    ensureEntriesFor(getMyCards()).catch((err) => console.warn("Dictionary lookup failed:", err))
    results = null
    searchFailed = false
    runTransition(() => {
        app.searching = true
        app.searchTerm = ""
        app.currentFilterHsk = "all"
        app.searchAdded = new Set()
        removedHere.clear()
        startCards = [...getMyCards()]
        // A phone shows one card a screen but about seven rows: results are
        // rows there, whatever the collection shows (its switch says so).
        app.searchView = document.documentElement.dataset.vp === "narrow" ? "list" : null
        showAddSearch(true)
        renderMyCards()
    }, "cards") // the collection's own cards keep their names (render.ts): they glide down under the field, nothing blinks
    // An entry of its own, so Back ends the search and stays on the
    // collection (without one, Back left the collection too).
    pushDialogEntry("add")
    setTimeout(() => document.getElementById("search-page-input")?.focus({ preventScroll: true }), 60)
}
/** The search above the first row: slides in (and out), empty each time. */
function showAddSearch(on: boolean) {
    const view = document.getElementById("collection-view")
    const box = document.getElementById("add-search")
    const input = document.getElementById("search-page-input") as HTMLInputElement | null
    const hsk = document.getElementById("search-page-hsk") as HTMLSelectElement | null
    if (on) {
        if (input) input.value = ""
        if (hsk) hsk.value = "all"
    }
    box?.toggleAttribute("inert", !on)
    view?.classList.toggle("is-adding", on)
    if (!on && box?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
}
/** Cancel: this session's adds and removes undone, then the search ends. */
;(window as any).cancelSearch = () => {
    const name = app.currentCollection
    if (!app.searching || !name || !Object.hasOwn(app.collections, name)) return endSearch()
    const col = app.collections[name]!
    const added = new Set(app.searchAdded)
    if (added.size || removedHere.size) {
        // back to the cards as the search began, in their order; any that
        // came in meanwhile from elsewhere (another window) stay, after them
        const now = new Map(col.cards.map((c: any) => [c.id, c]))
        for (const c of col.cards) if (added.has(c.id)) keepOwn(app.memory, c) // what it had stays with the word
        for (const c of startCards) if (!now.has(c.id)) restoreOwn(app.memory, c)
        const before = new Set(startCards.map((c) => c.id))
        col.cards = [...startCards.map((c) => now.get(c.id) ?? c), ...col.cards.filter((c: any) => !before.has(c.id) && !added.has(c.id))]
        col.lastModified = Date.now()
        saveState()
    }
    removedHere.clear()
    startCards = []
    app.searchAdded = new Set()
    endSearch()
}
// The old name, from places that still say "open the add dialog".
;(window as any).openAddModal = () => (window as any).startSearch()

/** Ends the search (Done, Escape, leaving the page). `animate`: false when
 *  the page is being replaced anyway. */
export function endSearch(animate = true) {
    if (!app.searching) return
    clearTimeout(inputTimer)
    const end = () => {
        app.searching = false
        app.searchTerm = ""
        app.currentFilterHsk = "all"
        app.searchAdded = new Set()
        removedHere.clear()
        app.searchView = null // the collection's own view again
        results = null
        asking = ""
        showAddSearch(false)
        if (app.currentView === "collection") renderMyCards()
    }
    popDialogEntry("add") // its history entry, if it is still the current one
    if (animate) runTransition(end, "cards")
    else end()
}
;(window as any).endSearch = () => endSearch()

export function setupSearchPage() {
    document.addEventListener("input", (e) => {
        const t = e.target as HTMLElement
        if (t.id === "search-page-input") {
            clearTimeout(inputTimer)
            const value = (t as HTMLInputElement).value
            inputTimer = setTimeout(() => {
                app.searchTerm = value
                renderMyCards()
            }, SEARCH_DELAY_MS)
        }
    })
    document.addEventListener("change", (e) => {
        const t = e.target as HTMLSelectElement
        if (t.id !== "search-page-hsk") return
        app.currentFilterHsk = t.value === "all" ? "all" : parseInt(t.value, 10)
        renderMyCards()
    })
    document.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sr]")
        if (!b || !app.searching) return
        if (b.dataset.sr === "add") addWord(b.dataset.key || "")
        else if (b.dataset.sr === "remove") removeWord(b.dataset.key || "")
    })
    // Escape ends the search (a dialog over it takes Escape first).
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !app.searching || app.studying || e.defaultPrevented || document.querySelector(".overlay.open")) return
        e.preventDefault()
        endSearch()
    })
}
