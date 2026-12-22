// ── Adding cards: the collection page becomes the search ──────────────────
// Add turns the page into a search instead of opening a dialog: the main bar
// holds the search field, the HSK filter and Done, and the cards area shows
// the words found, as the collection's own cards or rows. A word in the
// collection is drawn as usual; one that isn't is drawn dashed, with Add on
// its edge. Add puts it in the collection at once (it turns solid, with
// Undo); Done, Escape or leaving the page ends the search.
import { dictionaryEntryFor, entries, entriesFor, getStatistics, loadDictionary, dictionaryReady } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import { esc } from "./ui.ts"
import { search } from "./search.ts"
import { saveState } from "./persist.ts"
import { cardCountText, cardHtml, cardListHtml, renderMyCards, type SearchResult } from "./render.ts"
import { runTransition } from "./transitions.ts"
import { renderBars } from "./bars.ts"
import { inUse } from "./pending-delete.ts"
import { wordKey } from "./memory.ts"

export const SEARCH_DELAY_MS = 250
const MAX_RESULTS = 60
let inputTimer: ReturnType<typeof setTimeout> | undefined

/** Adds a word as a card the way the search always has: up to five
 *  meanings, "(...)" when there are more. */
function cardFor(e: any): any {
    const stats = getStatistics(e)
    let english = e.definitions.slice(0, 5).join("; ")
    if (e.definitions.length > 5) english += " (...)"
    return { id: crypto.randomUUID(), simp: e.simp, pinyin: e.pinyin, english, hsk: stats?.hskLevel, addedAt: Date.now() }
}

function found(): any[] {
    const term = app.searchTerm.trim()
    if (!term) return []
    return search(term, entries, 100)
        .filter((e: any) => {
            if (/[a-zA-Z]/.test(e.simp)) return false
            const stats = getStatistics(e)
            if (!stats || stats.hskLevel > 6) return false
            return app.currentFilterHsk === "all" || stats.hskLevel === app.currentFilterHsk
        })
        .slice(0, MAX_RESULTS)
        // search() returns copies (with a score); the dictionary's own entry
        // is what cards are matched against (dictionaryEntryFor).
        .map((r: any) => entriesFor(r.simp, r.pinyin).find((x) => x.definitions === r.definitions) ?? r)
}

// The results drawn last, by key. A key is the word plus its place among
// entries with the same characters and reading (药 yào is two entries).
const shown = new Map<string, any>()
function keyOf(e: any): string {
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
    return app.collectionListView ? cardListHtml(card, result) : cardHtml(card, "both", { result })
}

const note = (title: string, text: string) => `<div class="search-empty sr-note-block"><p class="search-empty-title">${title}</p><p>${text}</p></div>`

/** The cards area while searching (render.ts draws it in place of the cards). */
export function searchPageHtml(): string {
    if (!app.searchTerm.trim()) return note("Find words to add", "Search by English, pinyin or characters, then press Add on a word to put it in this collection.")
    if (!dictionaryReady()) {
        loadDictionary().then(
            () => app.searching && renderMyCards(),
            () => app.searching && renderMyCards(),
        )
        return note("Getting the dictionary…", "One moment.")
    }
    const list = found()
    shown.clear()
    if (!list.length) {
        const where = app.currentFilterHsk === "all" ? "" : ` in HSK ${app.currentFilterHsk}`
        return note(`No words found for “${esc(app.searchTerm.trim())}”${where}`, "Try English, pinyin without tones, or fewer letters.")
    }
    const rows = list.map(resultHtml).join("")
    return app.collectionListView ? `<div class="list-table sr-list">${rows}</div>` : rows
}

// Only the one result changes after Add or Undo, so the others stay put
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

function addWord(key: string) {
    const name = app.currentCollection
    const e = shown.get(key)
    if (!name || !Object.hasOwn(app.collections, name) || !e || inCollection(e)) return
    const card = cardFor(e)
    const col = app.collections[name]!
    col.cards = [card, ...col.cards]
    col.lastModified = Date.now()
    app.searchAdded.add(card.id)
    saveState()
    redrawResult(key, "sr-just-added")
}
function undoWord(key: string) {
    const name = app.currentCollection
    const e = shown.get(key)
    const mine = e && inCollection(e)
    if (!name || !mine || !app.searchAdded.has(mine.id)) return
    const col = app.collections[name]!
    col.cards = col.cards.filter((c: any) => c.id !== mine.id)
    col.lastModified = Date.now()
    app.searchAdded.delete(mine.id)
    saveState()
    redrawResult(key, "sr-just-undone")
}

/** How many words this search has put in the collection (for Done). */
export const addedCount = () => getMyCards().filter((c: any) => app.searchAdded.has(c.id)).length

;(window as any).startSearch = () => {
    if (!app.currentCollection || app.searching) return
    loadDictionary().catch(() => {})
    runTransition(() => {
        app.searching = true
        app.searchTerm = ""
        app.currentFilterHsk = "all"
        app.searchAdded = new Set()
        renderMyCards()
    }, "swap")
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
        if (app.currentView === "collection") renderMyCards()
    }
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
        else if (b.dataset.sr === "undo") undoWord(b.dataset.key || "")
    })
    // Escape ends the search (a dialog over it takes Escape first).
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !app.searching || e.defaultPrevented || document.querySelector(".overlay.open")) return
        e.preventDefault()
        endSearch()
    })
}
