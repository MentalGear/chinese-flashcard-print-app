import { entries, getStatistics, loadDictionary, dictionaryReady } from "./dictionary.ts"
import * as storage from "./storage.ts"
import type { Collection } from "./storage.ts"

/**
 * Enhanced Search implementation that mimics the original chinese-lexicon search
 * but without the dependency on the buggy etymology module.
 */
function search(term: string, entries: any[], limit = 100) {
    term = term.toLowerCase()

    const isSubstringMatch = (text: string, term: string) =>
        text && text.toLowerCase().includes(term)
    const isWholeWordMatch = (searchOnString: string, searchText: string) => {
        if (!searchOnString) return false
        const escaped = searchText.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&")
        return (
            searchOnString.match(new RegExp("\\b" + escaped + "\\b", "i")) !=
            null
        )
    }

    const results = entries
        .filter(
            (e) =>
                e.definitions.some((d: string) => isSubstringMatch(d, term)) ||
                isSubstringMatch(e.simp, term) ||
                isSubstringMatch(e.trad, term) ||
                isSubstringMatch(e.searchablePinyin, term) ||
                isSubstringMatch(e.pinyinTones, term) ||
                isSubstringMatch(e.pinyin, term),
        )
        .map((e) => {
            // Search Relevance
            let relevance = 0
            if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term)
                relevance += 500
            if (
                isWholeWordMatch(e.simp, term) ||
                isWholeWordMatch(e.trad, term)
            )
                relevance += 200
            if (
                isWholeWordMatch(e.searchablePinyin, term) ||
                isWholeWordMatch(e.pinyinTones, term)
            )
                relevance += 100

            e.definitions.forEach((d: string, i: number) => {
                const dLow = d.toLowerCase()
                if (dLow === term) relevance += 300 / (i + 1)
                else if (isWholeWordMatch(d, term)) relevance += 50 / (i + 1)
                else if (isSubstringMatch(d, term)) relevance += 10 / (i + 1)
            })

            // Boost for commonality (statistics)
            const stats = getStatistics(e)
            const commonality =
                (7 - (stats?.hskLevel || 7)) * 10 +
                Math.log10((stats?.movieWordCount || 0) + 1) * 5

            // Penalty for length (prefer shorter words)
            const lengthPenalty = e.simp.length * 15

            return { ...e, score: relevance + commonality - lengthPenalty }
        })
        .sort((a, b) => b.score - a.score)

    return results.slice(0, limit)
}

// Every preference this app keeps in localStorage, in one place. The theme key
// is defined in index.html (it is needed before first paint) and read here.
const appearanceBoot = (window as any).__appearance as {
    themeKey: string
    systemThemes: { light: string; dark: string }
    resolveTheme: (pref: string) => string
}
const PREF_KEYS = {
    theme: appearanceBoot.themeKey,
    hanzi: "chinese-flashcards-font",
    english: "chinese-flashcards-english",
    textSizes: "chinese-flashcards-sizes",
    listView: "chinese-flashcards-list-view",
    listScale: "chinese-flashcards-list-scale",
    texture: "chinese-flashcards-texture",
    printNotes: "chinese-flashcards-print-notes",
    cutLines: "chinese-flashcards-cut-lines",
    printSize: "chinese-flashcards-print-size",
    printOrientation: "chinese-flashcards-print-orientation",
    printMode: "chinese-flashcards-print-mode",
    printSession: "chinese-flashcards-print-session",
} as const

// Card sizes on an A4 page: the one definition used by the print layout, the
// print menu labels and the Appearance preview.
const PRINT_SIZES = {
    a6: { label: "A6", perPage: 4, widthMm: 105, heightMm: 148.5 },
    a8: { label: "A8", perPage: 16, widthMm: 52.5, heightMm: 74.25 },
} as const
const printSizeText = (size: keyof typeof PRINT_SIZES) =>
    `${PRINT_SIZES[size].label}, ${PRINT_SIZES[size].perPage} per A4 page`

// Minimal state
let collections: Record<string, Collection> = Object.create(null)
let archivedCollections: Record<string, Collection> = Object.create(null)
let currentCollection = ""
let currentFilterHsk: number | "all" = "all"
let searchTerm = ""
let currentView: "start" | "collection" | "archive" = "start"
let stagedCards: any[] = []
let printSelectionMode = false
let collectionListView = false
let selectedIndicesForPrint: Set<string> = new Set()
let includeNotesInPrint = false
const PRINT_SESSION_KEY = PREF_KEYS.printSession
const PRINT_SESSION_TTL = 30 * 60 * 1000 // 30 minutes
let showHiddenCards = false
let showCutLines = false
let pdfDownloadMode = false
let printSize: keyof typeof PRINT_SIZES = "a6"
let printOrientation: "portrait" | "landscape" = "portrait"

function getMyCards() {
    return currentCollection ? collections[currentCollection]?.cards || [] : []
}

function isIOS(): boolean {
    return (
        (/iPad|iPhone|iPod/.test(navigator.userAgent) &&
            !(window as any).MSStream) ||
        // iPadOS 13+ reports as macOS Safari; detect via touch support
        (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
    )
}

// Icons
const ICON_EYE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
const ICON_EYE_OFF = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
const ICON_TRASH = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`
const ICON_EDIT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`
const ICON_ARROW_LEFT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`
const ICON_GRID = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>`
const ICON_LIST = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="2" width="3" height="3" rx="0.5"/><rect x="6" y="2.5" width="9" height="2" rx="1"/><rect x="1" y="6.5" width="3" height="3" rx="0.5"/><rect x="6" y="7" width="9" height="2" rx="1"/><rect x="1" y="11" width="3" height="3" rx="0.5"/><rect x="6" y="11.5" width="9" height="2" rx="1"/></svg>`
const ICON_PALETTE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`

// Helpers
function esc(s: string) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}

/**
 * Shared UI Components for consistent styling
 */
function uiButton(
    label: string,
    onClick: string,
    type: "primary" | "secondary" = "primary",
    extraStyle = "",
    extraClass = "",
    id = "",
) {
    const baseClass = type === "primary" ? "btn-primary" : "btn-secondary"
    return `<button ${id ? `id="${id}"` : ""} class="btn ${baseClass} ${extraClass}" onclick="${onClick}" style="${extraStyle}">${label}</button>`
}

function uiIconButton(
    icon: string,
    onClick: string,
    title = "",
    extraClass = "",
    id = "",
    style = "",
) {
    return `<button ${id ? `id="${id}"` : ""} class="btn-icon-filled ${extraClass}" onclick="${onClick}" title="${esc(title)}" style="${style}">${icon}</button>`
}

function uiInput(
    value: string,
    placeholder: string,
    id = "",
    extraStyle = "",
    type = "text",
    dataAttributes = "",
    extraClass = "",
) {
    return `<input type="${type}" ${id ? `id="${id}"` : ""} class="ui-input ${extraClass}" value="${esc(value)}" placeholder="${esc(placeholder)}" style="${extraStyle}" ${dataAttributes}>`
}

function formatEnglish(eng: string, isUI: boolean): string {
    let cleanEng = eng || ""
    const hasMore = cleanEng.endsWith(" (...)")
    if (hasMore) cleanEng = cleanEng.substring(0, cleanEng.length - 6)
    const parts = cleanEng.split("; ").filter((x) => x.trim())
    if (parts.length === 0 && !hasMore) return ""
    let listHtml = parts
        .map((p) => `<li class="definition-item">${esc(p)}</li>`)
        .join("")
    if (hasMore && isUI)
        listHtml += `<li class="definition-item" style="opacity: 0.5;">...</li>`
    return `<ul class="definition-list">${listHtml}</ul>`
}

// `preview` cards (in Settings) are not clickable and take no part in view
// transitions, so their names never clash with the real card's.
function cardHtml(
    c: any,
    side: "front" | "back" | "both" = "both",
    { preview = false } = {},
) {
    const cardId = esc(c.id || "")

    const charCount = c.simp.length
    let fontSize = "7.5rem"
    if (charCount > 2) fontSize = "5.5rem"
    if (charCount > 4) fontSize = "3.5rem"

    const frontContent = `
        <div class="flashcard-front" style="${side === "front" ? "display:flex; align-items:center; justify-content:center; height:100%; flex: 1;" : ""}">
            <div class="big-char" style="font-size: ${fontSize}; margin: 0; line-height: 1; --char-count: ${charCount};">${esc(c.simp)}</div>
        </div>
    `

    const pinyinToShow = c.customPinyin || c.pinyin
    const englishToShow = c.customEnglish || c.english
    const hasNotes = !!c.notes

    const isPrint = side === "front" || side === "back"

    const backContent = `
        <div class="flashcard-back" data-hsk="${c.hsk || "?"}">
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                <div class="card-field-value pinyin-value" style="font-size: 2.2rem">${esc(pinyinToShow)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="card-field-value english-value" style="font-size: 1.3rem">${formatEnglish(englishToShow, !isPrint)}</div>
            </div>
            <div class="card-rule" ${side === "both" ? 'style="display:none"' : ""}></div>
            <div class="card-sigs" ${side === "both" ? 'style="display:none"' : ""}>
                <div class="card-sig" style="${isPrint && includeNotesInPrint && c.notes ? "" : "display:none"}">
                    <div class="card-sig-label">Notes</div>
                    <div class="card-sig-value" style="font-size: calc(0.85rem * var(--p-notes, 1)); font-style: italic; min-height: 40px; margin-top: 4px;">${esc(c.notes || "")}</div>
                </div>
            </div>
        </div>
    `

    // A8 back: compact landscape layout with inline definitions and optional notes
    if (isPrint && side === "back" && printSize === "a8") {
        const englishRaw = (c.customEnglish || c.english || "").replace(
            / \(\.\.\.\)$/,
            "",
        )
        const defs = englishRaw.split("; ").filter((x: string) => x.trim())
        const defsHtml = defs
            .map((d: string) => `<span class="a8-def-item">${esc(d)}</span>`)
            .join('<span class="a8-def-bullet"> • </span>')
        const showNotes = includeNotesInPrint && !!c.notes

        return `
        <div class="card-wrapper mode-back">
            <div class="card" style="padding: 8px; box-sizing: border-box;">
                <div class="print-hsk-badge">HSK ${esc(String(c.hsk || "?"))}</div>
                <div class="a8-flashcard-back">
                    <div class="card-field" style="flex-shrink:0">
                        <div class="card-field-label">Pinyin</div>
                        <div class="card-field-value pinyin-value" style="font-size:2.2rem">${esc(pinyinToShow)}</div>
                    </div>
                    <div class="card-rule" style="flex-shrink:0"></div>
                    <div class="a8-def-wrapper">
                        <div class="a8-def-text">${defsHtml}</div>
                        ${showNotes ? '<div class="a8-def-fade"></div>' : ""}
                    </div>
                    ${
                        showNotes
                            ? `<div class="a8-notes">
                        <hr class="a8-notes-rule">
                        <div class="card-sig-label">Notes</div>
                        <div class="a8-notes-value">${esc(c.notes || "")}</div>
                    </div>`
                            : ""
                    }
                </div>
            </div>
        </div>`
    }

    if (isPrint) {
        let finalContent = ""
        if (side === "front") {
            finalContent = frontContent
        } else {
            finalContent = backContent
        }

        return `
        <div class="card-wrapper mode-${side}">
            <div class="card" style="padding: 24px; box-sizing: border-box;">${side === "back" ? `<div class="print-hsk-badge">HSK ${esc(String(c.hsk || "?"))}</div>` : ""}${finalContent}</div>
        </div>`
    } else {
        // UI Single Card Combined View
        const isSelected = isCardSelectedForPrint(c.id)
        const checkboxMode = printSelectionMode && !preview
        const editable = !checkboxMode && !preview

        const isHidden = !!c.hidden
        const editing = !preview && c.id === currentEditingCardId
        return `
        <div class="card-wrapper mode-both ${isHidden ? "card-hidden" : ""}${editing ? " is-editing-wrap" : ""}" data-id="${cardId}" style="${isHidden && !showHiddenCards ? "display:none" : ""};${preview ? "" : ` --vt-name: card-${cardId}`}">
            <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
                <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
            </div>
            ${editing ? cardEditorHtml(c) : `<div class="card ui-card-combined" ${editable ? `role="button" tabindex="0" data-action="edit-card" aria-label="Edit ${esc(c.simp)}"` : ""} style="${editable ? "cursor: pointer;" : ""} ${isHidden ? "opacity: 0.5;" : ""}">
                ${isHidden && showHiddenCards ? `<div class="card-hide-status-icon" style="position: absolute; top: 10px; left: 10px; z-index: 5; color: var(--secondary); background: var(--card-bg); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 4px var(--shadow);">${ICON_EYE_OFF}</div>` : ""}
                <div class="hsk-badge">HSK ${esc(String(c.hsk || "?"))}</div>
                <div class="big-char-ui" style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
                <div class="card-rule"></div>
                <div class="card-field">
                    <div class="card-field-label">Pinyin</div>
                    <div class="card-field-value" style="font-size: calc(2rem * var(--ui-pinyin, 1)); color: var(--primary)">${esc(pinyinToShow)}</div>
                </div>
                <div class="card-field">
                    <div class="card-field-label">English</div>
                    <div class="card-field-value english-ui" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${formatEnglish(englishToShow, true)}</div>
                </div>
                ${hasNotes ? `<div class="card-field" style="margin-top:5px"><div class="card-field-label">Note</div><div class="card-field-value" style="font-size: calc(1.1rem * var(--ui-notes, 1)); font-weight: normal; color: var(--secondary);">${esc(c.notes)}</div></div>` : ""}
            </div>`}
        </div>`
    }
}

// Search runs once typing pauses (SEARCH_DELAY_MS), then once more after
// a frame so the spinner can show. Both timers are cancelled when the dialog
// closes, and the term is read when the search runs, not when it was typed.
const SEARCH_DELAY_MS = 250
let searchInputTimer: ReturnType<typeof setTimeout> | undefined
let searchRunTimer: ReturnType<typeof setTimeout> | undefined
function cancelPendingSearch() {
    clearTimeout(searchInputTimer)
    clearTimeout(searchRunTimer)
}

function renderDictionary() {
    const list = document.getElementById("dictionary-list")
    const scroller = document.getElementById("modal-body-scroll")
    const loading = document.getElementById("search-loading")
    if (!list) return

    if (!searchTerm.trim()) {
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
        const term = searchTerm
        const open = document.getElementById("add-card-modal")?.classList.contains("open")
        if (!term.trim() || !open) {
            if (loading) loading.classList.remove("show")
            return
        }
        const filtered = search(term, entries, 100).filter((e) => {
            if (latinRegex.test(e.simp)) return false
            const stats = getStatistics(e)
            if (!stats || stats.hskLevel > 6) return false
            if (currentFilterHsk === "all") return true
            return stats.hskLevel === currentFilterHsk
        })
        if (loading) loading.classList.remove("show")
        renderDictionaryItems(filtered)
        if (scroller) scroller.scrollTop = 0
        updateSearchCount(filtered.length)
    }, 16)
}

const ICON_PLUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`
const ICON_CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 12.5 10 17.5 19 7"></polyline></svg>`

function isStaged(simp: string, pinyin: string) {
    return stagedCards.some((x) => x.simp === simp && x.pinyin === pinyin)
}
// Adding and removing both animate the row's button (CSS: .sr-anim-add,
// .sr-anim-remove); the row's tint fades in or out.
function setRowStaged(row: HTMLElement, staged: boolean, animate = false) {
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

function renderDictionaryItems(filtered: any[]) {
    const list = document.getElementById("dictionary-list")
    if (!list) return
    if (filtered.length === 0) {
        const where = currentFilterHsk === "all" ? "" : ` in HSK ${currentFilterHsk}`
        list.innerHTML = `<div class="search-empty">No results for “${esc(searchTerm)}”${where}.</div>`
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
let searchResultCount = 0
function updateSearchCount(n: number) {
    searchResultCount = n
    const btn = document.getElementById("search-count")
    if (btn) btn.innerHTML = `${n} result${n === 1 ? "" : "s"} <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>`
    updateSearchMore()
}
function updateSearchMore() {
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
function searchChanges() {
    const old = getMyCards()
    const oldIds = new Set(old.map((c: any) => c.id))
    const stagedIds = new Set(stagedCards.map((c) => c.id))
    const added = stagedCards.filter((c) => !oldIds.has(c.id)).length
    const removed = old.filter((c: any) => !stagedIds.has(c.id)).length
    return { added, removed }
}
function updateSearchDone() {
    const btn = document.getElementById("search-done")
    if (!btn) return
    const { added, removed } = searchChanges()
    btn.textContent =
        added && removed ? `Save (+${added} −${removed})` : added ? `Add ${added}` : removed ? `Remove ${removed}` : "Done"
}

function renderCollectionGrid(
    containerId: string,
    map: Record<string, Collection>,
    isArchive: boolean,
) {
    const grid = document.getElementById(containerId)
    if (!grid) return

    const keys = Object.keys(map).sort((a, b) => {
        const timeA = map[a]!.createdAt || 0
        const timeB = map[b]!.createdAt || 0
        if (timeA !== timeB) return timeB - timeA
        return a.localeCompare(b)
    })

    if (collectionListView) {
        grid.innerHTML = collectionListHtml(keys, map, isArchive)
        return
    }

    let html = keys
        .map((k) => {
            const total = map[k]!.cards.length
            const hidden = map[k]!.cards.filter((c) => c.hidden).length
            let countStr =
                hidden > 0
                    ? `${total} cards (${hidden} hidden)`
                    : `${total} cards`

            if (isArchive) {
                countStr = `${total} archived Cards`
            }

            return `
            <div class="collection-card" role="button" tabindex="0" data-action="${isArchive ? "archived-options" : "open-collection"}" data-name="${esc(k)}">
                <div class="collection-card-title" data-collection="${esc(k)}">${esc(k)}</div>
                <div class="collection-card-count">${countStr}</div>
                ${isArchive ? `<div class="card-archived-banner">archived</div>` : ""}
            </div>
        `
        })
        .join("")

    if (!isArchive) {
        html += `
            <div class="collection-card dashed" onclick="window.newCollection()">
                <div class="collection-card-title">＋ New Collection</div>
            </div>
        `
    } else if (keys.length === 0) {
        html = `<div style="grid-column: 1/-1; text-align: center; padding: 60px; color: var(--label);">No archived collections</div>`
    }

    grid.innerHTML = html
}

function formatChanged(ts: number): string {
    if (!ts) return "—"
    const d = new Date(ts)
    const today = new Date()
    const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const days = Math.round((startOf(today) - startOf(d)) / 864e5)
    if (days === 0) return "Today"
    if (days === 1) return "Yesterday"
    return d.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
    })
}
function collectionListHtml(keys: string[], map: Record<string, Collection>, isArchive: boolean): string {
    const rows = keys
        .map((k) => {
            const col = map[k]!
            const total = col.cards.length
            const hidden = col.cards.filter((c) => c.hidden).length
            return `<div class="list-row coll-row" role="button" tabindex="0" data-action="${isArchive ? "archived-options" : "open-collection"}" data-name="${esc(k)}">
                <div class="coll-name" data-collection="${esc(k)}">${esc(k)}</div>
                <div class="coll-count">${total}${hidden ? ` (${hidden} hidden)` : ""}</div>
                <div class="coll-date">${formatChanged(col.lastModified || col.createdAt || 0)}</div>
            </div>`
        })
        .join("")
    const head = `<div class="list-row list-head coll-row" aria-hidden="true"><div>Collection</div><div>Cards</div><div>Last changed</div></div>`
    if (isArchive && keys.length === 0) return `<div class="list-table"><div class="list-empty">No archived collections</div></div>`
    const add = isArchive ? "" : `<button type="button" class="list-add" onclick="window.newCollection()">＋ New Collection</button>`
    return `<div class="list-table">${keys.length ? head : ""}${rows}${add}</div>`
}

function renderCollections() {
    renderCollectionGrid("collections-grid", collections, false)
}

function cardListHtml(c: any): string {
    const cardId = esc(c.id || "")
    // The row being edited opens the same card editor as the grid.
    if (c.id === currentEditingCardId && !printSelectionMode)
        return `<div class="cl-editor is-editing-row" data-id="${cardId}" style="--vt-name: card-${cardId}">${cardEditorHtml(c)}</div>`
    const isHidden = !!c.hidden
    const isSelected = isCardSelectedForPrint(c.id)
    const checkboxMode = printSelectionMode
    return `
    <div class="list-row cl-row${isHidden ? " card-hidden" : ""}${checkboxMode ? " in-selection" : ""}"
         data-id="${cardId}" ${checkboxMode ? "" : `role="button" tabindex="0" data-action="edit-card"`}
         style="${isHidden && !showHiddenCards ? "display:none;" : ""} --vt-name: card-${cardId}">
        <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
            <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
        </div>
        <div class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div class="cl-pinyin">${esc(c.customPinyin || c.pinyin)}</div>
        <div class="cl-english">${formatEnglish(c.customEnglish || c.english, true)}</div>
        <div class="cl-note">${esc(c.notes || "")}</div>
        <div class="cl-hsk"><span class="hsk-tag">${esc(String(c.hsk || "?"))}</span></div>
    </div>`
}
const LIST_HEAD = `<div class="list-row list-head cl-row" aria-hidden="true"><div class="cl-hanzi">Hanzi</div><div class="cl-pinyin">Pinyin</div><div class="cl-english">English</div><div class="cl-note">Note</div><div class="cl-hsk">HSK</div></div>`
const LIST_ADD = `<button type="button" class="list-add" onclick="window.openAddModal()">＋ Add Card</button>`
// Hanzi size for the list view (percent; scales the whole row), separate from the card text sizes.
function listScale(): number {
    const v = Number(localStorage.getItem(PREF_KEYS.listScale))
    return v >= 70 && v <= 200 ? v : 100
}
function applyListScale() {
    document.documentElement.style.setProperty("--list-scale", String(listScale() / 100))
}
;(window as any).setListScale = (value: string) => {
    localStorage.setItem(PREF_KEYS.listScale, value)
    applyListScale()
    const out = document.getElementById("list-scale-out")
    if (out) out.textContent = `${value}%`
}
const listToolbar = () => `<div class="cl-toolbar">
    <label for="list-scale">Hanzi size</label>
    <input type="range" id="list-scale" min="70" max="160" step="10" value="${listScale()}" oninput="window.setListScale(this.value)">
    <output id="list-scale-out" for="list-scale">${listScale()}%</output>
</div>`

;(window as any).setCollectionView = (mode: "card" | "list") => {
    if (collectionListView === (mode === "list")) return
    collectionListView = mode === "list"
    syncViewSwitch()
    runTransition(rerenderCurrentView, "swap")
    localStorage.setItem(
        PREF_KEYS.listView,
        collectionListView ? "1" : "0",
    )
    document
        .getElementById("view-btn-card")
        ?.classList.toggle("active", !collectionListView)
    document
        .getElementById("view-btn-list")
        ?.classList.toggle("active", collectionListView)
    renderMyCards()
}

function renderMyCards() {
    const grid = document.getElementById("my-cards-grid")
    const barStart = document.getElementById("bottombar-start")
    const barDefault = document.getElementById("bottombar-default")
    const barSelection = document.getElementById("bottombar-selection")
    const header = document.querySelector(
        "#collection-view .collection-view-header",
    )

    const rawCards = [...getMyCards()].sort(
        (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    )
    const totalCardsCount = rawCards.length
    const hiddenCardsCount = rawCards.filter((c) => c.hidden).length

    let myCards = rawCards
    if (showHiddenCards) {
        myCards = rawCards.filter((c) => c.hidden)
        if (myCards.length === 0 && rawCards.length > 0) {
            showHiddenCards = false
            myCards = rawCards
        }
    }

    if (header) {
        let countText =
            hiddenCardsCount > 0
                ? `${totalCardsCount} cards (${hiddenCardsCount} hidden)`
                : `${totalCardsCount} cards`

        if (showHiddenCards) {
            countText = "Show Active Cards"
        }

        header.classList.add("ch")
        const hiddenToggle =
            hiddenCardsCount > 0
                ? uiIconButton(showHiddenCards ? ICON_EYE : ICON_EYE_OFF, "window.toggleShowHidden()", showHiddenCards ? "Hide hidden cards" : "Show hidden cards", showHiddenCards ? "toggle-active" : "", "btn-toggle-hidden", "width: var(--control-h); height: var(--control-h);")
                : ""
        header.innerHTML = `
            <div class="ch-side ch-left">
                <button class="btn btn-secondary ch-btn" onclick="window.showStartView()" title="Back to collections">${ICON_ARROW_LEFT}<span class="btn-label">Collections</span></button>
            </div>
            <div class="ch-mid">
                <h2 class="ch-title" id="collection-title-text" onclick="window.editCurrentCollection()" title="Edit collection">${esc(currentCollection)}</h2>
                <div class="ch-count" id="card-count">${countText}</div>
            </div>
            <div class="ch-side ch-right">
                ${hiddenToggle}
                <button class="btn btn-secondary ch-btn" onclick="window.editCurrentCollection()" title="Edit collection">${ICON_EDIT}<span class="btn-label">Edit</span></button>
            </div>
        `
    }

    if (barStart)
        barStart.style.display = currentView === "start" ? "flex" : "none"
    if (barDefault)
        barDefault.style.display =
            printSelectionMode || currentView !== "collection" ? "none" : "flex"
    if (barSelection)
        barSelection.style.display = printSelectionMode ? "flex" : "none"

    updatePrintArea()
    if (!grid) return

    const addBoxHtml = `
        <div class="card-wrapper mode-both">
            <div class="card dashed-add-card" onclick="window.openAddModal()">
                <div class="big-plus">＋</div>
                <div class="add-text">Add Cards</div>
            </div>
        </div>
    `

    if (myCards.length === 0 && !showHiddenCards) {
        if (collectionListView) {
            grid.innerHTML = `<div class="list-table">${LIST_ADD}</div>`
        } else {
            grid.innerHTML = addBoxHtml
        }
        return
    }

    if (collectionListView) {
        grid.innerHTML = `${listToolbar()}<div class="list-table${printSelectionMode ? " selecting" : ""}">${LIST_HEAD}${myCards.map((c) => cardListHtml(c)).join("")}${showHiddenCards ? "" : LIST_ADD}</div>`
    } else {
        grid.innerHTML =
            myCards.map((c) => cardHtml(c)).join("") +
            (showHiddenCards ? "" : addBoxHtml)
    }
}

function updatePrintArea() {
    const printArea = document.getElementById("print-area")
    if (!printArea) return
    const myCards = getMyCards()
    const cardsToPrint = myCards.filter((c) => {
        if (c.hidden) return false
        if (!printSelectionMode) return true
        return selectedIndicesForPrint.has(c.id)
    })

    if (cardsToPrint.length === 0) {
        printArea.innerHTML = ""
        return
    }

    const isA8 = printSize === "a8"
    const cardsPerSheet = PRINT_SIZES[printSize].perPage
    const padded = [...cardsToPrint]
    const numSheets = Math.ceil(padded.length / cardsPerSheet)
    while (padded.length < numSheets * cardsPerSheet) padded.push(null)

    let html = ""
    // Real DOM nodes for cut lines — pseudo-elements on display:grid are unreliable in SVG foreignObject
    let cutLines = ""
    if (showCutLines) {
        if (isA8) {
            cutLines = `<div class="cut-line-h" style="top:25%"></div><div class="cut-line-h" style="top:50%"></div><div class="cut-line-h" style="top:75%"></div><div class="cut-line-v" style="left:25%"></div><div class="cut-line-v" style="left:50%"></div><div class="cut-line-v" style="left:75%"></div>`
        } else {
            cutLines = `<div class="cut-line-h"></div><div class="cut-line-v"></div>`
        }
    }
    const layoutClass = isA8 ? "a8-layout" : ""
    const orientationClass =
        printOrientation === "landscape" ? "landscape-orientation" : ""
    // Horizontal mirroring offsets for duplex back sheet
    // A6 (2×2): swap adjacent columns within each row: [1,0,3,2]
    // A8 (4×4): swap all 4 columns in each row: [3,2,1,0, 7,6,5,4, 11,10,9,8, 15,14,13,12]
    const mirroredOffsets = isA8
        ? [3, 2, 1, 0, 7, 6, 5, 4, 11, 10, 9, 8, 15, 14, 13, 12]
        : [1, 0, 3, 2]

    for (let s = 0; s < numSheets; s++) {
        const startIdx = s * cardsPerSheet

        // Front sheet
        html += `<div class="print-sheet print-front ${layoutClass} ${orientationClass} ${showCutLines ? "show-cut-lines" : ""}">${cutLines}`
        for (let j = 0; j < cardsPerSheet; j++) {
            const c = padded[startIdx + j]
            html += c
                ? `<div class="print-card-outer">${cardHtml(c, "front")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"

        // Back sheet (mirrored for duplex printing)
        html += `<div class="print-sheet print-back ${layoutClass} ${orientationClass} ${showCutLines ? "show-cut-lines" : ""}">${cutLines}`
        for (const offset of mirroredOffsets) {
            const c = padded[startIdx + offset]
            html += c
                ? `<div class="print-card-outer">${cardHtml(c, "back")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"
    }
    printArea.innerHTML = html
}

// App lifecycle
// The collection named in a "#collection=…" address, or null.
function collectionFromHash(hash: string): string | null {
    if (!hash.startsWith("#collection=")) return null
    try {
        return decodeURIComponent(hash.substring(12))
    } catch {
        return null
    }
}

// ── Dialogs ────────────────────────────────────────────────────────────
// Every overlay in index.html is a <dialog class="overlay">. openOverlay
// shows it as a modal (page behind inert, focus kept inside), then fades it
// in; closeOverlay fades it out and closes it, which returns focus.
const OVERLAY_FADE_MS = 180
const closingTimers = new Map<string, ReturnType<typeof setTimeout>>()
const overlayStack: string[] = [] // open dialogs, last = on top
function openOverlay(id: string) {
    const el = document.getElementById(id) as HTMLDialogElement | null
    if (!el) return
    clearTimeout(closingTimers.get(id))
    if (!el.open) {
        el.showModal?.()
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
function closeOverlay(id: string) {
    const el = document.getElementById(id) as HTMLDialogElement | null
    if (!el) return
    if (overlayStack.includes(id)) overlayStack.splice(overlayStack.indexOf(id), 1)
    el.classList.remove("open")
    clearTimeout(closingTimers.get(id))
    closingTimers.set(id, setTimeout(() => el.open && !el.classList.contains("open") && el.close(), OVERLAY_FADE_MS))
}
function topOverlay(): HTMLElement | null {
    const id = overlayStack[overlayStack.length - 1]
    return id ? document.getElementById(id) : null
}
// Dialogs without a history entry close with these on Escape.
const OVERLAY_CLOSERS: Record<string, () => void> = {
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
type DialogName = "add" | "edit" | "collection" | "settings"
let dialogPopPending = false
let afterDialogPop: (() => void)[] = []

function pushHistory(state: any, url?: string) {
    const push = () => history.pushState(state, "", url)
    if (dialogPopPending) afterDialogPop.push(push)
    else push()
}
function pageState() {
    return currentView === "collection"
        ? { view: "collection", name: currentCollection }
        : { view: currentView }
}
function pushDialogEntry(dialog: DialogName, extra: Record<string, unknown> = {}) {
    pushHistory({ ...pageState(), ...extra, modal: dialog })
}
function popDialogEntry(dialog: DialogName) {
    if (dialogPopPending || history.state?.modal !== dialog) return
    dialogPopPending = true
    history.back()
}

async function init() {
    applyTheme()
    trackViewport()
    applyTexture()
    applyTextSizes()
    applyListScale()
    const switchSlot = document.getElementById("topbar-view-switch")
    if (switchSlot) switchSlot.innerHTML = viewSwitchHtml()
    applyEnglishLayout()
    document
        .querySelectorAll<HTMLOptionElement>("#print-size-select option")
        .forEach((o) => {
            const size = o.value as keyof typeof PRINT_SIZES
            if (PRINT_SIZES[size]) o.textContent = printSizeText(size)
        })
    window
        .matchMedia?.("(prefers-color-scheme: dark)")
        .addEventListener?.("change", () => applyTheme())
    applyHanziStyle()

    // Nothing can be changed until the saved cards are loaded; a change made
    // earlier would be saved over them.
    document.body.inert = true
    let loaded: storage.AppState
    try {
        loaded = await storage.loadState()
    } finally {
        document.body.inert = false
    }
    collections = loaded.collections
    archivedCollections = loaded.archivedCollections
    storage.requestPersistence().then(() => updateStorageStatus())

    // Another window (installed app or browser tab) saved: take its data.
    // While a card is being edited, wait until the editor closes.
    storage.onOtherWindowSaved((state) => {
        const apply = () => {
            collections = state.collections
            archivedCollections = state.archivedCollections
            if (currentView === "collection" && !Object.hasOwn(collections, currentCollection)) {
                pushHistory({ view: "start" }, "#start")
                showView("start")
            } else rerenderCurrentView()
        }
        if (currentEditingCardId) pendingExternalState = apply
        else apply()
    })

    const name = collectionFromHash(window.location.hash)
    if (name !== null) {
        if (Object.hasOwn(collections, name)) {
            currentCollection = name
            showView("collection")
        } else {
            showView("start")
        }
    } else {
        showView("start")
    }
    // Give the first entry its page state, so Back to it restores correctly.
    history.replaceState(pageState(), "")

    // Fetch the dictionary once the app is idle, so search and the editor
    // open without waiting. Startup itself doesn't wait for it.
    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500))
    idle(() => loadDictionary().catch(() => {}))

    window.addEventListener("popstate", (event) => {
        // Back while editing a card keeps the edits and closes the editor.
        if (currentEditingCardId && !dialogPopPending) {
            finishEditing(true)
            return
        }
        // A dialog closed itself: its entry is gone and the page is unchanged.
        if (dialogPopPending) {
            dialogPopPending = false
            const queued = afterDialogPop
            afterDialogPop = []
            queued.forEach((f) => f())
            return
        }
        // Leaving the search dialog with unsaved picks: ask before dropping them.
        const addOpen = document.getElementById("add-card-modal")?.classList.contains("open")
        if (addOpen) {
            const { added, removed } = searchChanges()
            if (added || removed) {
                pushDialogEntry("add")
                confirmDialog({
                    title: "Discard changes?",
                    desc: [added && `${added} card${added === 1 ? "" : "s"} to add`, removed && `${removed} to remove`].filter(Boolean).join(" and ") + " will not be saved.",
                    confirmLabel: "Discard",
                    onConfirm: () => {
                        stagedCards = JSON.parse(JSON.stringify(getMyCards()))
                        history.back()
                    },
                })
                return
            }
            ;(window as any).closeAddModal()
        }
        // Close all modals first
        const hadDialog = !!document.querySelector(".overlay.open")
        document
            .querySelectorAll<HTMLElement>(".overlay.open")
            .forEach((el) => closeOverlay(el.id))

        // Back from a dialog to the page it was opened on: nothing else changes.
        const st = event.state
        const samePage =
            st?.view === currentView &&
            (st.view !== "collection" || st.name === currentCollection)
        if (hadDialog && samePage) return

        if (event.state && event.state.view) {
            if (event.state.view === "collection") {
                // The collection may have been renamed, archived or deleted
                // since this history entry was made.
                if (!Object.hasOwn(collections, event.state.name || "")) {
                    history.replaceState({ view: "start" }, "", "#start")
                    showView("start")
                    return
                }
                currentCollection = event.state.name
                showView("collection")
            } else if (event.state.view === "archive") {
                showView("archive")
            } else {
                showView("start")
            }
        } else {
            const h = window.location.hash
            const fromHash = collectionFromHash(h)
            if (fromHash !== null && Object.hasOwn(collections, fromHash)) {
                currentCollection = fromHash
                showView("collection")
            } else if (h === "#archive") {
                showView("archive")
            } else {
                showView("start")
            }
        }
    })

    collectionListView =
        localStorage.getItem(PREF_KEYS.listView) === "1"
    setupEventListeners()
    updateToggles()

    if (ensureIds()) saveState()

    // iOS: swap print button label and hide print-only dropdown items
    // Restore print option toggles
    if (localStorage.getItem(PREF_KEYS.printNotes) === "1") {
        includeNotesInPrint = true
        const el = document.getElementById(
            "print-notes-toggle",
        ) as HTMLInputElement | null
        if (el) el.checked = true
    }
    if (localStorage.getItem(PREF_KEYS.cutLines) === "1") {
        showCutLines = true
        const el = document.getElementById(
            "print-cut-lines-toggle",
        ) as HTMLInputElement | null
        if (el) el.checked = true
    }
    const savedPrintSize = localStorage.getItem(PREF_KEYS.printSize)
    if (savedPrintSize === "a8") {
        printSize = "a8"
        const el = document.getElementById(
            "print-size-select",
        ) as HTMLSelectElement | null
        if (el) el.value = "a8"
    }
    const savedOrientation = localStorage.getItem(
        PREF_KEYS.printOrientation,
    )
    if (savedOrientation === "landscape") {
        printOrientation = "landscape"
        const el = document.getElementById(
            "print-orientation-select",
        ) as HTMLSelectElement | null
        if (el) el.value = "landscape"
    }

    if (isIOS()) {
        document.body.classList.add("is-ios")
        pdfDownloadMode = true
    } else {
        // Restore saved Print / PDF preference on desktop
        const savedMode = localStorage.getItem(PREF_KEYS.printMode)
        if (savedMode === "pdf") {
            ;(window as any).setDropdownMode("pdf")
        }
    }
}

function viewSwitchHtml(): string {
    return `<div class="seg-control view-switch" role="group" aria-label="Show cards as">
        <button type="button" id="view-btn-card" aria-pressed="${!collectionListView}" onclick="window.setCollectionView('card')" title="Cards" aria-label="Cards">${ICON_GRID}</button>
        <button type="button" id="view-btn-list" aria-pressed="${collectionListView}" onclick="window.setCollectionView('list')" title="List" aria-label="List">${ICON_LIST}</button>
    </div>`
}
function rerenderCurrentView() {
    if (currentView === "collection") renderMyCards()
    else if (currentView === "archive") renderCollectionGrid("archived-collections-grid", archivedCollections, true)
    else renderCollections()
}
function syncViewSwitch() {
    document.getElementById("view-btn-card")?.setAttribute("aria-pressed", String(!collectionListView))
    document.getElementById("view-btn-list")?.setAttribute("aria-pressed", String(collectionListView))
}

function updateToggles() {
    const bottomBar = document.getElementById("bottombar")
    if (bottomBar) {
        // Right corner: font toggle (collection view only) + settings
        const label = "字"
        const settingsToggleContainer = document.getElementById(
            "btn-settings-toggle-container",
        )
        if (settingsToggleContainer) {
            const fontHtml =
                currentView === "collection"
                    ? uiIconButton(
                          `<span style="font-size: 1.4rem;">${label}</span>`,
                          "window.cycleChineseFont()",
                          "Switch hanzi style (Clean / Book)",
                          "",
                          "btn-font-toggle",
                      )
                    : ""
            settingsToggleContainer.innerHTML =
                fontHtml +
                uiIconButton(
                    ICON_PALETTE,
                    "window.toggleSettingsModal()",
                    "Appearance",
                    "",
                    "btn-settings-toggle",
                )
        }
    }
}

// Gives every collection a createdAt and every card an id (older data and
// imported backups may lack them). Returns true if anything changed.
function ensureIds(): boolean {
    let changed = false
    ;[collections, archivedCollections].forEach((map) => {
        Object.values(map).forEach((col) => {
            if (!col.createdAt) {
                col.createdAt = col.lastModified || Date.now()
                changed = true
            }
            col.cards.forEach((card) => {
                if (!card.id) {
                    card.id = crypto.randomUUID()
                    changed = true
                }
            })
        })
    })
    return changed
}

let saveErrorShown = false

function saveState() {
    storage
        .saveState({ collections, archivedCollections, currentCollection })
        .then(() => {
            saveErrorShown = false
        })
        .catch((err) => {
            console.error("Saving failed:", err)
            if (saveErrorShown) return
            saveErrorShown = true
            const full = (err as Error)?.name === "QuotaExceededError"
            alert(
                err instanceof storage.SaveBlockedError
                    ? err.message
                    : full
                      ? "Your cards could not be saved because storage is full. Export a backup from Settings, then free up disk space."
                      : "Your latest changes could not be saved. Export a backup from Settings to keep a copy.",
            )
        })
}

// Clicks on content built from user data (collection names, card ids,
// dictionary entries) are handled here, reading data-* attributes, so no
// user text ever becomes JavaScript.
function setupDelegatedActions() {
    const actions: Record<string, (el: HTMLElement) => void> = {
        "open-collection": (el) => window.openCollection(el.dataset.name || ""),
        "archived-options": (el) => (window as any).openArchivedCollectionOptions(el.dataset.name || ""),
        "edit-card": (el) => {
            const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
            if (id) (window as any).openEditModal(id)
        },
        "toggle-result": (el) => (window as any).toggleCard(el.dataset.simp || "", el),
    }
    document.addEventListener("click", (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]")
        const run = el && actions[el.dataset.action || ""]
        if (run) run(el)
    })
    document.addEventListener("change", (e) => {
        const el = e.target as HTMLElement
        if (el.dataset?.action !== "toggle-print") return
        const id = el.closest<HTMLElement>("[data-id]")?.dataset.id
        if (id) togglePrintSelection(id)
    })
    // Enter or Space on a focusable row or tile acts as a click.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return
        const el = e.target as HTMLElement
        if (el.getAttribute?.("role") === "button" && el.dataset.action) {
            e.preventDefault()
            el.click()
        }
    })
}

function setupEventListeners() {
    setupDelegatedActions()
    setupCardEditor()
    setupThemePicker()
    const si = document.getElementById("search-input-modal") as HTMLInputElement
    if (si) {
        si.addEventListener("input", () => {
            clearTimeout(searchInputTimer)
            searchInputTimer = setTimeout(() => {
                searchTerm = si.value
                renderDictionary()
            }, SEARCH_DELAY_MS)
        })
    }

    document.getElementById("modal-body-scroll")?.addEventListener("scroll", updateSearchMore, { passive: true })

    // Escape closes the top dialog: the same way Back does when the dialog
    // has a history entry, otherwise with its own close function.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return
        const top = topOverlay()
        if (!top) return
        e.preventDefault()
        if (top.id === "shared-confirm-modal") (window as any).closeConfirmModal()
        else if (history.state?.modal) history.back()
        else (OVERLAY_CLOSERS[top.id] ?? (() => closeOverlay(top.id)))()
    })

    const hsk = document.getElementById("hsk-filter-modal") as HTMLSelectElement
    if (hsk) {
        hsk.addEventListener("change", (e) => {
            const val = (e.target as HTMLSelectElement).value
            currentFilterHsk = val === "all" ? "all" : parseInt(val, 10)
            renderDictionary()
        })
    }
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

    const idx = stagedCards.findIndex(
        (x) => x.simp === clickedEntry.simp && x.pinyin === clickedEntry.pinyin,
    )

    if (idx !== -1) {
        stagedCards.splice(idx, 1)
        if (el) setRowStaged(el, false, true)
    } else {
        const e = clickedEntry
        if (e) {
            const stats = getStatistics(e)
            const defsToShow = e.definitions.slice(0, 5)
            let english = defsToShow.join("; ")
            if (e.definitions.length > 5) english += " (...)"

            stagedCards.push({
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

let sharedConfirmAction: (() => void) | null = null

;(window as any).removeCard = (cardId: string) => {
    const myCards = getMyCards()
    const card = myCards.find((c) => c.id === cardId)
    if (!card) return

    const titleEl = document.getElementById("confirm-modal-title")
    const descEl = document.getElementById("confirm-modal-desc")
    const hanziEl = document.getElementById("confirm-card-hanzi")
    const englishEl = document.getElementById("confirm-card-english")
    const hintEl = document.getElementById("confirm-modal-hint")
    const confirmBtn = document.getElementById("btn-confirm-shared")

    if (titleEl) titleEl.textContent = "Remove Card?"
    if (descEl)
        descEl.textContent =
            "Are you sure you want to remove from this collection?"
    if (hanziEl) hanziEl.textContent = card.simp
    if (englishEl) englishEl.textContent = card.customEnglish || card.english
    if (hintEl) hintEl.style.display = "none"
    if (confirmBtn) confirmBtn.textContent = "Remove"

    sharedConfirmAction = () => {
        const colName = currentCollection
        if (colName && Object.hasOwn(collections, colName)) {
            const idx = collections[colName]!.cards.findIndex((c) => c.id === cardId)
            if (idx !== -1) {
                window.closeEditModal()
                // Look the card up again when removing it: the list can
                // change while the dialog fades (another edit, or leaving).
                animateCards(() => {
                        const col = Object.hasOwn(collections, colName) ? collections[colName] : null
                        const at = col ? col.cards.findIndex((c) => c.id === cardId) : -1
                        if (!col || at === -1) return
                        col.cards.splice(at, 1)
                        col.lastModified = Date.now()
                        saveState()
                        if (currentCollection === colName) renderMyCards()
                })
            }
        }
    }

    openOverlay("shared-confirm-modal")
}
// General confirmation using the shared confirm dialog.
function confirmDialog(o: { title: string; desc: string; confirmLabel: string; onConfirm: () => void }) {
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
    sharedConfirmAction = o.onConfirm
    openOverlay("shared-confirm-modal")
}
;(window as any).closeConfirmModal = () => {
    closeOverlay("shared-confirm-modal")
    sharedConfirmAction = null
}

document.getElementById("btn-confirm-shared")?.addEventListener("click", () => {
    if (sharedConfirmAction) {
        sharedConfirmAction()
        window.closeConfirmModal()
    }
})

let selectedCollectionName: string | null = null
let isRenameMode = false

;(window as any).newCollection = () => {
    selectedCollectionName = null
    isRenameMode = false
    const title = document.getElementById("col-modal-title")
    if (title) title.textContent = "New Collection"
    const deleteBtn = document.getElementById(
        "btn-delete-collection-from-modal",
    )
    const archiveBtn = document.getElementById(
        "btn-archive-collection-from-modal",
    )
    const duplicateBtn = document.getElementById(
        "btn-duplicate-collection-from-modal",
    )
    if (deleteBtn) deleteBtn.style.display = "none"
    if (archiveBtn) archiveBtn.style.display = "none"
    if (duplicateBtn) duplicateBtn.style.display = "none"
    ;(document.getElementById("col-name-input") as HTMLInputElement).value = ""
    openOverlay("collection-name-modal")
    pushDialogEntry("collection")
    setTimeout(() => document.getElementById("col-name-input")?.focus(), 50)
}
;(window as any).renameCollection = (oldName: string) => {
    selectedCollectionName = oldName
    isRenameMode = true
    const title = document.getElementById("col-modal-title")
    if (title) title.textContent = "Edit Collection"
    const deleteBtn = document.getElementById(
        "btn-delete-collection-from-modal",
    )
    const archiveBtn = document.getElementById(
        "btn-archive-collection-from-modal",
    )
    const duplicateBtn = document.getElementById(
        "btn-duplicate-collection-from-modal",
    )

    if (deleteBtn) deleteBtn.style.display = "none"
    if (archiveBtn) archiveBtn.style.display = "block"
    if (duplicateBtn) {
        duplicateBtn.style.display = "block"
    }

    ;(document.getElementById("col-name-input") as HTMLInputElement).value =
        oldName
    openOverlay("collection-name-modal")
    pushDialogEntry("collection")
    setTimeout(() => document.getElementById("col-name-input")?.focus(), 50)
}
;(window as any).duplicateCollection = (name: string) => {
    const titleEl = document.getElementById("confirm-modal-title")
    const descEl = document.getElementById("confirm-modal-desc")
    const hanziEl = document.getElementById("confirm-card-hanzi")
    const englishEl = document.getElementById("confirm-card-english")
    const hintEl = document.getElementById("confirm-modal-hint")
    const confirmBtn = document.getElementById("btn-confirm-shared")

    if (titleEl) titleEl.textContent = "Duplicate Collection?"
    if (descEl) descEl.textContent = `Create a copy of "${name}"?`
    if (hanziEl) hanziEl.textContent = ""
    if (englishEl) englishEl.textContent = ""
    if (hintEl) hintEl.style.display = "none"
    if (confirmBtn) confirmBtn.textContent = "Duplicate"

    sharedConfirmAction = () => {
        let newName = name + " (Copy)"
        let i = 1
        while (collections[newName]) {
            newName = name + " (Copy " + ++i + ")"
        }
        collections[newName] = JSON.parse(JSON.stringify(collections[name]))
        collections[newName]!.lastModified = Date.now()
        collections[newName]!.createdAt = Date.now()
        saveState()

        // Close the rename modal of the ORIGINAL collection if it's open
        window.closeCollectionNameModal()

        // Switch to start view first
        ;(window as any).showStartView()

        // Wait for transition/state to settle before opening the rename modal for the COPY
        setTimeout(() => {
            ;(window as any).renameCollection(newName)
        }, 400)
    }

    // Close original modal to prevent intercepting pointer events during confirmation
    window.closeCollectionNameModal()
    openOverlay("shared-confirm-modal")
}
;(window as any).editCurrentCollection = () => {
    if (currentCollection) {
        ;(window as any).renameCollection(currentCollection)
    }
}
;(window as any).closeCollectionNameModal = () => {
    closeOverlay("collection-name-modal")
    popDialogEntry("collection")
}

document
    .getElementById("btn-save-collection")
    ?.addEventListener("click", () => {
        const input = document.getElementById(
            "col-name-input",
        ) as HTMLInputElement
        const name = input.value.trim()
        if (!name) return

        if (isRenameMode && selectedCollectionName) {
            if (name !== selectedCollectionName) {
                if (nameTaken(name)) {
                    alert(nameTakenMessage(name))
                    return
                }
                collections[name] = collections[selectedCollectionName]!
                collections[name]!.lastModified = Date.now()
                delete collections[selectedCollectionName]
                if (currentCollection === selectedCollectionName)
                    currentCollection = name
                saveState()
                renderCollections()
                if (currentView === "collection") renderMyCards()
            }
        } else {
            if (Object.hasOwn(archivedCollections, name)) {
                alert(nameTakenMessage(name))
                return
            }
            if (!Object.hasOwn(collections, name)) {
                collections[name] = {
                    cards: [],
                    lastModified: Date.now(),
                    createdAt: Date.now(),
                }
                saveState()
                window.openCollection(name)
            } else {
                window.openCollection(name)
            }
        }
        window.closeCollectionNameModal()
    })

// A name may be used once, across active and archived collections, so
// archiving, restoring and renaming never overwrite another collection.
function nameTaken(name: string) {
    return Object.hasOwn(collections, name) || Object.hasOwn(archivedCollections, name)
}
function nameTakenMessage(name: string) {
    return Object.hasOwn(archivedCollections, name)
        ? `An archived collection is already called "${name}". Choose another name, or restore that one from the archive.`
        : `A collection called "${name}" already exists. Choose another name.`
}

let collectionPendingDelete: { name: string; archived: boolean } | null = null

;(window as any).archiveCollection = (name: string) => {
    if (Object.hasOwn(collections, name)) {
        if (Object.hasOwn(archivedCollections, name)) {
            alert(`An archived collection is already called "${name}". Rename this one before archiving it.`)
            return
        }
        archivedCollections[name] = collections[name]!
        archivedCollections[name]!.lastModified = Date.now()
        delete collections[name]
        if (currentCollection === name) currentCollection = ""
        saveState()
        ;(window as any).showStartView()
    }
}
;(window as any).restoreCollection = (name: string) => {
    if (Object.hasOwn(archivedCollections, name)) {
        if (Object.hasOwn(collections, name)) {
            alert(`A collection called "${name}" already exists. Rename it before restoring this one.`)
            return
        }
        collections[name] = archivedCollections[name]!
        collections[name]!.lastModified = Date.now()
        delete archivedCollections[name]
        saveState()
        ;(window as any).showArchiveView()
    }
}
;(window as any).openArchivedCollectionOptions = (name: string) => {
    selectedCollectionName = name
    const label = document.getElementById("archived-col-name-label")
    if (label) label.textContent = name
    openOverlay("archived-collection-options-modal")
}
;(window as any).closeArchivedOptionsModal = () => {
    closeOverlay("archived-collection-options-modal")
    selectedCollectionName = null
}
function askDeleteCollection(name: string, archived: boolean) {
    collectionPendingDelete = { name, archived }
    const label = document.getElementById("delete-col-name")
    if (label) label.textContent = name
    openOverlay("delete-collection-modal")
}
;(window as any).deleteArchivedCollection = (name: string) => askDeleteCollection(name, true)
;(window as any).deleteCollection = (name: string) => askDeleteCollection(name, false)
;(window as any).closeDeleteCollectionModal = () => {
    closeOverlay("delete-collection-modal")
}

document
    .getElementById("btn-confirm-delete-col")
    ?.addEventListener("click", () => {
        const pending = collectionPendingDelete
        if (pending) {
            collectionPendingDelete = null
            delete (pending.archived ? archivedCollections : collections)[pending.name]

            if (!pending.archived && currentCollection === pending.name) {
                currentCollection = ""
                ;(window as any).showStartView()
            }
            saveState()
            if (currentView === "start") renderCollections()
            else if (currentView === "archive")
                (window as any).renderArchivedCollections()
            window.closeDeleteCollectionModal()
            window.closeCollectionNameModal()
            closeOverlay("archived-collection-options-modal")
        }
    })

document
    .getElementById("btn-delete-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            window.deleteCollection(selectedCollectionName)
        }
    })

document
    .getElementById("btn-duplicate-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).duplicateCollection(selectedCollectionName)
        }
    })
;(window as any).closeArchiveConfirmModal = () => {
    closeOverlay("archive-collection-modal")
}

document
    .getElementById("btn-archive-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            const label = document.getElementById("archive-col-name")
            if (label) label.textContent = selectedCollectionName
            openOverlay("archive-collection-modal")
        }
    })

document
    .getElementById("btn-confirm-archive")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).archiveCollection(selectedCollectionName)
            ;(window as any).closeArchiveConfirmModal()
            window.closeCollectionNameModal()
        }
    })

document
    .getElementById("btn-restore-archived")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).restoreCollection(selectedCollectionName)
            ;(window as any).closeArchivedOptionsModal()
        }
    })

document
    .getElementById("btn-delete-archived")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            ;(window as any).deleteArchivedCollection(selectedCollectionName)
        }
    })
;(window as any).showStartView = () => {
    showHiddenCards = false
    pushHistory({ view: "start" }, "#start")
    showView("start")
}
;(window as any).openCollection = (name: string) => {
    currentCollection = name
    printSelectionMode = false
    selectedIndicesForPrint.clear()
    pushHistory({ view: "collection", name }, `#collection=${encodeURIComponent(name)}`)
    showView("collection")
}
;(window as any).openAddModal = () => {
    loadDictionary().catch(() => {})
    stagedCards = JSON.parse(JSON.stringify(getMyCards()))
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
    if (currentCollection) {
        const oldCards = collections[currentCollection]!.cards
        const oldIds = new Set(oldCards.map((c) => c.id))

        const addedCards = stagedCards.filter((c) => !oldIds.has(c.id))
        const isModified =
            stagedCards.length !== oldCards.length ||
            addedCards.length > 0 ||
            stagedCards.some((c, i) => oldCards[i] && c.id !== oldCards[i].id)

        if (!isModified) {
            window.closeAddModal()
            return
        }

        const name = currentCollection
        const cards = stagedCards
        window.closeAddModal()
        // Under the fading dialog, jump to the top where new cards appear,
        // then let them fade in while the others move along.
        document.getElementById("main-canvas")?.scrollTo(0, 0)
        animateCards(() => {
            if (!Object.hasOwn(collections, name)) return
            collections[name]!.cards = cards
            collections[name]!.lastModified = Date.now()
            saveState()
            if (currentCollection === name) renderMyCards()
        })
        return
    }
    window.closeAddModal()
}
;(window as any).closeAddModal = () => {
    cancelPendingSearch()
    closeOverlay("add-card-modal")
    popDialogEntry("add")
    searchTerm = ""
    const si = document.getElementById("search-input-modal") as HTMLInputElement
    if (si) si.value = ""
    const hsk = document.getElementById("hsk-filter-modal") as HTMLSelectElement
    if (hsk) hsk.value = "all"
    currentFilterHsk = "all"
}

// ── EDITING A CARD IN PLACE ─────────────────────────────────────────────
// Tapping a card turns that same card into its editor, where it is: the
// pinyin, meanings and note become editable in the card's own type, and
// Hide, Delete, Cancel and Done appear at its foot. In list view the row
// opens the same card editor below it. Done, Back or a click elsewhere
// keeps the changes; Cancel or Escape drops them.
let currentEditingCardId: string | null = null
// Data saved in another window while this one was editing; applied after.
let pendingExternalState: (() => void) | null = null

function editingCard() {
    if (!currentEditingCardId || !currentCollection || !Object.hasOwn(collections, currentCollection)) return null
    return collections[currentCollection]!.cards.find((c) => c.id === currentEditingCardId) ?? null
}
function dictionaryEntryFor(card: any) {
    return entries.find((x: any) => x.simp === card.simp && x.pinyin === card.pinyin)
}

// The card's editor: the same card, with its text fields editable.
function cardEditorHtml(c: any): string {
    const entry = dictionaryEntryFor(c)
    const charCount = c.simp.length
    const fontSize = charCount > 4 ? "3.5rem" : charCount > 2 ? "5.5rem" : "7.5rem"
    const meanings = entry
        ? `<ul class="definition-list ce-defs">${entry.definitions
              .map((d: string, i: number) => {
                  const on = c.selectedDefs ? c.selectedDefs.includes(i) : true
                  const text = c.definitionOverrides?.[i] || d
                  return `<li class="definition-item ce-def${on ? "" : " is-off"}">
                    <input type="checkbox" class="ce-def-check" data-index="${i}" ${on ? "checked" : ""} aria-label="Show this meaning on the card">
                    <input type="text" class="ce-input ce-def-text" data-index="${i}" data-original="${esc(d)}" value="${esc(text)}" aria-label="Meaning ${i + 1}">
                  </li>`
              })
              .join("")}</ul>`
        : `<div class="card-field-value english-ui ce-static" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${formatEnglish(c.customEnglish || c.english, true)}</div>
           <p class="ce-hint">Not in the dictionary with this pinyin, so the meanings can't be picked here.</p>`
    return `
        <div class="card ui-card-combined is-editing" role="group" aria-label="Editing ${esc(c.simp)}">
            <div class="hsk-badge">HSK ${esc(String(c.hsk || "?"))}</div>
            <div class="big-char-ui" style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
            <div class="card-rule"></div>
            <div class="card-field">
                <label class="card-field-label" for="ce-pinyin">Pinyin</label>
                <div class="ce-pinyin-row">
                    <input type="text" id="ce-pinyin" class="ce-input ce-pinyin" value="${esc(c.customPinyin || c.pinyin || "")}" data-original="${esc(c.pinyin || "")}" style="font-size: calc(2rem * var(--ui-pinyin, 1))" autocomplete="off" spellcheck="false">
                    <button type="button" class="ce-reset" data-ce="reset-pinyin" title="Back to the dictionary's pinyin" ${c.customPinyin ? "" : "hidden"}>↺</button>
                </div>
            </div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="english-ui" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${meanings}</div>
            </div>
            <div class="card-field" style="margin-top:5px">
                <label class="card-field-label" for="ce-note">Note</label>
                <textarea id="ce-note" class="ce-input ce-note" rows="2" placeholder="Add a note" style="font-size: calc(1.1rem * var(--ui-notes, 1))">${esc(c.notes || "")}</textarea>
            </div>
            <div class="ce-actions">
                <button type="button" class="btn btn-secondary ce-icon" data-ce="hide" title="${c.hidden ? "Show card" : "Hide card"}" aria-label="${c.hidden ? "Show card" : "Hide card"}">${c.hidden ? ICON_EYE : ICON_EYE_OFF}</button>
                <button type="button" class="btn btn-secondary ce-icon" data-ce="delete" title="Delete card" aria-label="Delete card">${ICON_TRASH}</button>
                <span class="ce-spacer"></span>
                <button type="button" class="btn btn-secondary" data-ce="cancel">Cancel</button>
                <button type="button" class="btn btn-primary" id="btn-save-card-edit" data-ce="done">Done</button>
            </div>
        </div>`
}

function rerenderCards() {
    if (currentView === "collection") renderMyCards()
}

;(window as any).openEditModal = async (cardId: string) => {
    if (currentEditingCardId === cardId) return
    if (currentEditingCardId) finishEditing(true, false)
    const card = getMyCards().find((c) => c.id === cardId)
    if (!card) return
    // The editor lists the word's dictionary meanings; usually already loaded.
    if (!dictionaryReady()) await loadDictionary().catch(() => {})
    currentEditingCardId = cardId
    pushDialogEntry("edit")
    runTransition(rerenderCards, "cards")
    // After the transition has drawn the editor: bring it into view, and put
    // the cursor in the pinyin where a keyboard won't pop up over it.
    setTimeout(() => {
        const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
        ed?.scrollIntoView({ block: "nearest", behavior: "smooth" })
        if (window.matchMedia?.("(pointer: fine)").matches) ed?.querySelector<HTMLInputElement>("#ce-pinyin")?.focus()
        else ed?.focus()
    }, 360)
}

// Ends editing. save: keep what was typed. rerender: redraw the cards now
// (callers that redraw in their own transition pass false).
function finishEditing(save: boolean, rerender = true) {
    const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
    const edits = save && ed ? readEdits(ed) : null
    const id = currentEditingCardId
    // Data another window saved meanwhile goes in first, so the edits land
    // on its copy and nothing it changed is written back over.
    if (pendingExternalState) {
        const apply = pendingExternalState
        pendingExternalState = null
        apply()
    }
    const card = id ? getMyCards().find((c) => c.id === id) : null
    if (card && edits) applyEdits(card, edits)
    currentEditingCardId = null
    popDialogEntry("edit")
    if (rerender) runTransition(rerenderCards, "cards")
}
;(window as any).closeEditModal = () => finishEditing(false, false)
;(window as any).saveCardEdit = () => finishEditing(true)

type CardEdits = { pinyin: string; notes: string; defs: { index: number; on: boolean; text: string }[] }
function readEdits(ed: HTMLElement): CardEdits {
    const texts = ed.querySelectorAll<HTMLInputElement>(".ce-def-text")
    return {
        pinyin: ed.querySelector<HTMLInputElement>("#ce-pinyin")?.value.trim() ?? "",
        notes: ed.querySelector<HTMLTextAreaElement>("#ce-note")?.value.trim() ?? "",
        defs: [...ed.querySelectorAll<HTMLInputElement>(".ce-def-check")].map((c, k) => ({
            index: Number(c.dataset.index),
            on: c.checked,
            text: texts[k]?.value.trim() ?? "",
        })),
    }
}
function applyEdits(card: any, edits: CardEdits) {
    const entry = dictionaryEntryFor(card)
    const { pinyin, notes } = edits
    const before = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.english])
    card.customPinyin = !pinyin || pinyin === card.pinyin ? "" : pinyin
    card.notes = notes
    if (entry && edits.defs.length) {
        card.selectedDefs = edits.defs.filter((d) => d.on).map((d) => d.index)
        card.definitionOverrides = {}
        for (const d of edits.defs) {
            if (d.text && d.text !== entry.definitions[d.index]) card.definitionOverrides[d.index] = d.text
        }
        card.english = card.selectedDefs.map((i: number) => card.definitionOverrides[i] || entry.definitions[i]).join("; ")
        if (card.selectedDefs.length < entry.definitions.length) card.english += " (...)"
    }
    const after = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.english])
    if (before !== after) {
        collections[currentCollection]!.lastModified = Date.now()
        saveState()
    }
}

;(window as any).removeEditedCard = () => {
    const id = currentEditingCardId
    if (id) (window as any).removeCard(id)
}

// Hiding asks first (hidden cards leave the grid); showing doesn't.
;(window as any).toggleCardHiddenInModal = () => {
    const card = editingCard()
    if (!card) return
    const setHidden = (hidden: boolean) => {
        finishEditing(true, false)
        animateCards(() => {
            card.hidden = hidden
            collections[currentCollection]!.lastModified = Date.now()
            saveState()
            renderMyCards()
        })
    }
    if (card.hidden) return setHidden(false)
    confirmDialog({
        title: "Hide card?",
        desc: `${card.simp} leaves the grid and isn't printed. You can show hidden cards again with the eye button at the top.`,
        confirmLabel: "Hide card",
        onConfirm: () => setHidden(true),
    })
}

function setupCardEditor() {
    const grid = document.getElementById("my-cards-grid")!
    grid.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-ce]")
        if (!btn) return
        const action = btn.dataset.ce
        if (action === "done") finishEditing(true)
        else if (action === "cancel") finishEditing(false)
        else if (action === "hide") (window as any).toggleCardHiddenInModal()
        else if (action === "delete") (window as any).removeEditedCard()
        else if (action === "reset-pinyin") {
            const input = document.querySelector<HTMLInputElement>("#ce-pinyin")
            if (input) input.value = input.dataset.original || ""
            btn.hidden = true
        }
    })
    grid.addEventListener("input", (e) => {
        const t = e.target as HTMLInputElement
        if (t.id === "ce-pinyin") {
            const reset = grid.querySelector<HTMLElement>('[data-ce="reset-pinyin"]')
            if (reset) reset.hidden = !t.value.trim() || t.value.trim() === t.dataset.original
        }
        if (t.classList.contains("ce-def-check")) t.closest(".ce-def")?.classList.toggle("is-off", !t.checked)
    })
    grid.addEventListener("keydown", (e) => {
        if (!currentEditingCardId) return
        const inEditor = (e.target as HTMLElement).closest(".is-editing")
        if (!inEditor) return
        if (e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            finishEditing(false)
        } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && (e.target as HTMLInputElement).type === "text") {
            e.preventDefault()
            finishEditing(true)
        }
    })
    // A click anywhere outside the card (but not in a dialog) keeps the edits.
    document.addEventListener("pointerdown", (e) => {
        if (!currentEditingCardId) return
        const t = e.target as HTMLElement
        if (t.closest(".is-editing, .overlay, .cl-row.is-editing-row")) return
        finishEditing(true)
    })
}

// ── Transitions ─────────────────────────────────────────────────────────────
// Every animated change goes through runTransition. The kind is put on <html>
// as data-nav for the length of the transition and index.html styles it:
// "forward"/"back" move between pages (direction from page depth), "swap"
// changes the view in place, "cards" animates cards inside a collection (only
// then does each card get its own transition name).
type TransitionKind = "forward" | "back" | "swap" | "cards"
const PAGE_DEPTH: Record<"start" | "collection" | "archive", number> = { start: 0, archive: 1, collection: 1 }
// Changes to the cards in a collection (add, remove, hide, show) run as one
// smooth transition: the changed card fades and shrinks a little in place
// while the others glide to their new spots. If a dialog has just closed, it
// first finishes fading so it isn't caught in the transition.
const DIALOG_FADE_MS = 190
function animateCards(update: () => void) {
    setTimeout(() => runTransition(update, "cards"), DIALOG_FADE_MS)
}

function runTransition(update: () => void, kind: TransitionKind) {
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
let firstViewShown = false
function showView(view: "start" | "collection" | "archive") {
    const update = () => {
        currentView = view
        if (view === "start" || view === "archive") {
            currentCollection = ""
            printSelectionMode = false
            selectedIndicesForPrint.clear()
        }
        document.getElementById("start-view")!.style.display =
            view === "start" ? "block" : "none"
        document.getElementById("archive-view")!.style.display =
            view === "archive" ? "block" : "none"
        document.getElementById("collection-view")!.style.display =
            view === "collection" ? "block" : "none"

        const topbarNavBtn = document.getElementById(
            "btn-topbar-nav",
        ) as HTMLButtonElement
        if (topbarNavBtn) {
            if (view === "start") {
                topbarNavBtn.style.display = "block"
                topbarNavBtn.textContent = "Archive"
                topbarNavBtn.onclick = () => (window as any).showArchiveView()
            } else {
                // In a collection, the header has its own "Collections" button.
                topbarNavBtn.style.display =
                    view === "collection" ? "none" : "block"
                topbarNavBtn.textContent = "Collections"
                topbarNavBtn.onclick = () => (window as any).showStartView()
            }
        }

        const printTopbarContainer = document.getElementById(
            "btn-print-topbar-container",
        )
        if (printTopbarContainer) {
            printTopbarContainer.style.display =
                view === "collection" ? "block" : "none"
        }

        document.getElementById("bottombar")!.style.display = "flex"

        const barStart = document.getElementById("bottombar-start")
        const barDefault = document.getElementById("bottombar-default")
        const barSelection = document.getElementById("bottombar-selection")

        if (barStart)
            barStart.style.display = view === "start" ? "flex" : "none"
        if (barDefault)
            barDefault.style.display = view === "collection" ? "flex" : "none"
        if (barSelection) barSelection.style.display = "none"

        if (view === "start") renderCollections()
        else if (view === "archive") (window as any).renderArchivedCollections()
        else {
            renderMyCards()
            document.getElementById("main-canvas")?.scrollTo(0, 0)
        }
        updateToggles()
    }

    if (!firstViewShown) {
        // First render after load: no animation.
        firstViewShown = true
        update()
        return
    }
    // Soft lift: the page fades through, rising a little when going deeper
    // and dropping a little when going back (index.html, VIEW TRANSITIONS).
    const from = currentView
    const kind: TransitionKind =
        PAGE_DEPTH[view] > PAGE_DEPTH[from] ? "forward" : PAGE_DEPTH[view] < PAGE_DEPTH[from] ? "back" : "swap"
    runTransition(update, kind)
}

;(window as any).showArchiveView = () => {
    pushHistory({ view: "archive" }, "#archive")
    showView("archive")
}
;(window as any).toggleShowHidden = () => {
    const update = () => {
        showHiddenCards = !showHiddenCards
        renderMyCards()
    }

    runTransition(update, "swap")
}
;(window as any).renderArchivedCollections = () => {
    renderCollectionGrid("archived-collections-grid", archivedCollections, true)
}
;(window as any).togglePrintDropdown = () => {
    const dropdown = document.getElementById("print-dropdown")
    const backdrop = document.getElementById("print-dropdown-backdrop")
    const open = dropdown?.classList.toggle("show")
    backdrop?.classList.toggle("show", !!open)
}

function closePrintDropdown() {
    document.getElementById("print-dropdown")?.classList.remove("show")
    document.getElementById("print-dropdown-backdrop")?.classList.remove("show")
}

document.addEventListener("click", (e) => {
    const btn = document.getElementById("btn-print-main")
    const dropdown = document.getElementById("print-dropdown")
    if (
        btn &&
        dropdown &&
        !btn.contains(e.target as Node) &&
        !dropdown.contains(e.target as Node)
    ) {
        closePrintDropdown()
    }
})
function isCardSelectedForPrint(cardId: string) {
    if (!printSelectionMode) return true
    return selectedIndicesForPrint.has(cardId)
}
function togglePrintSelection(cardId: string) {
    if (selectedIndicesForPrint.has(cardId)) {
        selectedIndicesForPrint.delete(cardId)
    } else {
        selectedIndicesForPrint.add(cardId)
    }
    updatePrintSession()
    updatePrintArea()
}
;(window as any).togglePrintNotes = (val: boolean) => {
    includeNotesInPrint = val
    localStorage.setItem(PREF_KEYS.printNotes, val ? "1" : "0")
    updatePrintArea()
}
;(window as any).toggleCutLines = (val: boolean) => {
    showCutLines = val
    localStorage.setItem(PREF_KEYS.cutLines, val ? "1" : "0")
    updatePrintArea()
}
;(window as any).togglePrintSize = (size: string) => {
    printSize = size as "a6" | "a8"
    localStorage.setItem(PREF_KEYS.printSize, size)
    updatePrintArea()
}
;(window as any).togglePrintOrientation = (orientation: string) => {
    printOrientation = orientation as "portrait" | "landscape"
    localStorage.setItem(PREF_KEYS.printOrientation, orientation)
    updatePrintArea()
}
;(window as any).toggleSettingsModal = () => {
    const modal = document.getElementById("settings-modal")
    if (modal?.classList.contains("open")) {
        closeOverlay("settings-modal")
        popDialogEntry("settings")
    } else {
        openOverlay("settings-modal")
        pushDialogEntry("settings")
        ;(window as any).showSettingsTab("appearance")
    }
}
;(window as any).setTheme = (pref: string) => {
    // Colors live only in index.html under [data-theme="…"].
    if (!THEMES.some((t) => t.id === pref)) pref = "system"
    localStorage.setItem(PREF_KEYS.theme, pref)
    applyTheme()
}
function themePref(): string {
    return localStorage.getItem(PREF_KEYS.theme) || "system"
}
// Applies the saved theme, or `preview` (a theme id) without saving it.
function applyTheme(preview?: string) {
    const root = document.documentElement
    root.dataset.theme = appearanceBoot.resolveTheme(preview ?? themePref())
    const css = getComputedStyle(root)
    document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", css.getPropertyValue("--bar-bg").trim())
    // Printed cards always use light colors: in a dark theme, give the print
    // area and its preview the light theme's colors.
    const dark = css.colorScheme.includes("dark")
    for (const el of [document.getElementById("print-area"), document.getElementById("preview-print")]) {
        if (!el) continue
        if (dark) el.dataset.theme = appearanceBoot.systemThemes.light
        else delete el.dataset.theme
    }
    applyHanziStyle()
    if (!preview) renderThemeSwatches()
}
;(window as any).cycleChineseFont = () => {
    ;(window as any).setHanziStyle(
        effectiveHanziStyle() === "book" ? "clean" : "book",
    )
}
async function downloadPdf(): Promise<void> {
    updatePrintArea()
    const printArea = document.getElementById("print-area")
    if (!printArea) return

    const sheets = Array.from(
        printArea.querySelectorAll<HTMLElement>(".print-sheet"),
    )
    if (sheets.length === 0) {
        alert("No cards to export.")
        return
    }

    const loadingEl = document.getElementById("pdf-loading-overlay")
    if (loadingEl) loadingEl.style.display = "flex"

    try {
        await document.fonts.ready

        // Apply print layout as real computed styles for Snapdom to read
        document.documentElement.classList.add("pdf-rendering")
        // Two rAF ticks so the browser recalculates layout before capture
        await new Promise<void>((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
        )

        const [{ snapdom }, { jsPDF }] = await Promise.all([
            import("@zumer/snapdom"),
            import("jspdf"),
        ])

        const pdf = new jsPDF({
            orientation: "portrait",
            unit: "mm",
            format: "a4",
        })

        for (let i = 0; i < sheets.length; i++) {
            const canvas = await snapdom.toCanvas(sheets[i]!, {
                scale: 2,
                backgroundColor: "#ffffff",
                embedFonts: true,
            })
            if (i > 0) pdf.addPage()
            pdf.addImage(
                canvas.toDataURL("image/jpeg", 0.92),
                "JPEG",
                0,
                0,
                210,
                297,
            )
        }

        const url = pdf.output("bloburl") as unknown as string
        showPdfReadyModal(url)
        stampPrintedCards()
        clearPrintSession()
        printSelectionMode = false
        selectedIndicesForPrint.clear()
    } catch (err) {
        console.error("PDF generation failed:", err)
        alert("PDF generation failed. Please try again.")
    } finally {
        document.documentElement.classList.remove("pdf-rendering")
        if (loadingEl) loadingEl.style.display = "none"
        renderMyCards()
    }
}

// ── PDF Ready Modal ─────────────────────────────────────────────────────────
let pdfReadyBlobUrl: string | null = null

function showPdfReadyModal(url: string): void {
    pdfReadyBlobUrl = url
    const modal = document.getElementById("pdf-ready-modal")
    if (!modal) return
    const ios = isIOS()
    const iosNote = document.getElementById("pdf-ready-ios-note")
    if (iosNote) iosNote.style.display = ios ? "block" : "none"
    const shareBtn = document.getElementById("pdf-ready-share-btn")
    if (shareBtn) shareBtn.style.display = "share" in navigator ? "block" : "none"
    openOverlay("pdf-ready-modal")
}

;(window as any).sharePdfFromModal = async () => {
    if (!pdfReadyBlobUrl) return
    try {
        const response = await fetch(pdfReadyBlobUrl)
        const blob = await response.blob()
        const file = new File([blob], "flashcards.pdf", {
            type: "application/pdf",
        })
        await navigator.share({ files: [file], title: "Chinese Flashcards" })
        ;(window as any).closePdfReadyModal()
    } catch (err) {
        if ((err as Error).name !== "AbortError") console.error(err)
    }
}
;(window as any).closePdfReadyModal = () => {
    closeOverlay("pdf-ready-modal")
    pdfReadyBlobUrl = null
}
;(window as any).openPdfFromModal = () => {
    if (pdfReadyBlobUrl) window.open(pdfReadyBlobUrl, "_blank")
    ;(window as any).closePdfReadyModal()
}
;(window as any).downloadPdfFromModal = () => {
    if (!pdfReadyBlobUrl) return
    const a = document.createElement("a")
    a.href = pdfReadyBlobUrl
    a.download = "flashcards.pdf"
    a.click()
    ;(window as any).closePdfReadyModal()
}
;(window as any).setDropdownMode = (mode: "print" | "pdf") => {
    pdfDownloadMode = mode === "pdf"
    localStorage.setItem(PREF_KEYS.printMode, mode)
    document.getElementById("mode-btn-print")?.setAttribute("aria-pressed", String(mode === "print"))
    document.getElementById("mode-btn-pdf")?.setAttribute("aria-pressed", String(mode === "pdf"))
}

function startPrintSession() {
    const existing = localStorage.getItem(PRINT_SESSION_KEY)
    let startedAt = Date.now()
    if (existing) {
        try {
            const parsed = JSON.parse(existing)
            if (Date.now() - parsed.startedAt < PRINT_SESSION_TTL)
                startedAt = parsed.startedAt
        } catch {}
    }
    localStorage.setItem(
        PRINT_SESSION_KEY,
        JSON.stringify({
            selectedCardIds: [...selectedIndicesForPrint],
            startedAt,
        }),
    )
}

function updatePrintSession() {
    const raw = localStorage.getItem(PRINT_SESSION_KEY)
    if (!raw) return
    try {
        const { startedAt } = JSON.parse(raw)
        localStorage.setItem(
            PRINT_SESSION_KEY,
            JSON.stringify({
                selectedCardIds: [...selectedIndicesForPrint],
                startedAt,
            }),
        )
    } catch {}
}

function loadPrintSession(): string[] | null {
    const raw = localStorage.getItem(PRINT_SESSION_KEY)
    if (!raw) return null
    try {
        const { selectedCardIds, startedAt } = JSON.parse(raw)
        if (Date.now() - startedAt < PRINT_SESSION_TTL)
            return selectedCardIds as string[]
    } catch {}
    localStorage.removeItem(PRINT_SESSION_KEY)
    return null
}

function clearPrintSession() {
    localStorage.removeItem(PRINT_SESSION_KEY)
}

function stampPrintedCards() {
    const now = Date.now()
    const cards = getMyCards()
    let changed = false
    cards.forEach((card) => {
        if (selectedIndicesForPrint.has(card.id)) {
            card.lastPrintedAt = now
            changed = true
        }
    })
    if (changed) saveState()
}

;(window as any).setPrintSelection = (mode: "new" | "manual" | "all") => {
    const myCards = getMyCards()
    closePrintDropdown()

    // iOS always uses PDF regardless of toggle
    if (isIOS()) pdfDownloadMode = true

    if (mode === "all") {
        printSelectionMode = false
        myCards.forEach((c: any) => selectedIndicesForPrint.add(c.id))
        if (pdfDownloadMode) {
            downloadPdf()
        } else {
            renderMyCards()
            window.print()
            stampPrintedCards()
            selectedIndicesForPrint.clear()
        }
    } else {
        printSelectionMode = true
        selectedIndicesForPrint.clear()
        const savedSession = loadPrintSession()
        if (savedSession) {
            const validIds = new Set(myCards.map((c: any) => c.id))
            savedSession
                .filter((id) => validIds.has(id))
                .forEach((id) => selectedIndicesForPrint.add(id))
        } else if (mode === "new") {
            const cutoff = Date.now() - PRINT_SESSION_TTL
            myCards.forEach((c: any) => {
                if (!c.lastPrintedAt || c.lastPrintedAt >= cutoff) {
                    selectedIndicesForPrint.add(c.id)
                }
            })
        }
        startPrintSession()
        const confirmBtn = document.getElementById("btn-confirm-print")
        if (confirmBtn) {
            confirmBtn.textContent = pdfDownloadMode
                ? "Download PDF"
                : "Print Selection"
        }
        renderMyCards()
    }
}
;(window as any).cancelPrintSelection = () => {
    clearPrintSession()
    printSelectionMode = false
    selectedIndicesForPrint.clear()
    renderMyCards()
}
;(window as any).confirmPrintSelection = () => {
    if (selectedIndicesForPrint.size === 0) {
        alert("Please select at least one card to print.")
        return
    }
    if (pdfDownloadMode) {
        downloadPdf()
    } else {
        window.print()
        stampPrintedCards()
        clearPrintSession()
        printSelectionMode = false
        selectedIndicesForPrint.clear()
        renderMyCards()
    }
}

// ── Viewport ────────────────────────────────────────────────────────────────
// Dialogs become full-screen sheets when the visible area is short (phone in
// landscape, or an on-screen keyboard covering part of the screen) or narrow.
// visualViewport is used because on iOS the keyboard does not change the
// layout viewport, so CSS media queries cannot see it.
const VIEWPORT_SHORT_PX = 520
const VIEWPORT_NARROW_PX = 600
function trackViewport() {
    const root = document.documentElement
    const update = () => {
        const vv = window.visualViewport
        const h = vv ? vv.height : window.innerHeight
        const w = vv ? vv.width : window.innerWidth
        root.style.setProperty("--vvh", `${h}px`)
        root.style.setProperty("--vv-top", `${vv ? vv.offsetTop : 0}px`)
        root.dataset.vp = h < VIEWPORT_SHORT_PX ? "short" : w < VIEWPORT_NARROW_PX ? "narrow" : "wide"
        updateSearchMore()
        if (document.getElementById("settings-modal")?.classList.contains("open")) fitPreviewFrames()
    }
    update()
    window.visualViewport?.addEventListener("resize", update)
    window.visualViewport?.addEventListener("scroll", update)
    window.addEventListener("resize", update)
}

// ── Appearance ──────────────────────────────────────────────────────────────

// Background texture: a grayscale grain from one SVG template; "strength" is its opacity.
const TEXTURES = { off: 0, subtle: 0.07, strong: 0.14 } as const
type Texture = keyof typeof TEXTURES
function texturePref(): Texture {
    const v = localStorage.getItem(PREF_KEYS.texture) as Texture | null
    return v && v in TEXTURES ? v : "subtle"
}
function applyTexture() {
    const pref = texturePref()
    const root = document.documentElement
    const opacity = TEXTURES[pref]
    if (!opacity) root.style.setProperty("--paper-texture", "none")
    else {
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`
        root.style.setProperty("--paper-texture", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`)
    }
    for (const t of Object.keys(TEXTURES))
        document.getElementById(`texture-${t}`)?.setAttribute("aria-pressed", String(t === pref))
}
;(window as any).setTexture = (t: Texture) => {
    localStorage.setItem(PREF_KEYS.texture, t)
    applyTexture()
}

type SizeTarget = "screen" | "print" // "print" covers both printing and PDF
type SizeField = "hanzi" | "pinyin" | "english" | "notes"
const SIZE_FIELDS: SizeField[] = ["hanzi", "pinyin", "english", "notes"]
const defaultSizes = (): Record<SizeTarget, Record<SizeField, number>> => ({
    screen: { hanzi: 100, pinyin: 100, english: 100, notes: 100 },
    print: { hanzi: 100, pinyin: 100, english: 100, notes: 100 },
})
function loadSizes() {
    const sizes = defaultSizes()
    try {
        const saved = JSON.parse(localStorage.getItem(PREF_KEYS.textSizes) || "{}")
        for (const t of ["screen", "print"] as SizeTarget[])
            for (const f of SIZE_FIELDS) {
                const v = Number(saved?.[t]?.[f])
                if (v >= 50 && v <= 200) sizes[t][f] = v
            }
    } catch {}
    return sizes
}
let textSizes = loadSizes()
let sizeTarget: SizeTarget = "screen"

// Sizes are percentages in one object (textSizes). Screen sizes go on :root as
// --ui-*; printed and PDF cards read --p-*, set on #print-area and its preview.
function setPrintSizeVars(el: HTMLElement | null) {
    if (!el) return
    for (const f of SIZE_FIELDS) el.style.setProperty(`--p-${f}`, String(textSizes.print[f] / 100))
}
function applyTextSizes() {
    const root = document.documentElement
    for (const f of SIZE_FIELDS) root.style.setProperty(`--ui-${f}`, String(textSizes.screen[f] / 100))
    setPrintSizeVars(document.getElementById("print-area"))
    setPrintSizeVars(document.getElementById("preview-print"))
}

// Theme ids and names. Each id has a [data-theme="id"] block in index.html
// (scripts/build.ts checks this); swatches show that block's --bg.
const THEMES: { id: string; name: string }[] = [
    { id: "system", name: "Automatic" },
    { id: "linen", name: "Linen" },
    { id: "linen-dark", name: "Linen Dark" },
    { id: "slate", name: "Slate" },
    { id: "moss", name: "Moss" },
    { id: "night-blue", name: "Night Blue" },
    { id: "aged-paper", name: "Aged Paper" },
    { id: "antique", name: "Antique" },
    { id: "warm-sepia", name: "Warm Sepia" },
]

// Theme dropdown (index.html: #theme-button, #theme-list). Hovering or
// arrowing onto a theme applies it to the whole app as a preview; choosing
// keeps it; closing without choosing returns to the saved theme.
function themeChip(id: string) {
    const { light, dark } = appearanceBoot.systemThemes
    return id === "system"
        ? `<i class="theme-chip"><b data-theme="${light}"></b><b data-theme="${dark}"></b></i>`
        : `<i class="theme-chip" data-theme="${id}"></i>`
}
function renderThemeSwatches() {
    const button = document.getElementById("theme-button")
    const list = document.getElementById("theme-list")
    if (!button || !list) return
    const current = themePref()
    const t = THEMES.find((x) => x.id === current) ?? THEMES[0]!
    button.innerHTML = `${themeChip(t.id)}<span>${t.name}</span>`
    list.innerHTML = THEMES.map(
        (x) =>
            `<li id="theme-opt-${x.id}" class="theme-option" role="option" data-theme-id="${x.id}" aria-selected="${x.id === current}">${themeChip(x.id)}${x.name}</li>`,
    ).join("")
}
function setupThemePicker() {
    const button = document.getElementById("theme-button")!
    const list = document.getElementById("theme-list")!
    const options = () => [...list.querySelectorAll<HTMLElement>(".theme-option")]
    let activeIndex = -1
    const isOpen = () => !list.hidden

    const highlight = (i: number, preview = true) => {
        const opts = options()
        activeIndex = Math.max(0, Math.min(opts.length - 1, i))
        opts.forEach((o, k) => o.classList.toggle("is-active", k === activeIndex))
        const o = opts[activeIndex]
        if (!o) return
        list.setAttribute("aria-activedescendant", o.id)
        o.scrollIntoView({ block: "nearest" })
        if (preview) applyTheme(o.dataset.themeId)
    }
    const open = () => {
        list.hidden = false
        button.setAttribute("aria-expanded", "true")
        highlight(THEMES.findIndex((x) => x.id === themePref()), false)
        list.focus()
    }
    const close = (choice?: string) => {
        if (!isOpen()) return
        list.hidden = true
        button.setAttribute("aria-expanded", "false")
        if (choice) (window as any).setTheme(choice)
        else applyTheme() // back to the saved theme
        button.focus()
    }

    button.addEventListener("click", () => (isOpen() ? close() : open()))
    // Follow the pointer only when it really moves: scrolling the list under
    // a resting pointer must not switch the preview.
    let lastPointer = ""
    list.addEventListener("pointermove", (e) => {
        const at = `${e.clientX},${e.clientY}`
        if (at === lastPointer) return
        lastPointer = at
        const o = (e.target as HTMLElement).closest<HTMLElement>(".theme-option")
        if (o && options().indexOf(o) !== activeIndex) highlight(options().indexOf(o))
    })
    list.addEventListener("mouseleave", () => {
        lastPointer = ""
        // Back to the saved theme, highlighted as such.
        highlight(THEMES.findIndex((x) => x.id === themePref()), false)
        applyTheme()
    })
    list.addEventListener("click", (e) => {
        const o = (e.target as HTMLElement).closest<HTMLElement>(".theme-option")
        if (o) close(o.dataset.themeId)
    })
    list.addEventListener("keydown", (e) => {
        const last = options().length - 1
        const keys: Record<string, () => void> = {
            ArrowDown: () => highlight(activeIndex + 1),
            ArrowUp: () => highlight(activeIndex - 1),
            Home: () => highlight(0),
            End: () => highlight(last),
            Enter: () => close(options()[activeIndex]?.dataset.themeId),
            " ": () => close(options()[activeIndex]?.dataset.themeId),
            Escape: () => close(),
        }
        const run = keys[e.key]
        if (run) {
            e.preventDefault()
            // Escape here closes the list, not the Settings dialog.
            e.stopPropagation()
            run()
        } else if (e.key === "Tab") close()
    })
    document.addEventListener("pointerdown", (e) => {
        if (isOpen() && !(e.target as HTMLElement).closest(".theme-picker")) close()
    })
}

// Hanzi style: "clean" (sans, the default) or "book" (Song). The typefaces
// themselves are defined once in index.html (--hanzi-clean, --hanzi-book).
type HanziStyle = "clean" | "book"
function effectiveHanziStyle(): HanziStyle {
    // "song" is how earlier versions stored Book; anything else means Clean.
    const v = localStorage.getItem(PREF_KEYS.hanzi)
    return v === "book" || v === "song" ? "book" : "clean"
}
function applyHanziStyle() {
    const style = effectiveHanziStyle()
    // The print area and preview may carry their own data-theme, so set it there too.
    for (const el of [document.documentElement, document.getElementById("print-area"), document.getElementById("preview-print")]) {
        if (!el) continue
        if (style === "book") el.style.setProperty("--font-chinese", "var(--hanzi-book)")
        else el.style.removeProperty("--font-chinese")
    }
    document.getElementById("hanzi-clean")?.setAttribute("aria-pressed", String(style === "clean"))
    document.getElementById("hanzi-book")?.setAttribute("aria-pressed", String(style === "book"))
}
;(window as any).setHanziStyle = (style: HanziStyle) => {
    localStorage.setItem(PREF_KEYS.hanzi, style)
    applyHanziStyle()
    updateToggles()
}

function englishLayout(): "list" | "inline" {
    return localStorage.getItem(PREF_KEYS.english) === "inline" ? "inline" : "list"
}
function applyEnglishLayout() {
    const layout = englishLayout()
    document.documentElement.dataset.english = layout
    document.getElementById("english-list")?.setAttribute("aria-pressed", String(layout === "list"))
    document.getElementById("english-inline")?.setAttribute("aria-pressed", String(layout === "inline"))
}
;(window as any).setEnglishLayout = (layout: "list" | "inline") => {
    localStorage.setItem(PREF_KEYS.english, layout)
    applyEnglishLayout()
    renderAppearancePreviews()
}

function updateSizeControls() {
    document.querySelectorAll<HTMLButtonElement>("[data-size-target]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.sizeTarget === sizeTarget)),
    )
    for (const f of SIZE_FIELDS) {
        const input = document.getElementById(`size-${f}`) as HTMLInputElement | null
        const out = document.getElementById(`size-${f}-out`)
        if (input) input.value = String(textSizes[sizeTarget][f])
        if (out) out.textContent = `${textSizes[sizeTarget][f]}%`
    }
    setPrintSizeVars(document.getElementById("preview-print"))
    const sizeLabel = document.getElementById("ap-size-label")
    if (sizeLabel) sizeLabel.textContent = sizeTarget === "screen" ? "Text size on screen" : "Text size for print and PDF"
    const cap = document.getElementById("preview-print-caption")
    if (cap) cap.textContent = `Print and PDF: ${printSizeText(printSize)} (front and back)`
    document.querySelectorAll<HTMLElement>(".ap-preview").forEach((p) =>
        p.classList.toggle(
            "is-active",
            (p.dataset.preview === "screen") === (sizeTarget === "screen"),
        ),
    )
}
;(window as any).setSizeTarget = (t: SizeTarget) => {
    sizeTarget = t
    updateSizeControls()
    fitPreviewFrames() // on small screens only the selected preview shows
}
;(window as any).setTextSize = (field: SizeField, value: string) => {
    textSizes[sizeTarget][field] = Number(value)
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    fitPreviewFrames()
}
;(window as any).resetTextSizes = () => {
    textSizes[sizeTarget] = defaultSizes()[sizeTarget]
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    fitPreviewFrames()
}

function previewCard(): any {
    const fromCollection = getMyCards().find((c: any) => !c.hidden)
    const anyCard = Object.values(collections)
        .flatMap((col) => col.cards)
        .find((c: any) => !c.hidden)
    return (
        fromCollection ||
        anyCard || { id: "preview", simp: "你好", pinyin: "nǐ hǎo", english: "hello; hi", hsk: 1, notes: "Most common greeting" }
    )
}

// Previews are drawn at full size and scaled down so the screen card and the
// printed front and back fit side by side in the dialog.
const SCREEN_PREVIEW_SCALE = 0.5 // at most
function renderAppearancePreviews() {
    const card = previewCard()
    const screen = document.getElementById("preview-screen")
    if (screen) {
        screen.innerHTML = `<span class="ap-scale">${cardHtml(card, "both", { preview: true })}</span>`
    }
    const print = document.getElementById("preview-print")
    if (print) {
        const isA8 = printSize === "a8"
        const layout = isA8 ? "a8-layout" : ""
        const orient = printOrientation === "landscape" ? "landscape-orientation" : ""
        const side = (s: "front" | "back") =>
            `<span class="pp-card"><span class="ap-scale"><div class="print-${s} ${layout} ${orient}"><div class="print-card-outer">${cardHtml(card, s, { preview: true })}</div></div></span></span>`
        print.innerHTML = `<span class="pp-pair">${side("front")}${side("back")}</span>`
    }
    fitPreviewFrames()
}
function fitPreviewFrames() {
    const screen = document.getElementById("preview-screen")
    const inner = screen?.querySelector<HTMLElement>(".ap-scale")
    const stage = document.querySelector<HTMLElement>(".ap-stage")
    if (!screen || !inner || !stage) return
    const pxPerMm = 96 / 25.4
    const pw = PRINT_SIZES[printSize].widthMm * pxPerMm
    const ph = PRINT_SIZES[printSize].heightMm * pxPerMm
    const sw = inner.offsetWidth
    const sh = inner.offsetHeight
    const room = stage.clientWidth - 32 /* stage padding */ - 34 /* gaps and frame padding */
    if (room <= 0 || sw === 0) return // dialog not visible yet
    // Print cards are drawn as tall as the screen card: width per print card = sh * pw / ph.
    const printPairWidth = 2 * sh * (pw / ph) + 10
    const vp = document.documentElement.dataset.vp
    const single = vp === "narrow" || vp === "short" // only the selected preview shows
    const maxH = vp === "short" ? 220 : 340 // keep the controls reachable
    let scale: number
    if (!single) scale = Math.min(SCREEN_PREVIEW_SCALE, room / (sw + printPairWidth))
    else if (sizeTarget === "screen") scale = Math.min(room / sw, maxH / sh)
    else scale = Math.min(room / printPairWidth, maxH / sh)
    inner.style.transform = `scale(${scale})`
    screen.style.width = `${sw * scale}px`
    screen.style.height = `${sh * scale}px`
    const printScale = (sh * scale) / ph
    document.querySelectorAll<HTMLElement>("#preview-print .pp-card").forEach((c) => {
        c.style.width = `${pw * printScale}px`
        c.style.height = `${ph * printScale}px`
        const s = c.querySelector<HTMLElement>(".ap-scale")
        if (s) s.style.transform = `scale(${printScale})`
    })
}

;(window as any).showSettingsTab = (tab: "appearance" | "backup") => {
    const isAppearance = tab === "appearance"
    document.getElementById("settings-tab-appearance")?.setAttribute("aria-selected", String(isAppearance))
    document.getElementById("settings-tab-backup")?.setAttribute("aria-selected", String(!isAppearance))
    const a = document.getElementById("settings-appearance")
    const b = document.getElementById("settings-backup")
    if (a) a.hidden = !isAppearance
    if (b) b.hidden = isAppearance
    if (isAppearance) {
        applyTexture()
        renderThemeSwatches()
        applyHanziStyle()
        applyEnglishLayout()
        renderAppearancePreviews()
        updateSizeControls()
    } else {
        updateStorageStatus()
    }
}

// ── Backup (export / import) ────────────────────────────────────────────────

async function updateStorageStatus() {
    const el = document.getElementById("storage-status")
    if (!el) return
    const persisted = await storage.isPersisted()
    const where =
        storage.getBackend() === "indexeddb"
            ? "Cards are saved in this browser (IndexedDB)."
            : "Cards are saved in this browser (localStorage)."
    el.textContent = persisted
        ? `${where} The browser has agreed not to clear them automatically.`
        : `${where} The browser may clear them when disk space runs low, so export a backup now and then.`
}

;(window as any).exportBackup = async () => {
    const json = storage.buildBackup({
        collections,
        archivedCollections,
        currentCollection,
    })
    const date = new Date().toISOString().slice(0, 10)
    const filename = `chinese-cards-backup-${date}.json`
    const file = new File([json], filename, { type: "application/json" })

    if (isIOS() && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: "Chinese Cards backup" })
            return
        } catch (err) {
            if ((err as Error).name === "AbortError") return
            console.error(err)
        }
    }
    const url = URL.createObjectURL(file)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

;(window as any).chooseBackupFile = () => {
    const input = document.getElementById(
        "backup-file-input",
    ) as HTMLInputElement | null
    if (!input) return
    input.value = ""
    input.click()
}

;(window as any).importBackupFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    let incoming: storage.AppState
    let dropped = 0
    try {
        const parsed = storage.parseBackup(await file.text())
        incoming = parsed.state
        dropped = parsed.dropped
    } catch (err) {
        console.error(err)
        alert(
            /^This (file|backup)/.test((err as Error).message)
                ? (err as Error).message
                : "This file could not be read as a backup.",
        )
        return
    }
    const target: storage.AppState = {
        collections,
        archivedCollections,
        currentCollection,
    }
    const count = storage.mergeInto(target, incoming)
    if (count === 0) {
        alert("The backup has no collections in it.")
        return
    }
    ensureIds()
    saveState()
    showView(currentView === "archive" ? "archive" : "start")
    alert(
        `Imported ${count} collection${count === 1 ? "" : "s"}. Existing collections were kept; any with the same name were imported with "(imported)" added.` +
            (dropped ? ` ${dropped} card${dropped === 1 ? " was" : "s were"} left out because they had no characters.` : ""),
    )
}

document.addEventListener("DOMContentLoaded", () => {
    init().catch((err) => {
        console.error("Startup failed:", err)
        alert("Chinese Cards could not load your saved cards. Please reload.")
    })
})
