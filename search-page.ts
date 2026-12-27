// ── Adding cards: the collection page becomes the search ──────────────────
// Add turns the page into a search instead of opening a dialog: the main bar
// holds the search field, the HSK filter and Done, and the cards area shows
// the words found, as the collection's own cards or rows. A word in the
// collection is drawn as usual; one that isn't is drawn dashed, with Add on
// its edge. Add puts it in the collection at once (it turns solid); every
// word in the collection has Remove (red), which takes it out, and Add puts
// back the same card, edits and all; Done, Escape or leaving the page ends
// the search.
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
function cardFor(e: Entry): any {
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

/** The cards area while searching (render.ts draws it in place of the cards). */
export function searchPageHtml(): string {
    if (!app.searchTerm.trim()) return note("Find words to add", "Search by English, pinyin or characters, then press Add on a word to put it in this collection.")
    const w = wanted()
    if (results?.key !== w.key) ask()
    if (!results) {
        if (searchFailed) return note("The dictionary didn't load", "Check the connection, then search again.")
        return note(dictionaryReady() ? "Searching…" : "Getting the dictionary…", "One moment.")
    }
    const list = results.list
    shown.clear()
    if (!list.length) {
        const where = app.currentFilterHsk === "all" ? "" : ` in HSK ${app.currentFilterHsk}`
        return note(`No words found for “${esc(app.searchTerm.trim())}”${where}`, "Try English, pinyin without tones, or fewer letters.")
    }
    const rows = list.map(resultHtml).join("")
    return listShown() ? `<div class="list-table sr-list">${rows}</div>` : rows
}

// Only the one result changes after Add or Remove, so the others stay put
// (and the search field keeps its caret).
function redrawResult(key: string, cls: string) {
    const old = document.querySelector<HTMLElement>(`#my-cards-grid [data-sr-key="${CSS.escape(key)}"]`)
    const e = shown.get(key)
    if (!old || !e) return renderMyCards()
    const t = document.createElement("template")
    t.innerHTML = resultHtml(e).trim()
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
function addWord(key: string) {
    const name = app.currentCollection
    const e = shown.get(key)
    if (!name || !Object.hasOwn(app.collections, name) || !e || inCollection(e)) return
    const col = app.collections[name]!
    const back = removedHere.get(key)
    if (back) {
        removedHere.delete(key)
        restoreOwn(app.memory, back.card) // (the same card: just no longer kept apart)
        col.cards.splice(Math.min(back.at, col.cards.length), 0, back.card)
    } else {
        const card = cardFor(e)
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
    const mine = e && inCollection(e)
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
        // A phone shows one card a screen but about seven rows: results are
        // rows there, whatever the collection shows (its switch says so).
        app.searchView = document.documentElement.dataset.vp === "narrow" ? "list" : null
        renderMyCards()
    }, "swap")
    // An entry of its own, so Back ends the search and stays on the
    // collection (without one, Back left the collection too).
    pushDialogEntry("add")
    setTimeout(() => document.getElementById("search-page-input")?.focus(), 60)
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
