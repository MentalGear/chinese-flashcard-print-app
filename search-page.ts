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
import { openCard, stepOffRemoved } from "./list-detail.ts"
import { dictionaryEntryFor, dictionaryReady, ensureEntriesFor, entriesFor, loadDictionary, searchDictionary, type Entry } from "./dictionary.ts"
import { app, getMyCards, listShown, readOnly } from "./state.ts"
import { checkBox, esc, quoted } from "./ui.ts"
import { saveState } from "./persist.ts"
import { cardCountText, cardHtml, cardListHtml, renderMyCards, type SearchResult, wordCells } from "./render.ts"
import { runTransition } from "./transitions.ts"
import { renderBars } from "./bars.ts"
import { inUse } from "./pending-delete.ts"
import { keepOwn, restoreOwn, wordKey } from "./memory.ts"
import { newCardMeanings, shownList } from "./meanings.ts"
import { popDialogEntry, pushHistory, replaceHistory } from "./dialogs.ts"

// ── The search's address ────────────────────────────────────────────────────
// Search is a mode of the collection's page (README: "Search has an address"), with
// an address of its own, "#collection=<name>&add=<words>", kept by its
// history entry: the words typed are written there as they change (setTerm,
// the one place the search's words are set), so a reload, a link, Back and
// Forward all land in the same search with the same results.
const collectionUrl = () => `#collection=${encodeURIComponent(app.currentCollection ?? "")}`
export const searchUrl = (term: string) => `${collectionUrl()}&add=${encodeURIComponent(term)}`
/** The words of a "…&add=…" address ("" for an empty search), or null. */
export function addFromHash(hash: string): string | null {
    const m = /[#&]add=([^&]*)/.exec(hash)
    if (!m) return null
    try {
        return decodeURIComponent(m[1]!)
    } catch {
        return null
    }
}
/** The search's own history entry, with its address. */
function pushSearchEntry(term = "") {
    pushHistory({ view: "collection", name: app.currentCollection, modal: "add", term }, searchUrl(term))
}
/** The words searched for: the state, and the address with it. */
function setTerm(term: string) {
    app.searchTerm = term
    if (history.state?.modal === "add") replaceHistory({ ...history.state, term }, searchUrl(term.trim() ? term : ""))
}
/** Opens the search on `term` in whichever form fits the window (the bar's,
 *  or the slide-in field): a reload or a link to its address (push), or
 *  Forward onto its entry (no push: the entry is there). */
export function openSearchAt(term: string, push = true) {
    if (!app.currentCollection || readOnly() || app.searching) return
    if (barSearch()) {
        startBarSearch(push)
        const f = document.getElementById("bar-search-input") as HTMLInputElement | null
        if (f) f.value = term
        setTerm(term)
        renderMyCards()
        return
    }
    ;(window as any).startSearch(push)
    setTimeout(() => {
        const input = document.getElementById("search-page-input") as HTMLInputElement | null
        if (input) input.value = term
        setTerm(term)
        renderMyCards()
    }, 400)
}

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

;(window as any).startSearch = (push = true) => {
    if (!app.currentCollection || app.searching || readOnly()) return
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
    if (push) pushSearchEntry()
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
export function endSearch(animate = true, after?: () => void) {
    if (!app.searching) return
    clearTimeout(inputTimer)
    const end = () => {
        app.searching = false
        app.searchTerm = ""
        app.currentFilterHsk = "all"
        app.searchAdded = new Set()
        removedHere.clear()
        addedHere = new Set()
        addedFor = ""
        app.searchView = null // the collection's own view again
        results = null
        asking = ""
        showAddSearch(false)
        clearBarField()
        if (app.currentView === "collection") renderMyCards()
        after?.()
    }
    popDialogEntry("add") // its history entry, if it is still the current one
    if (animate) runTransition(end, "cards")
    else end()
}
;(window as any).endSearch = (after?: () => void) => endSearch(true, after)

export function setupSearchPage() {
    document.addEventListener("input", (e) => {
        const t = e.target as HTMLElement
        if (t.id === "search-page-input") {
            clearTimeout(inputTimer)
            const value = (t as HTMLInputElement).value
            inputTimer = setTimeout(() => {
                setTerm(value)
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
        else if (b.dataset.sr === "done") {
            clearBarField()
            endSearch()
        }
    })
    // Escape ends the search (a dialog over it takes Escape first).
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !app.searching || app.studying || e.defaultPrevented || document.querySelector(".overlay.open")) return
        e.preventDefault()
        endSearch()
    })
}

// ── Three panes: the search in the top bar ────────────────────────────────
// The field is always in the bar (index.html #bar-search). Typing searches;
// the list area shows two groups: the collection's own words that match ("In
// this list", each marked On list), then the dictionary's other words ("Add
// from the dictionary", with + Add and the HSK levels to look in). A row
// shows its word on the card floating over the list (list-detail.ts); a
// dictionary word's card has "Add to <collection>". Adding is at once, with
// Undo in a note at the bottom. Emptying the field, Escape or Back ends it.
import { hskLabel, officialHsk } from "./hsk.ts"
import { cardFace } from "./meanings.ts"
import { readable } from "./pinyin.ts"
import { showUndo } from "./toast.ts"

/** The search is in the bar with the three panes; narrower screens keep Add
 *  (its field slides in above the first row). */
export const barSearch = () => document.documentElement.hasAttribute("data-panes")
const LEVELS = [1, 2, 3, 4, 5, 6]
const LEVELS_PREF = "cc-search-levels"
function levels(): Set<number> {
    try {
        const v = JSON.parse(localStorage.getItem(LEVELS_PREF) || "null")
        if (Array.isArray(v) && v.every((n) => LEVELS.includes(n))) return new Set(v)
    } catch (err) { console.warn("Search levels unreadable:", err) }
    return new Set(LEVELS)
}
/** A dictionary word passes the levels chosen: all six chosen, every word
 *  (those on no list too); else only words on a chosen list. */
function levelOk(e: any): boolean {
    const on = levels()
    if (on.size === LEVELS.length) return true
    const n = officialHsk(e.simp)
    return !!n && on.has(n)
}
let previewKey: string | null = null
let previewPicked = false // chosen by the person, not the first result
// Words added from the dictionary's results while these results show: they
// stay where they are, marked as added, their + Add now Remove, until the
// words typed or the levels change (or the search ends). Nothing moves
// under the pointer, and the row that was pressed is still there.
let addedHere = new Set<string>()
let addedFor = ""

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f\u200b\s']/g, "").toLowerCase()
function ownMatches(term: string): any[] {
    const q = norm(term)
    // nothing typed yet: the whole list, so searching never starts on a blank page
    if (!q) return getMyCards().filter(inUse)
    return getMyCards().filter((c: any) => inUse(c) && (c.simp.includes(term.trim()) || norm(readable(c.customPinyin || c.pinyin || "")).includes(q) || cardFace(c).face.some((m) => m.toLowerCase().includes(term.trim().toLowerCase()))))
}
// Each row is named after its word (characters and pinyin) and its group:
// while typing, a word still found keeps its name and stays put; a word
// added leaves the dictionary's group (its old name, alone: it scales out)
// and arrives in "In this list" (a new name, alone: it fades in there), and
// removing it does the same the other way (index.html, view-transition-class
// sr-row). A name used twice in one drawing is dropped (a transition needs
// them unique).
const rowNames = new Set<string>()
function rowName(card: any, own: boolean): string {
    let h = 5381
    for (const ch of `${card.simp}|${readable(card.customPinyin || card.pinyin || "")}`) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0
    const n = `${own ? "sro" : "srd"}-${h.toString(36)}`
    if (rowNames.has(n)) return ""
    rowNames.add(n)
    return ` style="--vt-name: ${n}"`
}
function srRow(card: any, key: string, own: boolean, entry?: Entry, added = false): string {
    const on = previewKey === key
    const meanings = entry ? shownList(entry.definitions).slice(0, 4).join("; ") : cardFace(card).face.join("; ") || (card.customEnglish ?? "")
    const status = own
        ? `<span class="sr-onlist"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>On list</span>`
        : `<button type="button" class="sr-add${added ? " is-added" : ""}" data-sr="${added ? "unadd" : "add"}" data-key="${esc(key)}" aria-label="${added ? "Remove" : "Add"} ${esc(card.simp)} ${added ? "from" : "to"} ${esc(app.currentCollection ?? "")}"><span class="btn-swap" aria-hidden="true"><span class="btn-label">+ Add</span><span class="btn-label">Remove</span></span></button>`
    // the row's action at its end, where the eye finishes reading it
    return `<div class="list-row ld-row sr-row${added ? " sr-added" : ""}" role="button" tabindex="0" data-sr-pick="${esc(key)}" aria-current="${on}" aria-label="${esc(card.simp)}"${rowName(card, own)}>
        ${wordCells(card, meanings)}
        <div class="sr-status">${status}</div>
    </div>`
}
const levelBoxes = () => {
    const on = levels()
    return `<span class="sr-levels" role="group" aria-label="Look in HSK levels">${LEVELS.map((n) => `<label class="sr-level"><input type="checkbox" data-sr-level="${n}"${on.has(n) ? " checked" : ""}>${checkBox()}HSK ${n}</label>`).join("")}</span>`
}
/** The list area while searching in the bar, and the card to float over it. */
export function searchPanesHtml(): { list: string; card: string } {
    shown.clear()
    rowNames.clear()
    const term = app.searchTerm.trim()
    // (a word added from these results is shown where it was found, below)
    const addedWords = new Set(addedFor === results?.key ? [...addedHere].map((k) => k.split("#")[0]) : [])
    const own = ownMatches(term).filter((c: any) => !addedWords.has(wordKey(c)))
    const ownKeys = new Set(own.map((c: any) => `id:${c.id}`))
    // nothing typed: say what the field is for, where results will come
    let dict = term ? "" : note("Type a word to add", "Characters, pinyin (tones optional) or English.")
    const w = wanted()
    if (term) {
        if (results?.key !== w.key) ask()
        if (!results) dict = note(searchFailed ? "The dictionary didn't load" : dictionaryReady() ? "Searching…" : "Getting the dictionary…", searchFailed ? "Check the connection, then search again." : "One moment.")
        else {
            if (addedFor !== results.key) (addedHere = new Set()), (addedFor = results.key)
            const others = results.list.filter((e) => (!inCollection(e) || addedHere.has(keyOf(e))) && levelOk(e))
            for (const e of others) shown.set(keyOf(e), e)
            dict = others.length
                ? others.map((e) => srRow({ ...cardFor(e), id: `sr-${keyOf(e)}` }, keyOf(e), false, e, addedHere.has(keyOf(e)) && !!inCollection(e))).join("")
                : note(`No other words found for “${esc(term)}”`, levels().size < LEVELS.length ? "Try more HSK levels, or English, or pinyin without tones." : "Try English, pinyin without tones, or fewer letters.")
        }
    }
    for (const c of own) shown.set(`id:${c.id}`, c)
    // the card shown: the one picked, else the first result
    const keys = [...ownKeys, ...[...shown.keys()].filter((k) => !ownKeys.has(k))]
    // until one is picked: the first dictionary word (what there is to add), else the first of the list's own
    if (!previewKey || !shown.has(previewKey) || !previewPicked) previewKey = keys.find((k) => !k.startsWith("id:")) ?? keys[0] ?? null
    const head = (t: string, extra = "") => `<div class="sr-group-head"><h2>${t}</h2>${extra}</div>`
    // The mode says itself: what this page is now, and the one way out
    // (Done, or Esc), at the top of what it shows.
    // drawn again with every change of the words typed: it comes in (its
    // starting style) only the first time, not on each redraw, which made it
    // flash as you typed
    const entering = !document.querySelector(".sr-mode")
    const mode = `<div class="sr-mode${entering ? " is-entering" : ""}" role="status"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5"/></svg><span>Finding words for <b>${esc(quoted(app.currentCollection ?? ""))}</b></span><button type="button" class="btn btn-primary sr-done" data-sr="done" title="Back to the list (Esc)">Done</button></div>`
    const list = `${mode}<div class="sr-groups">
        ${own.length ? head("In this list") + `<div class="ld-rows">${own.map((c: any) => srRow(c, `id:${c.id}`, true)).join("")}</div>` : ""}
        ${head("Dictionary Level", levelBoxes())}<div class="ld-rows">${dict}</div>
    </div>`
    return { list, card: previewCardHtml() }
}
function previewCardHtml(): string {
    if (!previewKey) return ""
    const e = shown.get(previewKey)
    if (!e) return ""
    // a word added from these results: the collection's own card now
    const mine = previewKey.startsWith("id:") ? e : inCollection(e)
    const own = !!mine
    const card = own ? mine : { ...cardFor(e), id: `sr-${previewKey}` }
    // (its actions go on its bottom edge: list-detail.ts addFooters)
    return cardHtml(card, "both", { preview: !own })
}
/** A dictionary word added from the bar's search: at once, with Undo. */
function addFromBar(key: string) {
    const e = shown.get(key)
    const name = app.currentCollection
    if (!e || key.startsWith("id:") || !name || !Object.hasOwn(app.collections, name) || inCollection(e)) return
    const col = app.collections[name]!
    const card = cardFor(e)
    restoreOwn(app.memory, card)
    addedHere.add(key) // it stays where it is in these results
    col.cards = [card, ...col.cards]
    col.lastModified = Date.now()
    saveState()
    previewKey = key // its row, where it stays; the card shows the collection's new card (previewCardHtml)
    previewPicked = true
    runTransition(() => {
        renderMyCards()
        // its row, in "In this list": brought into view below the sticky
        // mode strip (index.html, scroll-margin), and marked for a moment
        const row = document.querySelector<HTMLElement>(`.sr-groups [data-sr-pick="${CSS.escape(key)}"]`)
        if (!row) return
        row.scrollIntoView({ block: "nearest" })
        row.classList.add("sr-row-added")
        setTimeout(() => row.classList.remove("sr-row-added"), 1400)
    }, "cards")
    showUndo(`Added ${card.simp} to ${quoted(name)}`, () => {
        const c = app.collections[name]
        if (!c) return
        const at = c.cards.findIndex((x: any) => x.id === card.id)
        if (at === -1) return
        c.cards.splice(at, 1)
        keepOwn(app.memory, card)
        c.lastModified = Date.now()
        saveState()
        runTransition(() => renderMyCards(), "cards")
    })
}
/** A word taken out while searching: at once, the mirror of adding (it
 *  scales out of "In this list" and fades back into the dictionary's rows),
 *  with Undo. */
export function removeFromBar(id: string) {
    const name = app.currentCollection
    const c = name ? app.collections[name] : null
    const at = c ? c.cards.findIndex((x: any) => x.id === id) : -1
    if (!c || at === -1) return
    stepOffRemoved(id) // the card shown moves to the next one (list-detail.ts)
    const [card] = c.cards.splice(at, 1)
    keepOwn(app.memory, card)
    c.lastModified = Date.now()
    saveState()
    if (previewKey === `id:${id}`) previewKey = null
    runTransition(() => renderMyCards(), "cards")
    showUndo(`Removed ${card.simp} from ${quoted(name!)}`, () => {
        const back = app.collections[name!]
        if (!back || back.cards.some((x: any) => x.id === id)) return
        restoreOwn(app.memory, card)
        back.cards.splice(Math.min(at, back.cards.length), 0, card)
        back.lastModified = Date.now()
        saveState()
        runTransition(() => renderMyCards(), "cards")
    })
}
/** Starts the bar's search quietly: the field keeps its focus and caret. */
function startBarSearch(push = true) {
    if (!app.currentCollection || app.searching) return
    loadDictionary().catch(() => {})
    ensureEntriesFor(getMyCards()).catch((err) => console.warn("Dictionary lookup failed:", err))
    results = null
    searchFailed = false
    previewKey = null
    app.searching = true
    app.searchTerm = ""
    app.currentFilterHsk = "all"
    app.searchAdded = new Set()
    removedHere.clear()
    startCards = [...getMyCards()]
    app.searchView = null
    if (push) pushSearchEntry()
}
/** Empties the bar's field (the search ended some other way). */
/** The window crossed the three-panes width while searching: the search
 *  moves to the other form (the bar's, or the slide-in field's) with what
 *  was typed, rather than one form's state showing in the other's layout. */
export function searchFormChanged() {
    if (!app.searching || app.currentView !== "collection") return
    const term = app.searchTerm
    endSearch(false)
    openSearchAt(term)
}
export function clearBarField() {
    const f = document.getElementById("bar-search-input") as HTMLInputElement | null
    if (f && f.value) f.value = ""
    previewKey = null
}
;(window as any).searchFormChanged = searchFormChanged
export function setupBarSearch() {
    const field = () => document.getElementById("bar-search-input") as HTMLInputElement | null
    document.addEventListener("input", (e) => {
        if ((e.target as HTMLElement).id !== "bar-search-input") return
        const value = (e.target as HTMLInputElement).value
        clearTimeout(inputTimer)
        if (!value.trim()) {
            if (app.searching) endSearch()
            return
        }
        if (!app.searching) startBarSearch()
        inputTimer = setTimeout(() => {
            setTerm(value)
            previewKey = null
            previewPicked = false
            if (barSearch()) runTransition(() => renderMyCards(), "cards")
            else renderMyCards()
        }, SEARCH_DELAY_MS)
    })
    document.addEventListener("change", (e) => {
        const t = e.target as HTMLInputElement
        const n = Number(t.dataset?.srLevel)
        if (!n) return
        const on = levels()
        if (t.checked) on.add(n)
        else if (on.size > 1) on.delete(n)
        else t.checked = true // one level stays on
        try { localStorage.setItem(LEVELS_PREF, JSON.stringify([...on].sort())) } catch (err) { console.warn("Search levels not saved:", err) }
        runTransition(() => renderMyCards(), "cards")
    })
    // a result row shows its word on the card; + Add adds it
    document.addEventListener("click", (e) => {
        if (!app.searching || !barSearch()) return
        const t = e.target as HTMLElement
        const add = t.closest<HTMLElement>("[data-sr='add']")
        if (add) {
            e.stopImmediatePropagation()
            return addFromBar(add.dataset.key || "")
        }
        // a word just added from these results, taken out again, where it is
        const unadd = t.closest<HTMLElement>("[data-sr='unadd']")
        if (unadd) {
            e.stopImmediatePropagation()
            const k = unadd.dataset.key || ""
            const mine = getMyCards().find((c: any) => wordKey(c) === k.split("#")[0])
            if (mine) removeFromBar(mine.id)
            return
        }
        const row = t.closest<HTMLElement>("[data-sr-pick]")
        if (row?.dataset.srPick) {
            // a chosen result is shown in the card, which opens if closed
            if (row.dataset.srPick !== previewKey) {
                previewKey = row.dataset.srPick
                previewPicked = true
                renderMyCards()
            }
            openCard()
        }
    }, true)
    // "/" goes to the field, from anywhere but another field
    document.addEventListener("keydown", (e) => {
        if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || !barSearch() || app.currentView !== "collection") return
        const a = document.activeElement as HTMLElement | null
        if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return
        if (document.querySelector(".overlay.open")) return
        e.preventDefault()
        field()?.focus()
    })
    // Escape in the field empties it and ends the search
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || (e.target as HTMLElement).id !== "bar-search-input") return
        e.preventDefault()
        clearBarField()
        if (app.searching) endSearch()
        field()?.blur()
    })
}

// ── The tone marks under the bar's field ─────────────────────────────────
// A mark chosen waits for the next vowel typed, then goes on it and is
// switched off. The two dots and a tone can wait together: u becomes ǚ.
const MARKS: Record<string, string[]> = {
    a: ["ā", "á", "ǎ", "à"], e: ["ē", "é", "ě", "è"], i: ["ī", "í", "ǐ", "ì"], o: ["ō", "ó", "ǒ", "ò"], u: ["ū", "ú", "ǔ", "ù"], ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
}
let tone = 0 // 1–4, 0 for none
let dots = false
/** The vowel as it comes out with the marks waiting ("u" with ¨ and ˇ: "ǚ"). */
export function marked(ch: string, t: number, d: boolean): string {
    const lower = ch.toLowerCase()
    let base = d && (lower === "u" || lower === "v") ? "ü" : lower === "v" ? "ü" : lower
    if (!MARKS[base]) return ch
    const out = t ? MARKS[base]![t - 1]! : base
    return ch !== lower ? out.toUpperCase() : out
}
function drawStrip() {
    document.querySelectorAll<HTMLElement>("#tone-strip [data-tone]").forEach((b) => {
        const on = b.dataset.tone === "u" ? dots : Number(b.dataset.tone) === tone
        b.setAttribute("aria-pressed", String(on))
    })
    // the line at the strip's foot, while a mark waits: which mark(s)
    const hint = document.getElementById("tone-hint"), text = document.getElementById("tone-hint-text")
    const MARK = ["", "¯", "´", "ˇ", "`"]
    const names = [dots ? "¨" : "", MARK[tone] ?? ""].filter(Boolean)
    hint?.classList.toggle("is-on", names.length > 0)
    // (the text stays while the line closes, so it doesn't vanish mid-way)
    if (text && names.length) text.innerHTML = `A letter you type now will have <b>${names.join(" ")}</b>`
}
export function setupToneStrip() {
    // pressing a mark keeps the field's focus (and caret)
    document.addEventListener("mousedown", (e) => {
        if ((e.target as HTMLElement).closest("#tone-strip")) e.preventDefault()
    })
    document.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("#tone-strip [data-tone]")
        if (!b) return
        e.preventDefault()
        if (b.dataset.tone === "u") dots = !dots
        else tone = tone === Number(b.dataset.tone) ? 0 : Number(b.dataset.tone)
        drawStrip()
        ;(document.getElementById("bar-search-input") as HTMLInputElement | null)?.focus()
    })
    document.addEventListener("beforeinput", (e: any) => {
        const f = e.target as HTMLInputElement
        if (f.id !== "bar-search-input" || e.inputType !== "insertText" || !e.data || e.data.length !== 1) return
        if (!tone && !dots) return
        const out = marked(e.data, tone, dots)
        if (out === e.data) return // not a vowel: the marks wait on
        e.preventDefault()
        const at = f.selectionStart ?? f.value.length, end = f.selectionEnd ?? at
        f.setRangeText(out, at, end, "end")
        tone = 0
        dots = false
        drawStrip()
        f.dispatchEvent(new Event("input", { bubbles: true }))
    })
    document.addEventListener("focusout", (e) => {
        if ((e.target as HTMLElement).id === "bar-search-input") { tone = 0; dots = false; drawStrip() }
    })
}
