import entries from "chinese-lexicon/dictionary"
import { getStatistics } from "chinese-lexicon/statistics"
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
let collections: Record<string, Collection> = {}
let archivedCollections: Record<string, Collection> = {}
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

function uiSelect(
    options: { value: string; label: string }[],
    selectedValue: string,
    id = "",
    onchange = "",
    extraStyle = "",
) {
    const optsHtml = options
        .map(
            (o) =>
                `<option value="${o.value}" ${o.value === selectedValue ? "selected" : ""}>${esc(o.label)}</option>`,
        )
        .join("")
    return `<select ${id ? `id="${id}"` : ""} class="ui-input" onchange="${onchange}" style="${extraStyle}">${optsHtml}</select>`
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

function cardHtml(
    c: any,
    isDictionary: boolean,
    index?: number,
    side: "front" | "back" | "both" = "both",
) {
    const cardId = c.id || ""
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}')" title="Add">＋</button>`
        : `<!-- <button class="card-action-btn card-delete" onclick="window.removeCard('${cardId}')" title="Remove">✕</button> -->`

    const editButton =
        !isDictionary && (side === "both" || side === "front")
            ? `<!-- <button class="card-edit-btn" onclick="window.openEditModal('${cardId}')" title="Edit">✎</button> -->`
            : ""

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
        const isSelected =
            (window as any).isCardSelectedForPrint &&
            (window as any).isCardSelectedForPrint(cardId)
        const checkboxMode = printSelectionMode

        const isHidden = !!c.hidden
        return `
        <div class="card-wrapper mode-both ${isHidden ? "card-hidden" : ""}" data-id="${cardId}" style="${isHidden && !showHiddenCards ? "display:none" : ""}; view-transition-name: card-${cardId}">
            <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
                <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} onchange="window.togglePrintSelection('${cardId}')">
            </div>
            <div class="card ui-card-combined" onclick="${checkboxMode ? "" : `window.openEditModal('${cardId}')`}" style="${checkboxMode ? "" : "cursor: pointer;"} ${isHidden ? "opacity: 0.5;" : ""}">
                ${isHidden && showHiddenCards ? `<div class="card-hide-status-icon" style="position: absolute; top: 10px; left: 10px; z-index: 5; color: var(--secondary); background: var(--card-bg); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 4px var(--shadow);">${ICON_EYE_OFF}</div>` : ""}
                <div class="hsk-badge">HSK ${c.hsk || "?"}</div>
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
                ${checkboxMode ? "" : actionButton}
                ${checkboxMode ? "" : editButton}
            </div>
        </div>`
    }
}

// Logic
function renderDictionary() {
    const list = document.getElementById("dictionary-list")
    const banner = document.getElementById("search-banner-container")
    const scrollContainer = document.getElementById("modal-body-scroll")
    const loading = document.getElementById("search-loading")
    if (!list) return

    const latinRegex = /[a-zA-Z]/
    let filtered: any[] = []

    if (searchTerm.trim()) {
        if (loading) loading.classList.add("show")
        // Small delay to allow spinner to show
        setTimeout(() => {
            filtered = search(searchTerm, entries, 100).filter((e) => {
                if (latinRegex.test(e.simp)) return false
                const stats = getStatistics(e)
                if (!stats || stats.hskLevel > 6) return false
                if (currentFilterHsk === "all") return true
                return stats.hskLevel === currentFilterHsk
            })
            if (banner)
                banner.innerHTML = `<div class="search-banner">${filtered.length} Search Results found for "${esc(searchTerm)}" in HSK ${currentFilterHsk}</div>`
            if (loading) loading.classList.remove("show")
            renderDictionaryItems(filtered)
        }, 300)
    } else {
        if (banner) banner.innerHTML = ""
        if (loading) loading.classList.remove("show")
        list.innerHTML = `
            <div style="padding: 40px 20px; text-align: center; color: var(--label); opacity: 0.8;">
                <div style="font-family: var(--font-head); font-size: 2rem; font-weight: 800; margin-bottom: 10px;">Type to Search</div>
                <p style="font-size: 1.1rem;">Find HSK characters to add them to your collection.</p>
            </div>
        `
        return
    }

    if (scrollContainer) scrollContainer.scrollTop = 0
}

function renderDictionaryItems(filtered: any[]) {
    const list = document.getElementById("dictionary-list")
    if (!list) return

    list.innerHTML = filtered
        .map((e) => {
            const stats = getStatistics(e)
            const alreadyInCollection = getMyCards().some(
                (x) => x.simp === e.simp && x.pinyin === e.pinyin,
            )
            const inStaged = stagedCards.some(
                (x) => x.simp === e.simp && x.pinyin === e.pinyin,
            )

            // Show up to 5 definitions
            const defsToShow = e.definitions.slice(0, 5)
            const hasMore = e.definitions.length > 5
            let defsHtml = `<ul class="definition-list">${defsToShow.map((d: string) => `<li class="definition-item">${esc(d)}</li>`).join("")}`
            if (hasMore) {
                defsHtml += `<li class="definition-item" style="opacity: 0.5;">...</li>`
            }
            defsHtml += `</ul>`

            return `
        <div class="dict-item ${inStaged ? "in-collection" : ""}" onclick="window.toggleCard('${esc(e.simp)}', this)">
            <div class="dict-item-char" style="--char-count: ${e.simp.length}">${esc(e.simp)}</div>
            <div class="dict-item-details">
                <div class="dict-item-already" style="font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--secondary); font-weight: 700; margin-bottom: 2px; display: ${alreadyInCollection ? "block" : "none"};">Already in collection</div>
                <div class="dict-item-pinyin">${esc(e.pinyin)}</div>
                <div class="dict-item-english">${defsHtml}</div>
            </div>
            <div class="dict-item-hsk">HSK ${stats?.hskLevel || "?"}</div>
            <div class="dict-item-add">${inStaged ? "－" : "＋"}</div>
        </div>`
        })
        .join("")
}

function renderCollectionGrid(
    containerId: string,
    map: Record<string, Collection>,
    isArchive: boolean,
) {
    const grid = document.getElementById(containerId)
    if (!grid) return

    const keys = Object.keys(map).sort((a, b) => {
        const timeA = map[a].createdAt || 0
        const timeB = map[b].createdAt || 0
        if (timeA !== timeB) return timeB - timeA
        return a.localeCompare(b)
    })

    if (collectionListView) {
        grid.innerHTML = collectionListHtml(keys, map, isArchive)
        return
    }

    let html = keys
        .map((k) => {
            const total = map[k].cards.length
            const hidden = map[k].cards.filter((c) => c.hidden).length
            let countStr =
                hidden > 0
                    ? `${total} cards (${hidden} hidden)`
                    : `${total} cards`

            if (isArchive) {
                countStr = `${total} archived Cards`
            }

            const onClick = isArchive
                ? `window.openArchivedCollectionOptions('${esc(k)}')`
                : `window.openCollection('${esc(k)}', this)`

            return `
            <div class="collection-card" onclick="${onClick}">
                <div class="collection-card-title">${esc(k)}</div>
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
            const open = isArchive
                ? `window.openArchivedCollectionOptions('${esc(k)}')`
                : `window.openCollection('${esc(k)}', this)`
            return `<div class="list-row coll-row" role="button" tabindex="0" onclick="${open}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
                <div class="coll-name">${esc(k)}</div>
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
    const cardId = c.id || ""
    const isHidden = !!c.hidden
    const isSelected =
        (window as any).isCardSelectedForPrint &&
        (window as any).isCardSelectedForPrint(cardId)
    const checkboxMode = printSelectionMode
    const open = checkboxMode ? "" : `window.openEditModal('${cardId}')`
    return `
    <div class="list-row cl-row${isHidden ? " card-hidden" : ""}${checkboxMode ? " in-selection" : ""}"
         data-id="${cardId}" ${checkboxMode ? "" : `role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${open}}"`}
         style="${isHidden && !showHiddenCards ? "display:none;" : ""}"
         onclick="${open}">
        <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
            <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} onclick="event.stopPropagation()" onchange="window.togglePrintSelection('${cardId}')" aria-label="Select ${esc(c.simp)} for printing">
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
    collectionListView = mode === "list"
    syncViewSwitch()
    rerenderCurrentView()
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
            myCards.map((c, idx) => cardHtml(c, false, idx)).join("") +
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
                ? `<div class="print-card-outer">${cardHtml(c, false, startIdx + j, "front")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"

        // Back sheet (mirrored for duplex printing)
        html += `<div class="print-sheet print-back ${layoutClass} ${orientationClass} ${showCutLines ? "show-cut-lines" : ""}">${cutLines}`
        for (const offset of mirroredOffsets) {
            const c = padded[startIdx + offset]
            html += c
                ? `<div class="print-card-outer">${cardHtml(c, false, startIdx + offset, "back")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"
    }
    printArea.innerHTML = html
}

// App lifecycle
async function init() {
    applyTheme()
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
        .addEventListener?.("change", applyTheme)
    applyHanziStyle()

    const loaded = await storage.loadState()
    collections = loaded.collections
    archivedCollections = loaded.archivedCollections
    storage.requestPersistence().then(() => updateStorageStatus())

    const hash = window.location.hash
    if (hash.startsWith("#collection=")) {
        const name = decodeURIComponent(hash.substring(12))
        if (collections[name]) {
            currentCollection = name
            showView("collection")
        } else {
            showView("start")
        }
    } else {
        showView("start")
    }

    window.addEventListener("popstate", (event) => {
        // Close all modals first
        document
            .querySelectorAll(".overlay.open")
            .forEach((el) => el.classList.remove("open"))

        if (event.state && event.state.view) {
            if (event.state.view === "collection") {
                currentCollection = event.state.name
                showView("collection")
            } else if (event.state.view === "archive") {
                showView("archive")
            } else {
                showView("start")
            }
        } else {
            const h = window.location.hash
            if (h.startsWith("#collection=")) {
                currentCollection = decodeURIComponent(h.substring(12))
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
                full
                    ? "Your cards could not be saved because storage is full. Export a backup from Settings, then free up disk space."
                    : "Your latest changes could not be saved. Export a backup from Settings to keep a copy.",
            )
        })
}

function setupEventListeners() {
    const si = document.getElementById("search-input-modal") as HTMLInputElement
    if (si) {
        let db: any
        si.addEventListener("input", (e) => {
            clearTimeout(db)
            db = setTimeout(() => {
                searchTerm = (e.target as HTMLInputElement).value
                renderDictionary()
            }, 300)
        })
    }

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
        const pinyin = el.querySelector(".dict-item-pinyin")?.textContent
        clickedEntry = entries.find(
            (x) => x.simp === simp && x.pinyin === pinyin,
        )
    }
    if (!clickedEntry) clickedEntry = entries.find((x) => x.simp === simp)

    const idx = stagedCards.findIndex(
        (x) => x.simp === clickedEntry.simp && x.pinyin === clickedEntry.pinyin,
    )

    if (idx !== -1) {
        stagedCards.splice(idx, 1)
        if (el) {
            el.classList.remove("in-collection")
            const addIcon = el.querySelector(".dict-item-add")
            if (addIcon) addIcon.textContent = "＋"
        }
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

            if (el) {
                el.classList.add("in-collection")
                el.classList.add("animate-pop")
                setTimeout(() => el.classList.remove("animate-pop"), 300)
                const addIcon = el.querySelector(".dict-item-add")
                if (addIcon) addIcon.textContent = "－"
            }
        }
    }
}
;(window as any).addCard = (simp: string) => (window as any).toggleCard(simp)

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
        if (currentCollection && collections[currentCollection]) {
            const cards = collections[currentCollection].cards
            const idx = cards.findIndex((c) => c.id === cardId)
            if (idx !== -1) {
                window.closeEditModal()
                const el = document.querySelector(
                    `.card-wrapper[data-id="${cardId}"]`,
                )

                const executeRemoval = () => {
                    const update = () => {
                        cards.splice(idx, 1)
                        collections[currentCollection].lastModified = Date.now()
                        saveState()
                        renderMyCards()
                    }

                    if ((document as any).startViewTransition) {
                        ;(document as any).startViewTransition(update)
                    } else {
                        update()
                    }
                }

                if (el) {
                    setTimeout(() => {
                        el.classList.add("card-deleting")
                        setTimeout(executeRemoval, 500)
                    }, 200)
                } else {
                    executeRemoval()
                }
            }
        }
    }

    document.getElementById("shared-confirm-modal")?.classList.add("open")
}
;(window as any).closeConfirmModal = () => {
    document.getElementById("shared-confirm-modal")?.classList.remove("open")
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
    document.getElementById("collection-name-modal")?.classList.add("open")
    history.pushState({ modal: "collection" }, "", "#new-collection")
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
    document.getElementById("collection-name-modal")?.classList.add("open")
    history.pushState(
        { modal: "collection", rename: oldName },
        "",
        `#rename-collection-${encodeURIComponent(oldName)}`,
    )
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
        collections[newName].lastModified = Date.now()
        collections[newName].createdAt = Date.now()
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
    document.getElementById("shared-confirm-modal")?.classList.add("open")
}
;(window as any).editCurrentCollection = () => {
    if (currentCollection) {
        ;(window as any).renameCollection(currentCollection)
    }
}
;(window as any).closeCollectionNameModal = () => {
    document.getElementById("collection-name-modal")?.classList.remove("open")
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
                if (collections[name]) {
                    alert("A collection with that name already exists.")
                    return
                }
                collections[name] = collections[selectedCollectionName]
                collections[name].lastModified = Date.now()
                delete collections[selectedCollectionName]
                if (currentCollection === selectedCollectionName)
                    currentCollection = name
                saveState()
                renderCollections()
                if (currentView === "collection") renderMyCards()
            }
        } else {
            if (!collections[name]) {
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

let collectionNamePendingDelete: string | null = null

;(window as any).archiveCollection = (name: string) => {
    if (collections[name]) {
        archivedCollections[name] = collections[name]
        archivedCollections[name].lastModified = Date.now()
        delete collections[name]
        if (currentCollection === name) currentCollection = ""
        saveState()
        ;(window as any).showStartView()
    }
}
;(window as any).restoreCollection = (name: string) => {
    if (archivedCollections[name]) {
        collections[name] = archivedCollections[name]
        collections[name].lastModified = Date.now()
        delete archivedCollections[name]
        saveState()
        ;(window as any).showArchiveView()
    }
}
;(window as any).openArchivedCollectionOptions = (name: string) => {
    selectedCollectionName = name
    const label = document.getElementById("archived-col-name-label")
    if (label) label.textContent = name
    document
        .getElementById("archived-collection-options-modal")
        ?.classList.add("open")
}
;(window as any).closeArchivedOptionsModal = () => {
    document
        .getElementById("archived-collection-options-modal")
        ?.classList.remove("open")
    selectedCollectionName = null
}
;(window as any).deleteArchivedCollection = (name: string) => {
    collectionNamePendingDelete = name
    const label = document.getElementById("delete-col-name")
    if (label) label.textContent = name
    document.getElementById("delete-collection-modal")?.classList.add("open")
}
;(window as any).deleteCollection = (name: string) => {
    collectionNamePendingDelete = name
    const label = document.getElementById("delete-col-name")
    if (label) label.textContent = name
    document.getElementById("delete-collection-modal")?.classList.add("open")
}
;(window as any).closeDeleteCollectionModal = () => {
    document.getElementById("delete-collection-modal")?.classList.remove("open")
}

document
    .getElementById("btn-confirm-delete-col")
    ?.addEventListener("click", () => {
        if (collectionNamePendingDelete) {
            if (collections[collectionNamePendingDelete]) {
                delete collections[collectionNamePendingDelete]
            } else if (archivedCollections[collectionNamePendingDelete]) {
                delete archivedCollections[collectionNamePendingDelete]
            }

            if (currentCollection === collectionNamePendingDelete) {
                currentCollection = ""
                ;(window as any).showStartView()
            }
            saveState()
            if (currentView === "start") renderCollections()
            else if (currentView === "archive")
                (window as any).renderArchivedCollections()
            window.closeDeleteCollectionModal()
            window.closeCollectionNameModal()
            document
                .getElementById("archived-collection-options-modal")
                ?.classList.remove("open")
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
    document
        .getElementById("archive-collection-modal")
        ?.classList.remove("open")
}

document
    .getElementById("btn-archive-collection-from-modal")
    ?.addEventListener("click", () => {
        if (selectedCollectionName) {
            const label = document.getElementById("archive-col-name")
            if (label) label.textContent = selectedCollectionName
            document
                .getElementById("archive-collection-modal")
                ?.classList.add("open")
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
    history.pushState({ view: "start" }, "", "#start")
    showView("start")
}
;(window as any).openCollection = (name: string, el: HTMLElement) => {
    if (el) {
        // el.style.transition = "all 0.3s ease"
        // el.style.transform = "scale(1.1)"
        // el.style.opacity = "0"
        setTimeout(() => {
            el.style.transform = ""
            el.style.opacity = ""
            currentCollection = name
            printSelectionMode = false
            selectedIndicesForPrint.clear()
            history.pushState(
                { view: "collection", name: name },
                "",
                `#collection=${encodeURIComponent(name)}`,
            )
            showView("collection")
        }, 50)
    } else {
        currentCollection = name
        printSelectionMode = false
        selectedIndicesForPrint.clear()
        history.pushState(
            { view: "collection", name: name },
            "",
            `#collection=${encodeURIComponent(name)}`,
        )
        showView("collection")
    }
}
;(window as any).openAddModal = () => {
    stagedCards = JSON.parse(JSON.stringify(getMyCards()))
    document.getElementById("add-card-modal")?.classList.add("open")
    history.pushState({ modal: "add" }, "", "#add-card")
    setTimeout(() => {
        const si = document.getElementById("search-input-modal")
        if (si) si.focus()
    }, 50)
    renderDictionary()
}
;(window as any).commitAddModal = () => {
    if (currentCollection) {
        const oldCards = collections[currentCollection].cards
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

        const update = () => {
            collections[currentCollection].cards = stagedCards
            collections[currentCollection].lastModified = Date.now()
            saveState()
            renderMyCards()

            if (addedCards.length > 0) {
                const addedIds = addedCards.map((c) => c.id)
                addedIds.forEach((id) => {
                    const el = document.querySelector(
                        `.card-wrapper[data-id="${id}"]`,
                    )
                    if (el) el.style.opacity = "0"
                })

                const canvas = document.getElementById("main-canvas")
                if (canvas) {
                    canvas.scrollTo({ top: 0, behavior: "smooth" })
                    setTimeout(() => {
                        addedIds.forEach((id) => {
                            const el = document.querySelector(
                                `.card-wrapper[data-id="${id}"]`,
                            ) as HTMLElement
                            if (el) {
                                el.style.opacity = "1"
                                el.classList.add("card-pop-in")
                            }
                        })
                    }, 500)
                }
            } else if (isModified) {
                const canvas = document.getElementById("main-canvas")
                if (canvas) canvas.scrollTo({ top: 0, behavior: "smooth" })
            }
        }

        if ((document as any).startViewTransition) {
            ;(document as any).startViewTransition(update)
        } else {
            update()
        }
    }
    window.closeAddModal()
}
;(window as any).closeAddModal = () => {
    document.getElementById("add-card-modal")?.classList.remove("open")
    searchTerm = ""
    const si = document.getElementById("search-input-modal") as HTMLInputElement
    if (si) si.value = ""
    const hsk = document.getElementById("hsk-filter-modal") as HTMLSelectElement
    if (hsk) hsk.value = "all"
    currentFilterHsk = "all"
}

let currentEditingCardId: string | null = null

;(window as any).openEditModal = (cardId: string) => {
    currentEditingCardId = cardId
    history.pushState({ modal: "edit", id: cardId }, "", `#edit-card-${cardId}`)
    const card = getMyCards().find((c) => c.id === cardId)
    if (!card) return
    const entry = entries.find(
        (x) => x.simp === card.simp && x.pinyin === card.pinyin,
    )

    const titleEl = document.getElementById("edit-card-modal-title")
    if (titleEl) titleEl.textContent = `Edit Card`

    const hanziTitleEl = document.getElementById("edit-modal-hanzi-title")
    if (hanziTitleEl) hanziTitleEl.textContent = card.simp

    const pinyinInput = document.getElementById(
        "edit-pinyin",
    ) as HTMLInputElement
    const notesInput = document.getElementById(
        "edit-notes",
    ) as HTMLTextAreaElement
    const resetPinyin = document.getElementById("reset-pinyin")
    const footer = document.querySelector("#edit-card-modal .modal-footer")

    pinyinInput.value = card.customPinyin || card.pinyin || ""
    notesInput.value = card.notes || ""

    if (footer) {
        footer.innerHTML = `
            <div style="display: flex; gap: 10px; align-items: center;">
                ${uiButton(`${card.hidden ? ICON_EYE : ICON_EYE_OFF} ${card.hidden ? "Show" : "Hide"} Card`, `window.toggleCardHiddenInModal()`, "secondary", "", "btn-hide-toggle-modal")}
                ${uiIconButton(ICON_TRASH, `window.removeCard('${cardId}'); window.closeEditModal();`, "Delete Card", "btn-delete-icon-modal")}
            </div>
            <button class="btn btn-primary" id="btn-save-card-edit">Save Changes</button>
        `
        document
            .getElementById("btn-save-card-edit")
            ?.addEventListener("click", (window as any).saveCardEdit)
    }

    if (resetPinyin)
        resetPinyin.style.display = card.customPinyin ? "block" : "none"

    const list = document.getElementById("edit-definitions-list")
    if (list && entry) {
        list.innerHTML = entry.definitions
            .map((d: string, i: number) => {
                const checked = card.selectedDefs
                    ? card.selectedDefs.includes(i)
                    : true
                const override = card.definitionOverrides
                    ? card.definitionOverrides[i] || ""
                    : ""

                return `
            <div style="display: flex; gap: 12px; align-items: center;">
                <input type="checkbox" class="def-checkbox" value="${i}" ${checked ? "checked" : ""} style="width: 20px; height: 20px; cursor: pointer; accent-color: var(--secondary);">
                <div style="flex: 1; display: flex; flex-direction: column; gap: 4px; position: relative;">
                    ${uiInput(override || d, d, "", "width: 100%; padding-right: 36px;", "text", `data-index="${i}" data-original="${esc(d)}"`, "def-override-input")}
                    <button class="reset-btn-label def-reset-btn" data-index="${i}" style="position: absolute; right: 5px; top: 50%; transform: translateY(-50%); display: ${override ? "flex" : "none"};" title="Reset to original">↺</button>
                </div>
            </div>`
            })
            .join("")
    }

    document.getElementById("edit-card-modal")?.classList.add("open")

    document.querySelectorAll(".def-reset-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            const index = (btn as HTMLElement).dataset.index
            const input = document.querySelector(
                `.def-override-input[data-index="${index}"]`,
            ) as HTMLInputElement
            if (input) {
                input.value = input.dataset.original || ""
                ;(btn as HTMLElement).style.display = "none"
            }
        })
    })

    document.querySelectorAll(".def-override-input").forEach((input) => {
        input.addEventListener("input", (e) => {
            const val = (e.target as HTMLInputElement).value.trim()
            const original = (e.target as HTMLInputElement).dataset.original
            const index = (e.target as HTMLInputElement).dataset.index
            const resetBtn = document.querySelector(
                `.def-reset-btn[data-index="${index}"]`,
            ) as HTMLElement
            if (resetBtn) {
                resetBtn.style.display =
                    val && val !== original ? "flex" : "none"
            }
        })
    })
}

document.getElementById("reset-pinyin")?.addEventListener("click", () => {
    if (currentEditingCardId !== null && currentCollection) {
        const card = collections[currentCollection].cards.find(
            (c) => c.id === currentEditingCardId,
        )
        if (!card) return
        const pinyinInput = document.getElementById(
            "edit-pinyin",
        ) as HTMLInputElement
        pinyinInput.value = card.pinyin
        ;(
            document.getElementById("reset-pinyin") as HTMLElement
        ).style.display = "none"
    }
})

document.getElementById("edit-pinyin")?.addEventListener("input", (e) => {
    if (currentEditingCardId !== null && currentCollection) {
        const card = collections[currentCollection].cards.find(
            (c) => c.id === currentEditingCardId,
        )
        if (!card) return
        const val = (e.target as HTMLInputElement).value.trim()
        const resetBtn = document.getElementById("reset-pinyin")
        if (resetBtn)
            resetBtn.style.display =
                val && val !== card.pinyin ? "block" : "none"
    }
})
;(window as any).closeEditModal = () => {
    document.getElementById("edit-card-modal")?.classList.remove("open")
    currentEditingCardId = null
}

document
    .getElementById("btn-delete-card-from-edit")
    ?.addEventListener("click", () => {
        if (currentEditingCardId !== null && currentCollection) {
            window.removeCard(currentEditingCardId)
            window.closeEditModal()
        }
    })
;(window as any).toggleCardHiddenInModal = () => {
    if (currentEditingCardId !== null && currentCollection) {
        const card = collections[currentCollection].cards.find(
            (c) => c.id === currentEditingCardId,
        )
        if (!card) return

        if (!card.hidden) {
            // Confirm hiding
            const titleEl = document.getElementById("confirm-modal-title")
            const descEl = document.getElementById("confirm-modal-desc")
            const hanziEl = document.getElementById("confirm-card-hanzi")
            const englishEl = document.getElementById("confirm-card-english")
            const hintEl = document.getElementById("confirm-modal-hint")
            const confirmBtn = document.getElementById("btn-confirm-shared")

            if (titleEl) titleEl.textContent = "Hide Card?"
            if (descEl)
                descEl.textContent = "Are you sure you want to hide this card?"
            if (hanziEl) hanziEl.textContent = card.simp
            if (englishEl)
                englishEl.textContent = card.customEnglish || card.english
            if (hintEl) {
                hintEl.textContent =
                    "You can view hidden cards later by clicking the Eye icon in the top right of the collection view."
                hintEl.style.display = "block"
            }
            if (confirmBtn) confirmBtn.textContent = "Hide Card"

            sharedConfirmAction = () => {
                window.closeEditModal()
                const el = document.querySelector(
                    `.card-wrapper[data-id="${card.id}"]`,
                )

                const executeHide = () => {
                    const update = () => {
                        card.hidden = true
                        const btn = document.querySelector(
                            ".btn-hide-toggle-modal",
                        )
                        if (btn) btn.innerHTML = `${ICON_EYE} Show Card`
                        saveState()
                        renderMyCards()
                    }

                    if ((document as any).startViewTransition) {
                        ;(document as any).startViewTransition(update)
                    } else {
                        update()
                    }
                }

                if (el) {
                    setTimeout(() => {
                        el.classList.add("card-hiding")
                        setTimeout(executeHide, 500)
                    }, 200)
                } else {
                    executeHide()
                }
            }

            document
                .getElementById("shared-confirm-modal")
                ?.classList.add("open")
        } else {
            // Unhide directly
            window.closeEditModal()
            const el = document.querySelector(
                `.card-wrapper[data-id="${card.id}"]`,
            )

            const executeUnhide = () => {
                const update = () => {
                    card.hidden = false
                    saveState()
                    renderMyCards()
                }

                if ((document as any).startViewTransition) {
                    ;(document as any).startViewTransition(update)
                } else {
                    update()
                }
            }

            if (el) {
                setTimeout(() => {
                    el.classList.add("card-unhiding")
                    setTimeout(executeUnhide, 500)
                }, 200)
            } else {
                executeUnhide()
            }
        }
    }
}
;(window as any).saveCardEdit = () => {
    if (currentEditingCardId !== null && currentCollection) {
        const card = collections[currentCollection].cards.find(
            (c) => c.id === currentEditingCardId,
        )
        if (!card) return
        const entry = entries.find(
            (x) => x.simp === card.simp && x.pinyin === card.pinyin,
        )

        const newPinyin = (
            document.getElementById("edit-pinyin") as HTMLInputElement
        ).value.trim()
        card.customPinyin = newPinyin === card.pinyin ? "" : newPinyin
        card.notes = (
            document.getElementById("edit-notes") as HTMLTextAreaElement
        ).value.trim()

        const checkboxes = document.querySelectorAll(
            ".def-checkbox:checked",
        ) as NodeListOf<HTMLInputElement>
        card.selectedDefs = Array.from(checkboxes).map((cb) =>
            parseInt(cb.value, 10),
        )

        const overrideInputs = document.querySelectorAll(
            ".def-override-input",
        ) as NodeListOf<HTMLInputElement>
        card.definitionOverrides = {}
        overrideInputs.forEach((input) => {
            const idx = parseInt(input.dataset.index || "0", 10)
            const val = input.value.trim()
            if (val && entry && val !== entry.definitions[idx]) {
                card.definitionOverrides[idx] = val
            }
        })

        if (entry) {
            card.english = card.selectedDefs
                .map((i) => card.definitionOverrides[i] || entry.definitions[i])
                .join("; ")
            if (entry.definitions.length > card.selectedDefs.length) {
                let allSelected = true
                for (let i = 0; i < entry.definitions.length; i++) {
                    if (!card.selectedDefs.includes(i)) {
                        allSelected = false
                        break
                    }
                }
                if (!allSelected) card.english += " (...)"
            }
        }

        collections[currentCollection].lastModified = Date.now()
        saveState()
        renderMyCards()
        window.closeEditModal()
    }
}

function showView(view: "start" | "collection" | "archive") {
    const oldView = currentView

    // Add class for specific transitions BEFORE starting the transition
    if (oldView === "start" && view === "collection") {
        document.documentElement.classList.add("transition-collection-enter")
    } else if (oldView === "collection" && view === "start") {
        document.documentElement.classList.add("transition-collection-exit")
    } else if (
        (oldView === "start" && view === "archive") ||
        (oldView === "archive" && view === "start")
    ) {
        document.documentElement.classList.add("transition-lateral")
    }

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

    if ((document as any).startViewTransition) {
        try {
            const transition = (document as any).startViewTransition(update)
            // Catch all promises to prevent unhandled AbortError rejections
            if (transition.ready) transition.ready.catch(() => {})
            if (transition.updateCallbackDone)
                transition.updateCallbackDone.catch(() => {})
            if (transition.finished) {
                transition.finished
                    .catch(() => {})
                    .finally(() => {
                        document.documentElement.classList.remove(
                            "transition-collection-enter",
                            "transition-collection-exit",
                            "transition-lateral",
                        )
                    })
            }
        } catch (e) {
            // Fallback if startViewTransition itself throws
            update()
        }
    } else {
        update()
    }
}

;(window as any).showArchiveView = () => {
    history.pushState({ view: "archive" }, "", "#archive")
    showView("archive")
}
;(window as any).toggleShowHidden = () => {
    const update = () => {
        showHiddenCards = !showHiddenCards
        renderMyCards()
    }

    if ((document as any).startViewTransition) {
        ;(document as any).startViewTransition(update)
    } else {
        update()
    }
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
;(window as any).isCardSelectedForPrint = (cardId: string) => {
    if (!printSelectionMode) return true
    return selectedIndicesForPrint.has(cardId)
}
;(window as any).togglePrintSelection = (cardId: string) => {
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
        modal.classList.remove("open")
    } else {
        modal?.classList.add("open")
        history.pushState({ modal: "settings" }, "", "#settings")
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
function applyTheme() {
    const root = document.documentElement
    root.dataset.theme = appearanceBoot.resolveTheme(themePref())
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
    renderThemeSwatches()
}
;(window as any).cycleChineseFont = () => {
    ;(window as any).setHanziStyle(
        effectiveHanziStyle() === "book" ? "clean" : "book",
    )
}
// Kept for older callers: true = Clean, false = Book.
;(window as any).toggleChineseFont = (useClean: boolean) => {
    ;(window as any).setHanziStyle(useClean ? "clean" : "book")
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
            requestAnimationFrame(() => requestAnimationFrame(r)),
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
            const canvas = await snapdom.toCanvas(sheets[i], {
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
;(window as any).downloadPdf = downloadPdf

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
    if (shareBtn) shareBtn.style.display = navigator.share ? "block" : "none"
    modal.classList.add("open")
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
    document.getElementById("pdf-ready-modal")?.classList.remove("open")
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
    document
        .getElementById("mode-btn-print")
        ?.classList.toggle("active", mode === "print")
    document
        .getElementById("mode-btn-pdf")
        ?.classList.toggle("active", mode === "pdf")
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

// ── Appearance ──────────────────────────────────────────────────────────────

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

function renderThemeSwatches() {
    const el = document.getElementById("theme-swatches")
    if (!el) return
    const current = themePref()
    const { light, dark } = appearanceBoot.systemThemes
    el.innerHTML = THEMES.map((t) => {
        const chip =
            t.id === "system"
                ? `<i><b data-theme="${light}"></b><b data-theme="${dark}"></b></i>`
                : `<i data-theme="${t.id}"></i>`
        return `<button type="button" class="ap-swatch" role="radio" aria-checked="${t.id === current}" onclick="window.setTheme('${t.id}')">${chip}${t.name}</button>`
    }).join("")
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

// Previews are drawn at full size and scaled down to fit the dialog.
const SCREEN_PREVIEW_SCALE = 0.5
function renderAppearancePreviews() {
    const card = previewCard()
    const screen = document.getElementById("preview-screen")
    if (screen) {
        screen.innerHTML = `<span class="ap-scale" style="transform: scale(${SCREEN_PREVIEW_SCALE})">${cardHtml(card, false, 0, "both")}</span>`
    }
    const print = document.getElementById("preview-print")
    if (print) {
        const isA8 = printSize === "a8"
        const layout = isA8 ? "a8-layout" : ""
        const orient = printOrientation === "landscape" ? "landscape-orientation" : ""
        const side = (s: "front" | "back") =>
            `<span class="pp-card"><span class="ap-scale"><div class="print-${s} ${layout} ${orient}"><div class="print-card-outer">${cardHtml(card, false, 0, s)}</div></div></span></span>`
        print.innerHTML = `<span class="pp-pair">${side("front")}${side("back")}</span>`
    }
    fitPreviewFrames()
}
function fitPreviewFrames() {
    const screen = document.getElementById("preview-screen")
    const inner = screen?.querySelector<HTMLElement>(".ap-scale")
    if (screen && inner) {
        screen.style.width = `${inner.offsetWidth * SCREEN_PREVIEW_SCALE}px`
        screen.style.height = `${inner.offsetHeight * SCREEN_PREVIEW_SCALE}px`
    }
    const pxPerMm = 96 / 25.4
    const w = PRINT_SIZES[printSize].widthMm * pxPerMm
    const h = PRINT_SIZES[printSize].heightMm * pxPerMm
    const targetH = screen ? Math.max(200, parseFloat(screen.style.height) || 260) : 260
    const scale = Math.min(targetH / h, 1.4)
    document.querySelectorAll<HTMLElement>("#preview-print .pp-card").forEach((c) => {
        c.style.width = `${w * scale}px`
        c.style.height = `${h * scale}px`
        const s = c.querySelector<HTMLElement>(".ap-scale")
        if (s) s.style.transform = `scale(${scale})`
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
    try {
        incoming = storage.parseBackup(await file.text())
    } catch (err) {
        console.error(err)
        alert(
            (err as Error).message.startsWith("This file")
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
        `Imported ${count} collection${count === 1 ? "" : "s"}. Existing collections were kept; any with the same name were imported with "(imported)" added.`,
    )
}

document.addEventListener("DOMContentLoaded", () => {
    init().catch((err) => {
        console.error("Startup failed:", err)
        alert("Chinese Cards could not load your saved cards. Please reload.")
    })
})
