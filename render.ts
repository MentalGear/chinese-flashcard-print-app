import { afterListDetail, listDetailHtml, listDetailShown, pickedWord } from "./list-detail.ts"
import { collectionProgressHtml, homeProgressHtml } from "./progress.ts"
import { readable } from "./pinyin.ts"
import { cardFace } from "./meanings.ts"
import { collectionTitleAttrs } from "./editor.ts"
import { barSearch, searchPageHtml, searchPanesHtml } from "./search-page.ts"
import { renderBars, viewButton } from "./bars.ts"
import { clearSelection, editCardHtml, editHeadHtml, editListShown, editRowHtml, markMixed, selectionBarHtml } from "./edit-list.ts"
import { ICON_STUDY, quizAllBadge, studyBadge, whenText } from "./study.ts"
import { oneCardPerWord, dueAt, isKnown, isStruggling, KNOWN_STABILITY_DAYS, lapsesOf, memoryStrength, recallNow, stabilityOf } from "./review.ts"
import { hskLabel, officialHsk } from "./hsk.ts"
import { app, currentColl, getMyCards, listShown, readOnly } from "./state.ts"
import type { Collection } from "./storage.ts"
import { PREF_KEYS } from "./prefs.ts"
import { ICON_ARROW_LEFT, ICON_EDIT, ICON_X, ICON_GRID, ICON_LIST, ICON_PALETTE, ICON_SPEAKER, esc, formatEnglish, uiIconButton, ICON_CHECK, openMeanings, quoted, measureHtml } from "./ui.ts"
import { runTransition } from "./transitions.ts"
import { isCardSelectedForPrint, updatePrintArea } from "./print.ts"
import { cardEditorHtml, keepEditorAcrossRedraw, rowEditorHtml } from "./editor.ts"
import { inUse, isPendingDelete } from "./pending-delete.ts"
import { sayAttrs, scopeAttrs } from "./say-target.ts"

// `preview` cards (in Settings) are not clickable and take no part in view
// transitions, so their names never clash with the real card's.
/** A word found while searching (search-page.ts): in the collection
 *  already, added during this search, or not in it (drawn dashed). */
export type SearchResult = { state: "in" | "added" | "ghost"; key: string; own?: boolean } // own: the collection's, after the words found
// Its button, on the card's bottom edge like the editor's: Add on a word
// not in the collection, Remove (red) on one in it, there before the search
// or added during it, so every result says where it stands and toggles.
export function resultPillHtml(r: SearchResult, word: string): string {
    const add = r.state === "ghost"
    return `<div class="sr-pill"><button type="button" class="btn ${add ? "btn-primary" : "btn-remove"}" data-sr="${add ? "add" : "remove"}" data-key="${esc(r.key)}" aria-label="${add ? "Add" : "Remove"} ${esc(word)}">${add ? "＋ Add" : "Remove"}</button></div>`
}

// The card's way into its editor (Cards view): editing starts only here, or
// from the floating card's Edit word, never by a click on its fields.
const ICON_EDIT_CARD = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`
export function cardHtml(
    c: any,
    side: "front" | "back" | "both" = "both",
    { preview = false, result, still = false }: { preview?: boolean; result?: SearchResult; still?: boolean } = {},
) {
    // A search result shows like a card but isn't one to edit or select.
    if (result) preview = true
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

    const pinyinToShow = readable(c.customPinyin || c.pinyin || "") // a syllable at a time (pinyin.ts)
    const hasNotes = !!c.notes

    const isPrint = side === "front" || side === "back"

    const backContent = `
        <div class="flashcard-back" data-hsk="${officialHsk(c.simp) ?? ""}">
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                <div class="card-field-value pinyin-value" style="font-size: 2.2rem">${esc(pinyinToShow)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">Meaning</div>
                <div class="card-field-value english-value" style="font-size: 1.3rem">${formatEnglish(c, false)}</div>
            </div>
            ${measureHtml(c)}
            <div class="card-rule" ${side === "both" ? 'style="display:none"' : ""}></div>
            <div class="card-sigs" ${side === "both" ? 'style="display:none"' : ""}>
                <div class="card-sig" style="${isPrint && app.includeNotesInPrint && c.notes ? "" : "display:none"}">
                    <div class="card-sig-label">Note</div>
                    <div class="card-sig-value" style="font-size: calc(0.85rem * var(--p-notes, 1) * var(--fit, 1)); font-style: italic; min-height: 40px; margin-top: 4px;">${esc(c.notes || "")}</div>
                </div>
            </div>
        </div>
    `

    // A8 back: compact landscape layout with inline definitions and optional notes
    if (isPrint && side === "back" && app.printSize === "a8") {
        const defs = cardFace(c).face // exactly what the card shows (print-fit.ts fits them)
        const defsHtml = defs
            .map((d: string) => `<span class="a8-def-item">${esc(d)}</span>`)
            .join('<span class="a8-def-bullet"> • </span>')
        const showNotes = app.includeNotesInPrint && !!c.notes

        return `
        <div class="card-wrapper mode-back">
            <div class="card" style="padding: 8px; box-sizing: border-box;">
                ${hskLabel(c) ? `<div class="print-hsk-badge">${hskLabel(c)}</div>` : ""}
                <div class="a8-flashcard-back">
                    <div class="card-field" style="flex-shrink:0">
                        <div class="card-field-label">Pinyin</div>
                        <div class="card-field-value pinyin-value" style="font-size:2.2rem">${esc(pinyinToShow)}</div>
                    </div>
                    <div class="card-rule" style="flex-shrink:0"></div>
                    <div class="a8-def-wrapper">
                        <div class="a8-def-text">${defsHtml}</div>
                    </div>
                    ${
                        showNotes
                            ? `<div class="a8-notes">
                        <hr class="a8-notes-rule">
                        <div class="card-sig-label">Note</div>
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
            <div class="card" style="padding: 24px; box-sizing: border-box;">${side === "back" ? `${hskLabel(c) ? `<div class="print-hsk-badge">${hskLabel(c)}</div>` : ""}` : ""}${finalContent}</div>
        </div>`
    } else {
        // UI Single Card Combined View
        const isSelected = isCardSelectedForPrint(c.id)
        const checkboxMode = app.printSelectionMode && !preview
        const editable = !checkboxMode && !preview && !still && !readOnly() // an archived collection is read, not edited
        // Hearing and saying a word are not editing: every card has them, a
        // dictionary word's preview included (it showed less than a card of
        // the collection's own). Only the Edit button needs an editable card.
        const hearable = !checkboxMode

        const deleting = !preview && isPendingDelete(c.id)
        // still: shown as it is, to be ticked (Edit in Cards view), not edited
        const editing = !preview && !still && !deleting && (c.id === app.editingCardId || app.editingCollection)
        return `
        <div class="card-wrapper mode-both${editing ? " is-editing-wrap" : ""}${deleting ? " is-pending-delete" : ""}${result ? ` sr-card sr-${result.state}${result.own ? " sr-own" : ""}` : ""}" ${result ? `data-sr-key="${esc(result.key)}"` : `data-id="${cardId}"`} style="${preview && !result?.own ? "" : ` --vt-name: card-${cardId}`}">
            <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
                <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
            </div>
            ${hearable ? `<button type="button" class="card-speak" ${scopeAttrs(c.simp)} data-action="speak" data-word="${esc(c.simp)}" title="Hear it" aria-label="Hear ${esc(c.simp)}">${ICON_SPEAKER}</button>` : ""}
            ${deleting ? pendingDeleteHtml(c) : ""}
            ${editing ? cardEditorHtml(c) : `<div class="card ui-card-combined paper" ${scopeAttrs(c.simp)} ${editable && !deleting ? `role="button" tabindex="0" data-action="edit-card" aria-label="Edit ${esc(c.simp)}"` : checkboxMode ? `role="button" tabindex="0" data-action="select-card" aria-pressed="${isSelected}" aria-label="Print ${esc(c.simp)}"` : ""} style="${checkboxMode ? "cursor: pointer;" : ""}">
                ${hskLabel(c) ? `<div class="hsk-badge">${hskLabel(c)}</div>` : ""}
                <div lang="zh-Hans" class="big-char-ui" ${hearable && !deleting ? sayAttrs(c.simp) : ""} style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))"><span class="hz-ink">${esc(c.simp)}</span></div>
                <div class="card-rule"></div>
                <div class="card-field">
                    <div class="card-field-label">Pinyin</div>
                    <div class="card-field-value" lang="zh-Latn-pinyin" data-field="pinyin" style="font-size: calc(2rem * var(--ui-pinyin, 1)); color: var(--primary)">${esc(pinyinToShow)}</div>
                </div>
                <div class="card-field">
                    <div class="card-field-label">Meaning</div>
                    <div class="card-field-value english-ui" data-field="translation" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${formatEnglish(c, true, openMeanings.has(c.id))}</div>
                </div>
                ${measureHtml(c)}
                ${hasNotes ? `<div class="card-field" style="margin-top:5px"><div class="card-field-label">Note</div><div class="card-field-value" data-field="note" style="font-size: calc(1.1rem * var(--ui-notes, 1)); font-weight: normal; color: var(--secondary);">${esc(c.notes)}</div></div>` : ""}
                ${result ? resultPillHtml(result, c.simp) : ""}
                ${editable && !deleting && !result ? `<button type="button" class="card-edit-btn" data-ld="edit" data-for="${cardId}" title="Edit word" aria-label="Edit ${esc(c.simp)}">${ICON_EDIT_CARD}<span>Edit</span></button>` : ""}
            </div>`}
        </div>`
    }
}

export function renderCollectionGrid(
    containerId: string,
    map: Record<string, Collection>,
    isArchive: boolean,
) {
    const grid = document.getElementById(containerId)
    if (!grid) return
    if (isArchive) document.documentElement.classList.toggle("archive-empty", Object.keys(map).length === 0)

    const keys = Object.keys(map).sort((a, b) => {
        const timeA = map[a]!.createdAt || 0
        const timeB = map[b]!.createdAt || 0
        if (timeA !== timeB) return timeB - timeA
        return a.localeCompare(b)
    })

    if (app.collectionListView) {
        grid.innerHTML = collectionListHtml(sortColls(keys, map), map, isArchive)
        return
    }

    let html = keys
        .map((k) => {
            const total = map[k]!.cards.length
            let countStr = `${total} ${total === 1 ? "card" : "cards"}`


            return `
            <div class="collection-card paper" role="button" tabindex="0" data-action="open-collection" data-name="${esc(k)}">
                <div class="collection-card-title" data-collection="${esc(k)}">${esc(k)}</div>
                <div class="collection-card-count">${countStr}</div>
                ${isArchive ? `<div class="coll-archived"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg>Archived ${esc(formatChanged(map[k]!.lastModified || 0).toLowerCase())}</div>` : collectionProgressHtml(map[k]!.cards)}
            </div>
        `
        })
        .join("")

    if (!isArchive) {
        html += `
            <div class="collection-card dashed" role="button" tabindex="0" onclick="window.newCollection()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
                <div class="collection-card-title">＋ New collection</div>
            </div>
        `
    } else if (keys.length === 0) {
        html = ARCHIVE_EMPTY
    }

    grid.innerHTML = html
}

export function formatChanged(ts: number): string {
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
type CollSortKey = "made" | "name" | "cards" | "changed"
const COLL_SORT_PREF = "cc-collections-sort"
function collSort(): { key: CollSortKey; dir: 1 | -1 } {
    try {
        const v = JSON.parse(localStorage.getItem(COLL_SORT_PREF) || "null")
        if (v && ["made", "name", "cards", "changed"].includes(v.key)) return { key: v.key, dir: v.dir === -1 ? -1 : 1 }
    } catch (err) { console.warn("Collections sort unreadable:", err) }
    return { key: "made", dir: 1 }
}
/** By name A–Z, by cards or last change most first; again the other way; a
 *  third press back to newest made first. */
function sortColls(keys: string[], map: Record<string, Collection>): string[] {
    const { key, dir } = collSort()
    if (key === "made") return keys
    const val = (k: string): string | number => key === "name" ? k : key === "cards" ? -map[k]!.cards.length : -(map[k]!.lastModified || map[k]!.createdAt || 0)
    return [...keys].sort((a, b) => {
        const x = val(a), y = val(b)
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "zh")) * dir
    })
}
;(window as any).sortCollsBy = (key: CollSortKey) => {
    const now = collSort()
    const next = now.key !== key ? { key, dir: 1 } : now.dir === 1 ? { key, dir: -1 } : { key: "made", dir: 1 }
    try { localStorage.setItem(COLL_SORT_PREF, JSON.stringify(next)) } catch (err) { console.warn("Collections sort not saved:", err) }
    if (app.currentView === "archive") renderCollectionGrid("archived-collections-grid", app.archivedCollections, true)
    else renderCollectionGrid("collections-grid", app.collections, false)
}
export function collectionListHtml(keys: string[], map: Record<string, Collection>, isArchive: boolean): string {
    const rows = keys
        .map((k) => {
            const col = map[k]!
            const total = col.cards.length
            return `<div class="list-row ld-row coll-row" role="button" tabindex="0" data-action="open-collection" data-name="${esc(k)}">
                <div class="coll-name" data-collection="${esc(k)}">${esc(k)}${isArchive ? "" : collectionProgressHtml(col.cards)}</div>
                <div class="coll-count">${total}</div>
                <div class="coll-date">${formatChanged(col.lastModified || col.createdAt || 0)}</div>
            </div>`
        })
        .join("")
    // the same list as a collection's words (its rows, header and ground)
    // its headers sort it, as a collection's words' do
    const { key, dir } = collSort()
    const arrow = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${dir === 1 ? "M12 6l7 10H5z" : "M12 18l7-10H5z"}"/></svg>`
    const col = (k: CollSortKey, label: string) =>
        `<button type="button" class="ld-sort" onclick="window.sortCollsBy('${k}')"${key === k ? ` aria-pressed="true"` : ""} aria-label="Sort by ${label.toLowerCase()}${key === k ? (dir === 1 ? ", ascending" : ", descending") : ""}">${label}${key === k ? arrow : ""}</button>`
    const head = `<div class="ld-head coll-row">${col("name", "Collection")}${col("cards", "Cards")}${col("changed", "Last changed")}</div>`
    if (isArchive && keys.length === 0) return ARCHIVE_EMPTY
    const add = isArchive ? "" : listAdd("New collection", "window.newCollection()")
    return `<div class="ld-list coll-list">${keys.length ? head : ""}<div class="ld-rows">${rows}</div>${add}</div>`
}

export function renderCollections() {
    const strip = document.getElementById("home-progress")
    if (strip) strip.innerHTML = homeProgressHtml()
    renderCollectionGrid("collections-grid", app.collections, false)
    renderBars() // the Study count and whether there is anything to study
}
;(window as any).renderCollections = renderCollections

export function cardListHtml(c: any, result?: SearchResult): string {
    if (result) return resultRowHtml(c, result)
    // Beside the cards' pane (list-detail.ts) a row only picks its word: the
    // word is shown and edited on its card there.
    if (listDetailShown()) return rowHtml(c, false, true)
    const cardId = esc(c.id || "")
    // The row being edited opens the same card editor as the grid. One row:
    // the editor lies over the rows below (a card does the same over the
    // page), and the row stays under it, unseen, keeping its height, so
    // nothing below moves. The whole collection being edited: every row is
    // its editor, in the table's flow.
    if ((c.id === app.editingCardId || (app.editingCollection && !isPendingDelete(c.id))) && !app.printSelectionMode) {
        if (app.editingCollection) return `<div class="cl-editor is-editing-row" data-id="${cardId}" style="--vt-name: card-${cardId}">${rowEditorHtml(c)}</div>`
        return `<div class="cl-editor cl-editor-over is-editing-row" data-id="${cardId}" style="--vt-name: card-${cardId}">${rowHtml(c, true)}${rowEditorHtml(c)}</div>`
    }
    return rowHtml(c)
}
/** The card floats over the words: any screen wider than a phone. */
const panes = () => document.documentElement.dataset.vp === "wide"
/** When a word is next due, short: "today", "tomorrow", "in 3 days". */
function dueShort(c: any): string {
    if (recallNow(c) === null) return "not studied"
    const d = dueAt(c), now = new Date()
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const days = Math.round((day(d) - day(now)) / 86400000)
    return days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 60 ? `in ${days} days` : `in ${Math.round(days / 30)} months`
}
/** A row beside the floating card (three panes): it only picks its word.
 *  Word, pinyin over its level, the meanings on one line, memory and when
 *  it is next due (the "Fit A" columns). */
function pickCells(c: any): string {
    return wordCells(c, cardFace(c).face.join("; ") || (c.customEnglish ?? "")) +
        `<div class="ld-mem">${recallNow(c) === null ? `<span class="mem mem-new" title="Not studied yet"><span class="mem-bar"><span style="width: 0%"></span></span></span>` : memoryMeterHtml(c)}<span>${dueShort(c)}</span></div>`
}
/** A word's own columns, the same in every list (a collection, All my
 *  cards, Edit list, search): word, pinyin, HSK level, meaning. */
export function wordCells(c: any, meanings: string): string {
    const level = hskLabel(c)
    return `<div lang="zh-Hans" class="ld-hanzi">${esc(c.simp)}</div>
        <div class="ld-py"><span lang="zh-Latn-pinyin">${esc(readable(c.customPinyin || c.pinyin || ""))}</span></div>
        <div class="ld-level"${level ? "" : ' aria-label="No level"'}>${level ? level.replace(/^HSK\s*/, "") : "–"}</div>
        <div class="ld-mean">${esc(meanings)}</div>`
}
/** A word waiting to go (Remove from list): faded, outlined, Undo over its row. */
const rowUndoHtml = (c: any) =>
    `<div class="ld-undo" role="status"><span>Removed from ${esc(quoted(app.currentCollection ?? ""))}</span><button type="button" class="ld-undo-btn" data-action="undo-delete" aria-label="Undo removing ${esc(c.simp)}">Undo</button></div>`
function pickRowHtml(c: any): string {
    const id = esc(c.id || "")
    const gone = isPendingDelete(c.id)
    if (gone) return `<div class="list-row ld-row is-pending-delete" data-row="${id}" aria-label="${esc(c.simp)}, removed" style="--vt-name: row-${id}">${pickCells(c)}${rowUndoHtml(c)}</div>`
    return `<div class="list-row ld-row" data-row="${id}" role="button" tabindex="0" data-action="pick-word" aria-current="${c.id === pickedWord()}" aria-label="${esc(c.simp)}" style="--vt-name: row-${id}">${pickCells(c)}</div>`
}
type SortKey = "added" | "word" | "pinyin" | "level" | "meaning" | "memory"
const SORT_PREF = "cc-list-sort"
export function listSort(): { key: SortKey; dir: 1 | -1 } {
    try {
        const v = JSON.parse(localStorage.getItem(SORT_PREF) || "null")
        if (v && ["added", "word", "pinyin", "level", "meaning", "memory"].includes(v.key)) return { key: v.key, dir: v.dir === -1 ? -1 : 1 }
    } catch (err) { console.warn("List sort preference unreadable:", err) }
    return { key: "added", dir: 1 }
}
/** A column's header: sorts by it, then the other way; a third press goes
 *  back to newest first. */
;(window as any).sortListBy = (key: SortKey) => {
    const now = listSort()
    const next = now.key !== key ? { key, dir: 1 } : now.dir === 1 ? { key, dir: -1 } : { key: "added", dir: 1 }
    try { localStorage.setItem(SORT_PREF, JSON.stringify(next)) } catch (err) { console.warn("List sort preference not saved:", err) }
    // The rows simply take their new order: no slide (hectic), no fade
    // (read as a flash). The header's arrow says what changed. (All my cards
    // has the same header, so the same sorting.)
    if (app.currentView === "allcards") (window as any).renderAllCards()
    else renderMyCards()
}
function sortCards(cards: any[]): any[] {
    const { key, dir } = listSort()
    if (key === "added") return cards
    const val = (c: any): string | number =>
        key === "word" ? c.simp : key === "pinyin" ? readable(c.customPinyin || c.pinyin || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : key === "level" ? (Number(String(hskLabel(c)).match(/\d+/)?.[0]) || 99) : key === "meaning" ? (cardFace(c).face[0] ?? "").toLowerCase() : (memoryStrength(c) ?? -1)
    return [...cards].sort((a, b) => {
        const x = val(a), y = val(b)
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "zh")) * dir
    })
}
function pickHeadHtml(): string {
    const { key, dir } = listSort()
    const arrow = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${dir === 1 ? "M12 6l7 10H5z" : "M12 18l7-10H5z"}"/></svg>`
    const col = (k: SortKey, label: string) =>
        `<button type="button" class="ld-sort" onclick="window.sortListBy('${k}')"${key === k ? ` aria-pressed="true"` : ""} aria-label="Sort by ${label.toLowerCase()}${key === k ? (dir === 1 ? ", A to Z" : ", Z to A") : ""}">${label}${key === k ? arrow : ""}</button>`
    if (editListShown()) return editHeadHtml(getMyCards(), `${col("word", "Word")}${col("pinyin", "Pinyin")}${col("level", "HSK")}${col("meaning", "Meaning")}${col("memory", "Memory")}`)
    return `<div class="ld-head">${col("word", "Word")}${col("pinyin", "Pinyin")}${col("level", "HSK")}${col("meaning", "Meaning")}<span class="ld-head-end">${col("memory", "Memory")}${viewButton(true)}</span></div>`
}

/** A card's row; `spacer`: the copy under its editor, unseen and inert. */
function rowHtml(c: any, spacer = false, picks = false): string {
    if (picks) return pickRowHtml(c) // the same rows at every width (a phone stacks them: index.html)
    const cardId = esc(c.id || "")
    const isSelected = isCardSelectedForPrint(c.id)
    const checkboxMode = app.printSelectionMode
    const deleting = isPendingDelete(c.id)
    const attrs = spacer
        ? 'aria-hidden="true" inert'
        : picks
          ? `data-row="${cardId}" role="button" tabindex="0" data-action="pick-word" aria-current="${c.id === pickedWord()}" aria-label="${esc(c.simp)}"`
          : `data-id="${cardId}" ${deleting ? "" : checkboxMode ? `role="button" tabindex="0" data-action="select-card" aria-pressed="${isSelected}"` : `role="button" tabindex="0" data-action="edit-card"`}
         style="--vt-name: card-${cardId}"`
    return `
    <div class="list-row cl-row${spacer ? " cl-spacer" : ""}${checkboxMode ? " in-selection" : ""}${deleting ? " is-pending-delete" : ""}"
         ${attrs}>
        <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
            <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
        </div>
        <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="cl-pinyin" data-field="pinyin">${esc(readable(c.customPinyin || c.pinyin || ""))}</div>
        <div class="cl-english" data-field="translation">${formatEnglish(c, true, openMeanings.has(c.id))}</div>
        <div class="cl-note" data-field="note">${c.notes ? `<span>${esc(c.notes)}</span>` : ""}</div>
        <div class="cl-mem">${memoryMeterHtml(c)}</div>
        <div class="cl-hsk">${hskLabel(c) ? `<span class="hsk-tag">${hskLabel(c)}</span>` : ""}</div>
        ${deleting && !picks ? pendingDeleteHtml(c) : ""}
    </div>`
}

// How well the word is known: a bar filled to how established it is
// (review.ts memoryStrength: full when known), red when struggling. The
// details are in its tooltip.
export function memoryMeterHtml(c: any): string {
    const r = recallNow(c)
    const m = memoryStrength(c)
    if (r === null || m === null) return `<span class="mem mem-new" title="Not studied yet">New</span>`
    // Rounded down, so a word just under the struggling line never reads as on it.
    const pct = Math.floor(r * 100)
    const fill = Math.floor(m * 100)
    const lapses = lapsesOf(c)
    const days = stabilityOf(c)
    const holds = days < 1 ? "under a day" : `about ${Math.round(days)} ${Math.round(days) === 1 ? "day" : "days"}`
    // The words-by-strength rule (progress.ts strengthOf): known is established.
    const level = isStruggling(c) ? "low" : isKnown(c) ? "high" : "mid"
    const due = dueAt(c)
    const next = due.getTime() <= Date.now() ? "Due for review now" : `Next review ${whenText(due)}`
    const tip = `Memory holds ${holds} (known at ${KNOWN_STABILITY_DAYS} days). Recall now about ${pct}%${lapses ? `; forgotten ${lapses} ${lapses === 1 ? "time" : "times"}` : ""}. ${next}.`
    return `<span class="mem mem-${level}" role="img" aria-label="Memory: ${tip}" title="${tip}"><span class="mem-bar"><span style="width: ${fill}%"></span></span></span>`
}
// A search result as a list row: the same cells as the collection's rows.
function resultRowHtml(c: any, r: SearchResult): string {
    return `
    <div class="list-row cl-row sr-card sr-${r.state}${r.own ? " sr-own" : ""}" data-sr-key="${esc(r.key)}"${r.own ? ` style="--vt-name: card-${esc(c.id || "")}"` : ""}>
        <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="cl-pinyin">${esc(readable(c.customPinyin || c.pinyin || ""))}</div>
        <div class="cl-english">${formatEnglish(c, true)}</div>
        <div class="cl-note">${c.notes ? `<span>${esc(c.notes)}</span>` : ""}</div>
        <div class="cl-mem">${r.state === "ghost" ? "" : memoryMeterHtml(c)}</div>
        <div class="cl-hsk">${hskLabel(c) ? `<span class="hsk-tag">${hskLabel(c)}</span>` : ""}</div>
        ${resultCellHtml(r, c.simp)}
    </div>`
}
// A result row's Add or Remove: a column of its own at the row's end (the
// pill over a card's edge would cover the HSK tag here). The button holds
// both labels, so Add ↔ Remove keeps its width (.btn-swap).
function resultCellHtml(r: SearchResult, word: string): string {
    const add = r.state === "ghost"
    return `<div class="sr-act"><button type="button" class="btn ${add ? "btn-primary" : "btn-remove"}" data-sr="${add ? "add" : "remove"}" data-key="${esc(r.key)}" aria-label="${add ? "Add" : "Remove"} ${esc(word)}"><span class="btn-swap" aria-hidden="true"><span class="btn-label"${add ? "" : " hidden"}>＋ Add</span><span class="btn-label"${add ? " hidden" : ""}>Remove</span></span></button></div>`
}
// Over a card waiting to be deleted: what will happen, and the way back.
function pendingDeleteHtml(c: any): string {
    return `<div class="pd-overlay" role="status">
        <p>This card will be deleted when you leave this collection.</p>
        <button type="button" class="btn btn-secondary" data-action="undo-delete" aria-label="Undo delete ${esc(c.simp)}">Undo delete</button>
    </div>`
}
// The archive with nothing in it says what it is for.
const ARCHIVE_EMPTY = `<div class="empty-note" style="grid-column: 1 / -1">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><path d="M10 12h4"/></svg>
    <p class="empty-note-title">Nothing archived</p>
    <p>Collections you archive rest here, out of the way. Archive one from its Edit button; restore it here any time.</p>
</div>`
export const LIST_HEAD = `<div class="list-row list-head cl-row" aria-hidden="true"><div lang="zh-Hans" class="cl-hanzi">Hanzi</div><div lang="zh-Latn-pinyin" class="cl-pinyin">Pinyin</div><div class="cl-english">Meaning</div><div class="cl-note">Note</div><div class="cl-mem">Memory</div><div class="cl-hsk">HSK</div></div>`
/** The dashed "add one more" row at the end of a list: one component for
 *  every list (collections, a collection's words, the old table). */
export const listAdd = (label: string, call: string) => `<button type="button" class="list-add" onclick="${call}">＋ ${label}</button>`
export const LIST_ADD = listAdd("Add cards", "window.openAddModal()")
/** The "add one more" card or row ends the words: not while only the
 *  struggling ones show, nor on an archived collection (read, not edited). */
const canAdd = () => !app.showStruggling && !readOnly()
// The size of what a collection shows, one per view and independent of each
// other (percent): the list's rows (characters, text, padding) and the Cards
// view's cards. Separate from the card text sizes in Settings.
const SCALE_KEY = { list: PREF_KEYS.listScale, card: PREF_KEYS.cardScale } as const
export function viewScale(view: "list" | "card"): number {
    const v = Number(localStorage.getItem(SCALE_KEY[view]))
    return v >= 70 && v <= 200 ? v : 100
}
export const listScale = () => viewScale("list")
export function applyListScale() {
    document.documentElement.style.setProperty("--list-scale", String(viewScale("list") / 100))
    document.documentElement.style.setProperty("--card-scale", String(viewScale("card") / 100))
}
/** Sets the size of the view now shown (the View menu's one slider). */
;(window as any).setViewScale = (value: string) => {
    localStorage.setItem(SCALE_KEY[app.collectionListView ? "list" : "card"], value)
    applyListScale()
}
;(window as any).setListScale = (value: string) => {
    localStorage.setItem(PREF_KEYS.listScale, value)
    applyListScale()
    const out = document.getElementById("list-scale-out")
    if (out) out.textContent = `${value}%`
}
export const listToolbar = () => `<div class="cl-toolbar">
    <label for="list-scale">Row size</label>
    <input type="range" id="list-scale" min="70" max="160" step="10" value="${listScale()}" oninput="window.setListScale(this.value)">
    <output id="list-scale-out" for="list-scale">${listScale()}%</output>
</div>`

;(window as any).setCollectionView = (mode: "card" | "list") => {
    // While searching the switch is the search's own: the collection's
    // saved choice comes back when the search ends.
    if (app.searching) {
        if (listShown() === (mode === "list")) return
        app.searchView = mode
        syncViewSwitch()
        runTransition(rerenderCurrentView, "swap")
        return
    }
    if (app.collectionListView === (mode === "list")) return
    app.collectionListView = mode === "list"
    syncViewSwitch()
    localStorage.setItem(PREF_KEYS.listView, app.collectionListView ? "1" : "0")
    runTransition(rerenderCurrentView, "swap")
}

/** Redraws one card in place (grid or list), leaving the others, so a card
 *  can animate (an editor closing) while another changes. */
export function redrawCard(id: string) {
    const grid = document.getElementById("my-cards-grid")
    const el = grid?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    const c = getMyCards().find((x) => x.id === id)
    if (!el || !c) return renderMyCards()
    // Beside the cards' pane (list-detail.ts) the word is a card there, and
    // its row in the list follows what the card now says.
    const rows = app.collectionListView && !listDetailShown()
    const t = document.createElement("template")
    t.innerHTML = (rows ? cardListHtml(c) : cardHtml(c)).trim()
    const next = t.content.firstElementChild as HTMLElement | null
    if (!next) return
    if (!rows && app.collectionListView) {
        const row = grid!.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)
        const r = document.createElement("template")
        r.innerHTML = cardListHtml(c).trim()
        if (row && r.content.firstElementChild) row.replaceWith(r.content.firstElementChild)
    }
    // A list row becoming its editor grows to its height instead of jumping:
    // the editor over the row grows from the row's height (nothing below
    // moves); a row in the flow (the whole collection edited) grows itself,
    // and the rows below glide.
    const before = rows ? el.getBoundingClientRect().height : 0
    el.replaceWith(next)
    if (before) growFrom(next.querySelector<HTMLElement>(":scope.cl-editor-over > .ce-row") ?? next, before)
}
const ROW_MS = 260
export function growFrom(row: HTMLElement, from: number) {
    const to = row.getBoundingClientRect().height
    if (Math.abs(to - from) < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    row.style.overflow = "clip"
    const a = row.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: ROW_MS, easing: "cubic-bezier(.2, 0, 0, 1)" })
    row.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: ROW_MS * 0.8, easing: "ease-out" })
    a.onfinish = a.oncancel = () => row.style.removeProperty("overflow")
}

export function renderMyCards() {
    const restoreEditor = keepEditorAcrossRedraw()
    try {
        drawMyCards()
    } finally {
        restoreEditor()
    }
}
/** The collection's subtitle: how many cards, or what the switches show. */
export function cardCountText(): string {
    const raw = getMyCards()
    const total = raw.filter((c) => !isPendingDelete(c.id)).length
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    if (app.showStruggling) return `${plural(raw.filter((c) => !isPendingDelete(c.id) && isStruggling(c)).length, "word", "words")} to work on`
    return plural(total, "card", "cards") + (app.searching && !barSearch() ? " · adding" : "")
}

// The page's head, drawn in the top bar (bars.ts): its way back (always on
// the left, named for where it goes), its title, and on a collection its
// Edit / Done. One layout in both modes, so editing moves nothing: each
// button swaps icon and label in place, holding both labels (the other
// invisible) so it is as wide as the wider (.btn-swap).
const swapLabels = (on: boolean, a: string, b: string) =>
    `<span class="btn-swap"><span class="btn-label"${on ? "" : " hidden"}>${a}</span><span class="btn-label"${on ? " hidden" : ""}>${b}</span></span>`
export function pageHead(): { nav: string; head: string; edit: string } {
    const v = app.currentView
    if (v === "collection" && readOnly())
        // An archived collection, read: back to the Archive it is in, its
        // name not editable, no Edit (its banner's Restore comes first).
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" onclick="window.upToArchive()" title="Back to the archive" aria-label="Back to the archive">${ICON_ARROW_LEFT}<span class="btn-label">Archive</span></button>`,
            head: `<div class="ch-mid"><h1 class="ch-title" id="collection-title-text">${esc(app.currentCollection)}</h1><div class="ch-count" id="card-count">${cardCountText()}</div></div>`,
            edit: "",
        }
    if (v === "collection") {
        const ed = app.editingCollection
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" onclick="${ed ? "window.finishCollectionEditing(false)" : "window.showStartView()"}" title="${ed ? "Cancel changes" : "Back to collections"}" aria-label="${ed ? "Cancel changes" : "Back to collections"}">${ed ? ICON_X : ICON_ARROW_LEFT}${swapLabels(!ed, "Collections", "Cancel")}</button>`,
            head: `<div class="ch-mid">${ed ? `<h1 class="ch-title ch-title-edit" id="collection-title-input" ${collectionTitleAttrs()}>${esc(app.currentCollection)}</h1>` : `<h1 class="ch-title" id="collection-title-text" onclick="window.editCurrentCollection()" title="Edit collection">${esc(app.currentCollection)}</h1>`}<div class="ch-count" id="card-count">${cardCountText()}</div></div>`,
            edit: `<button type="button" class="btn ${ed ? "btn-primary is-done" : "btn-secondary"} bar-btn ch-btn ch-edit" onclick="${ed ? "window.finishCollectionEditing(true)" : "window.editCurrentCollection()"}" title="${ed ? "Save changes" : "Edit collection"}" aria-label="${ed ? "Save changes" : "Edit collection"}">${ed ? ICON_CHECK : ICON_EDIT}${swapLabels(!ed, document.documentElement.hasAttribute("data-panes") || app.collectionListView ? "Edit list" : "Edit", "Done")}</button>`,
        }
    }
    if (v === "custom" || v === "allcards")
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" id="btn-topbar-nav" onclick="window.showStartView()" title="Back to collections" aria-label="Back to collections">${ICON_ARROW_LEFT}<span class="btn-label">Collections</span></button>`,
            head: `<div class="ch-mid"><h1 class="ch-title">${v === "custom" ? "Custom Study" : "All my cards"}</h1>${v === "allcards" ? `<div class="ch-count">${(window as any).allCardsCount?.() ?? ""}</div>` : ""}</div>`,
            edit: "",
        }
    if (v === "progress" || v === "archive")
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" id="btn-topbar-nav" onclick="window.showStartView()" title="Back to collections" aria-label="Back to collections">${ICON_ARROW_LEFT}<span class="btn-label">Collections</span></button>`,
            head: `<div class="ch-mid"><h1 class="ch-title">${v === "progress" ? "Progress" : "Archive"}</h1></div>`,
            edit: "",
        }
    // Home: nothing to go back to; the app's name is its title, in the
    // middle, where a collection's name is.
    return { nav: "", head: `<div class="ch-mid"><h1 class="ch-title">Chinese Cards</h1></div>`, edit: "" }
}

/** The banner over an archived collection's words: when it was archived,
 *  and Restore (collections.ts restoreCollection), which makes it editable
 *  again where it is. Hidden on any other collection. */
function drawArchivedBanner() {
    const el = document.getElementById("archived-banner")
    if (!el) return
    const on = readOnly()
    el.hidden = !on
    if (!on) return void (el.innerHTML = "")
    const when = currentColl()?.lastModified
    const date = when ? new Date(when).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : ""
    const html = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg><p class="ab-text"><b>${date ? `Archived on ${esc(date)}` : "Archived"}</b><span>Read, study and print it here. Restore it to edit.</span></p><button type="button" class="btn btn-primary ab-restore" data-action="restore-open" title="Restore this collection">Restore</button>`
    if (el.innerHTML !== html) el.innerHTML = html
}

function drawMyCards() {
    const grid = document.getElementById("my-cards-grid")
    drawArchivedBanner()

    const rawCards = [...getMyCards()].sort(
        (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    )

    let myCards = rawCards
    if (app.showStruggling) {
        myCards = rawCards.filter((c) => isStruggling(c))
        if (myCards.length === 0) {
            app.showStruggling = false
            myCards = rawCards
        }
    }

    renderBars()

    updatePrintArea()
    if (!grid) return
    // Searching for words to add: the results take the cards' place.
    if (app.searching) {
        // Wider than a phone: the bar's search, its card floating over the results.
        if (barSearch()) {
            const { list, card } = searchPanesHtml()
            grid.innerHTML = listDetailHtml([], list, card)
            afterListDetail()
            return
        }
        grid.innerHTML = searchPageHtml()
        return
    }

    const addBoxHtml = `
        <div class="card-wrapper mode-both">
            <div class="card dashed-add-card" role="button" tabindex="0" onclick="window.openAddModal()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
                <div class="big-plus">＋</div>
                <div class="add-text">Add cards</div>
            </div>
        </div>
    `

    if (myCards.length === 0 && readOnly()) {
        grid.innerHTML = `<div class="empty-coll" role="status"><h2>No words</h2><p>${esc(app.currentCollection)} was archived with no words in it.</p></div>`
        return
    }
    if (myCards.length === 0) {
        // Three panes: what an empty collection is for, and the two ways to fill it.
        if (panes() && document.documentElement.hasAttribute("data-panes")) {
            grid.innerHTML = `<div class="empty-coll" role="status">
                <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="13" height="15" rx="2"/><path d="M8 3h11a1 1 0 0 1 1 1v13"/><path d="M10.5 11v5M8 13.5h5"/></svg>
                <h2>${esc(app.currentCollection ?? "")} has no words yet</h2>
                <p>Find a word in the dictionary and add it, or start from an example collection.</p>
                <div class="empty-coll-acts"><button type="button" class="btn btn-primary" onclick="document.getElementById('bar-search-input')?.focus()">Find or add a word</button><button type="button" class="btn btn-secondary" onclick="window.newCollection()">Choose an example collection</button></div>
            </div>`
            return
        }
        if (app.collectionListView) {
            grid.innerHTML = `<div class="list-table">${LIST_ADD}</div>`
        } else {
            grid.innerHTML = addBoxHtml
        }
        return
    }

    if (app.collectionListView) {
        // Three panes, Edit list: a checkbox and a handle on each row, the bar for the ticked (edit-list.ts).
        if (editListShown()) {
            const sorted = sortCards(myCards)
            const movable = listSort().key === "added"
            grid.innerHTML = `<div class="list-detail el-list">${pickHeadHtml()}<div class="ld-rows">${sorted.map((c) => (isPendingDelete(c.id) ? pickRowHtml(c) : editRowHtml(c, pickCells(c), movable))).join("")}</div></div>${selectionBarHtml()}`
            markMixed()
            return
        }
        clearSelection()
        // The rows only pick: the card floats over them (a page of its own on
        // a phone). No row edits in place at any width.
        if (listDetailShown()) {
            const sorted = sortCards(myCards)
            grid.innerHTML = listDetailHtml(sorted, `${pickHeadHtml()}<div class="ld-rows">${sorted.map((c) => cardListHtml(c)).join("")}</div>${canAdd() ? LIST_ADD : ""}`, sorted.map((c) => cardHtml(c)).join(""))
            afterListDetail()
            return
        }
        const list = `${listToolbar()}<div class="list-table${app.printSelectionMode ? " selecting" : ""}">${LIST_HEAD}${myCards.map((c) => cardListHtml(c)).join("")}${canAdd() ? LIST_ADD : ""}</div>`
        if (listDetailShown()) {
            grid.innerHTML = listDetailHtml(myCards, list, myCards.map((c) => cardHtml(c)).join(""))
            afterListDetail()
        } else grid.innerHTML = list
    } else if (editListShown()) {
        // Edit in Cards view: the same as Edit list, the words as cards. A
        // box on each to tick, select-all above, the same bar for the ticked.
        grid.innerHTML = `<div class="el-cards">${editHeadHtml(myCards, `<span class="el-all-label" aria-hidden="true">Select all</span>`)}<div class="el-card-grid">${myCards.map((c) => (isPendingDelete(c.id) ? cardHtml(c) : editCardHtml(c, cardHtml(c, "both", { still: true })))).join("")}${canAdd() ? `<div class="el-keep" aria-hidden="true" inert>${addBoxHtml}</div>` : ""}</div></div>${selectionBarHtml()}`
        markMixed()
    } else {
        grid.innerHTML =
            myCards.map((c) => cardHtml(c)).join("") +
            (canAdd() ? addBoxHtml : "")
    }
}

export function viewSwitchHtml(): string {
    return `<div class="seg-control view-switch" role="group" aria-label="Show cards as">
        <button type="button" id="view-btn-card" aria-pressed="${!listShown()}" onclick="window.setCollectionView('card')" title="Cards" aria-label="Cards">${ICON_GRID}<span class="vs-label">Cards</span></button>
        <button type="button" id="view-btn-list" aria-pressed="${listShown()}" onclick="window.setCollectionView('list')" title="List" aria-label="List">${ICON_LIST}<span class="vs-label">List</span></button>
    </div>`
}
;(globalThis as any).rerenderCurrentView = () => rerenderCurrentView()
export function rerenderCurrentView() {
    if (app.currentView === "collection") renderMyCards()
    else if (app.currentView === "archive") renderCollectionGrid("archived-collections-grid", app.archivedCollections, true)
    else if (app.currentView === "progress") (window as any).renderProgress?.() // after a sync, say
    else renderCollections()
}
export function syncViewSwitch() {
    document.getElementById("view-btn-card")?.setAttribute("aria-pressed", String(!listShown()))
    document.getElementById("view-btn-list")?.setAttribute("aria-pressed", String(listShown()))
}

/** The bars' switches (the 字 style, Cards/List) show the current state. */
export function updateToggles() {
    renderBars()
}

// After studying, the header's Study badge and the cards show the new state.
;(window as any).rerenderAfterStudy = () => renderMyCards()

// ── All my cards ────────────────────────────────────────────────────────────
// Every word of every collection, once (a word in two collections is one
// word: its progress is one), as the list's rows with the word's card
// floating over them. The cards here are to look at; a word is edited in a
// collection, which its card names and opens.
const allCardsList = () => oneCardPerWord(Object.values(app.collections).flatMap((c: any) => c.cards))
;(window as any).collectionsOfCard = (c: any) => collectionsOf(c)
;(window as any).allCardsCount = () => {
    const n = allCardsList().length
    return `${n} ${n === 1 ? "word" : "words"}`
}
;(window as any).renderAllCards = () => {
    const grid = document.getElementById("all-cards-grid")
    if (!grid) return
    renderBars()
    const cards = sortCards(allCardsList())
    if (!cards.length) {
        grid.innerHTML = `<div class="empty-coll" role="status"><h2>No cards yet</h2><p>Words you add to a collection show here, every one once.</p></div>`
        return
    }
    grid.innerHTML = listDetailHtml(cards, `${pickHeadHtml()}<div class="ld-rows">${cards.map((c) => pickRowHtml(c)).join("")}</div>`, cards.map((c) => cardHtml(c)).join(""))
    afterListDetail()
}
/** The collections a word is in (the All my cards page names them). */
export const collectionsOf = (c: any) => Object.keys(app.collections).filter((k) => app.collections[k]!.cards.some((x: any) => inUse(x) && x.simp === c.simp && (x.pinyin ?? "") === (c.pinyin ?? "")))
