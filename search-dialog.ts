import { entries, getStatistics, loadDictionary, dictionaryReady } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import { esc } from "./ui.ts"
import { search } from "./search.ts"
import { animateCards } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { closeOverlay, openOverlay, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { renderMyCards } from "./render.ts"

// Search runs once typing pauses (SEARCH_DELAY_MS), then once more after
// a frame so the spinner can show. Both timers are cancelled when the dialog
// closes, and the term is read when the search runs, not when it was typed.
export const SEARCH_DELAY_MS = 250
export let searchInputTimer: ReturnType<typeof setTimeout> | undefined
export let searchRunTimer: ReturnType<typeof setTimeout> | undefined
export function scheduleSearch(term: string) {
    clearTimeout(searchInputTimer)
    searchInputTimer = setTimeout(() => {
        app.searchTerm = term
        renderDictionary()
    }, SEARCH_DELAY_MS)
}
export function cancelPendingSearch() {
    clearTimeout(searchInputTimer)
    clearTimeout(searchRunTimer)
}

export function renderDictionary() {
    const list = document.getElementById("dictionary-list")
    const scroller = document.getElementById("modal-body-scroll")
    const loading = document.getElementById("search-loading")
    if (!list) return

    if (!app.searchTerm.trim()) {
        if (loading) loading.classList.remove("show")
        list.innerHTML = `<div class="search-empty"><p class="search-empty-title">Type to search</p><p>Find words by English or pinyin, then tap ＋ to add them.</p></div>`
        updateSearchCount(0)
        return
    }

    const latinRegex = /[a-zA-Z]/
    if (loading) loading.classList.add("show")
    if (!dictionaryReady()) {
        loadDictionary().then(renderDictionary, () => {
            if (loading) loading.classList.remove("show")
            list.innerHTML = `<div class="search-empty"><p class="search-empty-title">Dictionary not available</p><p>It couldn't be loaded. Check your connection and try again.</p></div>`
        })
        return
    }
    clearTimeout(searchRunTimer)
    searchRunTimer = setTimeout(() => {
        const term = app.searchTerm
        const open = document.getElementById("add-card-modal")?.classList.contains("open")
        if (!term.trim() || !open) {
            if (loading) loading.classList.remove("show")
            return
        }
        const filtered = search(term, entries, 100).filter((e) => {
            if (latinRegex.test(e.simp)) return false
            const stats = getStatistics(e)
            if (!stats || stats.hskLevel > 6) return false
            if (app.currentFilterHsk === "all") return true
            return stats.hskLevel === app.currentFilterHsk
        })
        if (loading) loading.classList.remove("show")
        renderDictionaryItems(filtered)
        if (scroller) scroller.scrollTop = 0
        updateSearchCount(filtered.length)
    }, 16)
}

export const ICON_PLUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`
export const ICON_CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 12.5 10 17.5 19 7"></polyline></svg>`

export function isStaged(simp: string, pinyin: string) {
    return app.stagedCards.some((x) => x.simp === simp && x.pinyin === pinyin)
}
// Adding and removing both animate the row's button (CSS: .sr-anim-add,
// .sr-anim-remove); the row's tint fades in or out.
export function setRowStaged(row: HTMLElement, staged: boolean, animate = false) {
    row.classList.toggle("is-staged", staged)
    if (animate) {
        row.classList.remove("sr-anim-add", "sr-anim-remove")
        void row.offsetWidth // restart the animation on quick repeat taps
        row.classList.add(staged ? "sr-anim-add" : "sr-anim-remove")
        row.addEventListener("animationend", () => row.classList.remove("sr-anim-add", "sr-anim-remove"), { once: true })
    }
    const btn = row.querySelector<HTMLButtonElement>(".sr-add")
    if (btn) {
        btn.innerHTML = staged ? ICON_CHECK : ICON_PLUS
        btn.setAttribute("aria-pressed", String(staged))
        btn.setAttribute("aria-label", `${staged ? "Remove" : "Add"} ${row.dataset.simp} (${row.dataset.pinyin})`)
    }
}

export function renderDictionaryItems(filtered: any[]) {
    const list = document.getElementById("dictionary-list")
    if (!list) return
    if (filtered.length === 0) {
        const where = app.currentFilterHsk === "all" ? "" : ` in HSK ${app.currentFilterHsk}`
        list.innerHTML = `<div class="search-empty">No results for “${esc(app.searchTerm)}”${where}.</div>`
        return
    }
    list.innerHTML = filtered
        .map((e) => {
            const stats = getStatistics(e)
            const alreadyInCollection = getMyCards().some(
                (x) => x.simp === e.simp && x.pinyin === e.pinyin,
            )
            const staged = isStaged(e.simp, e.pinyin)
            const defs = e.definitions.slice(0, 5).join("; ") + (e.definitions.length > 5 ? "; …" : "")
            const label = `${staged ? "Remove" : "Add"} ${esc(e.simp)} (${esc(e.pinyin)})`
            return `
        <div class="sr-row${staged ? " is-staged" : ""}" data-simp="${esc(e.simp)}" data-pinyin="${esc(e.pinyin)}" data-action="toggle-result">
            <button type="button" class="sr-add" aria-pressed="${staged}" aria-label="${label}">${staged ? ICON_CHECK : ICON_PLUS}</button>
            <div class="sr-hanzi">${esc(e.simp)}</div>
            <div class="sr-text">
                <span class="sr-pinyin">${esc(e.pinyin)}</span>
                <span class="sr-english">${esc(defs)}</span>
                ${alreadyInCollection ? `<span class="sr-note">In this collection</span>` : ""}
            </div>
            <span class="hsk-tag">${stats?.hskLevel || "?"}</span>
        </div>`
        })
        .join("")
}

// Result count at the bottom of the list, on a fade; hidden at the end of the list.
export let searchResultCount = 0
export function updateSearchCount(n: number) {
    searchResultCount = n
    const btn = document.getElementById("search-count")
    if (btn) btn.innerHTML = `${n} result${n === 1 ? "" : "s"} <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>`
    updateSearchMore()
}
export function updateSearchMore() {
    const more = document.getElementById("search-more")
    const sc = document.getElementById("modal-body-scroll")
    if (!more || !sc) return
    const moreBelow = sc.scrollHeight - sc.scrollTop - sc.clientHeight > 24
    more.hidden = !(searchResultCount > 0 && moreBelow)
}
;(window as any).scrollSearchResults = () => {
    const sc = document.getElementById("modal-body-scroll")
    // Scroll most of a page, keeping the last row or two in view; no glide with "reduce motion".
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    sc?.scrollBy({ top: sc.clientHeight * 0.8, behavior: reduce ? "auto" : "smooth" })
}

// The search dialog's one button says what it will do: Done, Add 2, Remove 1, or Save (+2 −1).
// The search dialog works on a copy of the collection's cards; stagedFrom
// remembers which ids were there when it opened, so the changes are exact.
export function startStaging() {
    const cards = getMyCards()
    app.stagedCards = JSON.parse(JSON.stringify(cards))
    app.stagedFrom = new Set(cards.map((c: any) => c.id))
}
export function searchChanges() {
    const stagedIds = new Set(app.stagedCards.map((c) => c.id))
    const added = app.stagedCards.filter((c) => !app.stagedFrom.has(c.id)).length
    const removed = [...app.stagedFrom].filter((id) => !stagedIds.has(id)).length
    return { added, removed }
}
export function updateSearchDone() {
    const btn = document.getElementById("search-done")
    if (!btn) return
    const { added, removed } = searchChanges()
    btn.textContent =
        added && removed ? `Save (+${added} −${removed})` : added ? `Add ${added}` : removed ? `Remove ${removed}` : "Done"
}

;(window as any).toggleCard = (simp: string, el?: HTMLElement) => {
    let clickedEntry: any
    if (el) {
        const pinyin = el.dataset.pinyin
        clickedEntry = entries.find(
            (x: any) => x.simp === simp && x.pinyin === pinyin,
        )
    }
    if (!clickedEntry) clickedEntry = entries.find((x: any) => x.simp === simp)

    const idx = app.stagedCards.findIndex(
        (x) => x.simp === clickedEntry.simp && x.pinyin === clickedEntry.pinyin,
    )

    if (idx !== -1) {
        app.stagedCards.splice(idx, 1)
        if (el) setRowStaged(el, false, true)
    } else {
        const e = clickedEntry
        if (e) {
            const stats = getStatistics(e)
            const defsToShow = e.definitions.slice(0, 5)
            let english = defsToShow.join("; ")
            if (e.definitions.length > 5) english += " (...)"

            app.stagedCards.push({
                id: crypto.randomUUID(),
                simp: e.simp,
                pinyin: e.pinyin,
                english: english,
                hsk: stats?.hskLevel,
                addedAt: Date.now(),
            })

            if (el) setRowStaged(el, true, true)
        }
    }
    updateSearchDone()
}

;(window as any).openAddModal = () => {
    loadDictionary().catch(() => {})
    startStaging()
    updateSearchDone()
    openOverlay("add-card-modal")
    pushDialogEntry("add")
    setTimeout(() => {
        const si = document.getElementById("search-input-modal")
        if (si) si.focus()
    }, 50)
    renderDictionary()
}
;(window as any).commitAddModal = () => {
    const name = app.currentCollection
    if (!name || !Object.hasOwn(app.collections, name)) return window.closeAddModal()
    // Only the difference is applied, to the collection as it is now (another
    // window may have changed it while the dialog was open): words added and
    // words removed here. Everything else stays as stored.
    const live = app.collections[name]!.cards
    const liveIds = new Set(live.map((c) => c.id))
    const stagedIds = new Set(app.stagedCards.map((c) => c.id))
    const added = app.stagedCards.filter((c) => !liveIds.has(c.id) && !app.stagedFrom.has(c.id))
    const removed = new Set([...app.stagedFrom].filter((id) => !stagedIds.has(id)))
    window.closeAddModal()
    if (!added.length && !removed.size) return
    // Under the fading dialog, jump to the top where new cards appear,
    // then let them fade in while the others move along.
    document.getElementById("main-canvas")?.scrollTo(0, 0)
    animateCards(() => {
        if (!Object.hasOwn(app.collections, name)) return
        const col = app.collections[name]!
        col.cards = [...added, ...col.cards.filter((c) => !removed.has(c.id))]
        col.lastModified = Date.now()
        saveState()
        if (app.currentCollection === name) renderMyCards()
    })
}
;(window as any).closeAddModal = () => {
    cancelPendingSearch()
    closeOverlay("add-card-modal")
    popDialogEntry("add")
    app.searchTerm = ""
    const si = document.getElementById("search-input-modal") as HTMLInputElement
    if (si) si.value = ""
    const hsk = document.getElementById("hsk-filter-modal") as HTMLSelectElement
    if (hsk) hsk.value = "all"
    app.currentFilterHsk = "all"
}
