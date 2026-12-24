import { collectionProgressHtml, homeProgressHtml } from "./progress.ts"
import { cardFace } from "./meanings.ts"
import { collectionTitleAttrs } from "./editor.ts"
import { searchPageHtml } from "./search-page.ts"
import { renderBars } from "./bars.ts"
import { ICON_STUDY, quizAllBadge, studyBadge, whenText } from "./study.ts"
import { dueAt, isKnown, isStruggling, KNOWN_STABILITY_DAYS, lapsesOf, memoryStrength, recallNow, stabilityOf } from "./review.ts"
import { hskLabel, officialHsk } from "./hsk.ts"
import { app, getMyCards, listShown } from "./state.ts"
import type { Collection } from "./storage.ts"
import { PREF_KEYS } from "./prefs.ts"
import { ICON_ARROW_LEFT, ICON_EDIT, ICON_X, ICON_EYE, ICON_EYE_OFF, ICON_GRID, ICON_LIST, ICON_PALETTE, ICON_SPEAKER, esc, formatEnglish, uiIconButton, ICON_CHECK, openMeanings } from "./ui.ts"
import { runTransition } from "./transitions.ts"
import { isCardSelectedForPrint, updatePrintArea } from "./print.ts"
import { cardEditorHtml, keepEditorAcrossRedraw, rowEditorHtml } from "./editor.ts"
import { isPendingDelete } from "./pending-delete.ts"

// `preview` cards (in Settings) are not clickable and take no part in view
// transitions, so their names never clash with the real card's.
/** A word found while searching (search-page.ts): in the collection
 *  already, added during this search, or not in it (drawn dashed). */
export type SearchResult = { state: "in" | "added" | "ghost"; key: string }
// Its button, on the card's bottom edge like the editor's (none if it was
// in the collection before the search).
export function resultPillHtml(r: SearchResult, word: string): string {
    if (r.state === "in") return ""
    const add = r.state === "ghost"
    return `<div class="sr-pill"><button type="button" class="btn ${add ? "btn-primary" : "btn-secondary"}" data-sr="${add ? "add" : "undo"}" data-key="${esc(r.key)}" aria-label="${add ? "Add" : "Undo adding"} ${esc(word)}">${add ? "＋ Add" : "Undo"}</button></div>`
}

export function cardHtml(
    c: any,
    side: "front" | "back" | "both" = "both",
    { preview = false, result }: { preview?: boolean; result?: SearchResult } = {},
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

    const pinyinToShow = c.customPinyin || c.pinyin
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
                <div class="card-field-label">Translation</div>
                <div class="card-field-value english-value" style="font-size: 1.3rem">${formatEnglish(c, false)}</div>
            </div>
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
        const editable = !checkboxMode && !preview

        const isHidden = !!c.hidden
        const deleting = !preview && isPendingDelete(c.id)
        const editing = !preview && !deleting && (c.id === app.editingCardId || app.editingCollection)
        return `
        <div class="card-wrapper mode-both ${isHidden ? "card-hidden" : ""}${editing ? " is-editing-wrap" : ""}${deleting ? " is-pending-delete" : ""}${result ? ` sr-card sr-${result.state}` : ""}" ${result ? `data-sr-key="${esc(result.key)}"` : `data-id="${cardId}"`} style="${isHidden && !app.showHiddenCards && !app.editingCollection ? "display:none" : ""};${preview ? "" : ` --vt-name: card-${cardId}`}">
            <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
                <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
            </div>
            ${editable && !editing ? `<button type="button" class="card-speak" data-action="speak" title="Hear it" aria-label="Hear ${esc(c.simp)}">${ICON_SPEAKER}</button>` : ""}
            ${deleting ? pendingDeleteHtml(c) : ""}
            ${editing ? cardEditorHtml(c) : `<div class="card ui-card-combined" ${editable && !deleting ? `role="button" tabindex="0" data-action="edit-card" aria-label="Edit ${esc(c.simp)}"` : checkboxMode ? `role="button" tabindex="0" data-action="select-card" aria-pressed="${isSelected}" aria-label="Print ${esc(c.simp)}"` : ""} style="${checkboxMode ? "cursor: pointer;" : ""} ${isHidden ? "opacity: 0.5;" : ""}">
                ${isHidden && app.showHiddenCards ? `<div class="card-hide-status-icon" style="position: absolute; top: 10px; left: 10px; z-index: 5; color: var(--secondary); background: var(--card-bg); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 4px var(--shadow);">${ICON_EYE_OFF}</div>` : ""}
                ${hskLabel(c) ? `<div class="hsk-badge">${hskLabel(c)}</div>` : ""}
                <div lang="zh-Hans" class="big-char-ui" style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
                <div class="card-rule"></div>
                <div class="card-field">
                    <div class="card-field-label">Pinyin</div>
                    <div class="card-field-value" lang="zh-Latn-pinyin" data-field="pinyin" style="font-size: calc(2rem * var(--ui-pinyin, 1)); color: var(--primary)">${esc(pinyinToShow)}</div>
                </div>
                <div class="card-field">
                    <div class="card-field-label">Translation</div>
                    <div class="card-field-value english-ui" data-field="translation" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${formatEnglish(c, true, openMeanings.has(c.id))}</div>
                </div>
                ${hasNotes ? `<div class="card-field" style="margin-top:5px"><div class="card-field-label">Note</div><div class="card-field-value" data-field="note" style="font-size: calc(1.1rem * var(--ui-notes, 1)); font-weight: normal; color: var(--secondary);">${esc(c.notes)}</div></div>` : ""}
                ${result ? resultPillHtml(result, c.simp) : ""}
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
        grid.innerHTML = collectionListHtml(keys, map, isArchive)
        return
    }

    let html = keys
        .map((k) => {
            const total = map[k]!.cards.length
            const hidden = map[k]!.cards.filter((c) => c.hidden).length
            let countStr =
                hidden > 0
                    ? `${total} ${total === 1 ? "card" : "cards"} (${hidden} hidden)`
                    : `${total} ${total === 1 ? "card" : "cards"}`

            if (isArchive) {
                countStr = `${total} archived Cards`
            }

            return `
            <div class="collection-card" role="button" tabindex="0" data-action="${isArchive ? "archived-options" : "open-collection"}" data-name="${esc(k)}">
                <div class="collection-card-title" data-collection="${esc(k)}">${esc(k)}</div>
                <div class="collection-card-count">${countStr}</div>
                ${isArchive ? `<div class="card-archived-banner">archived</div>` : collectionProgressHtml(map[k]!.cards)}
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
export function collectionListHtml(keys: string[], map: Record<string, Collection>, isArchive: boolean): string {
    const rows = keys
        .map((k) => {
            const col = map[k]!
            const total = col.cards.length
            const hidden = col.cards.filter((c) => c.hidden).length
            return `<div class="list-row coll-row" role="button" tabindex="0" data-action="${isArchive ? "archived-options" : "open-collection"}" data-name="${esc(k)}">
                <div class="coll-name" data-collection="${esc(k)}">${esc(k)}${isArchive ? "" : collectionProgressHtml(col.cards)}</div>
                <div class="coll-count">${total}${hidden ? ` (${hidden} hidden)` : ""}</div>
                <div class="coll-date">${formatChanged(col.lastModified || col.createdAt || 0)}</div>
            </div>`
        })
        .join("")
    const head = `<div class="list-row list-head coll-row" aria-hidden="true"><div>Collection</div><div>Cards</div><div>Last changed</div></div>`
    if (isArchive && keys.length === 0) return ARCHIVE_EMPTY
    const add = isArchive ? "" : `<button type="button" class="list-add" onclick="window.newCollection()">＋ New collection</button>`
    return `<div class="list-table">${keys.length ? head : ""}${rows}${add}</div>`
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
/** A card's row; `spacer`: the copy under its editor, unseen and inert. */
function rowHtml(c: any, spacer = false): string {
    const cardId = esc(c.id || "")
    const isHidden = !!c.hidden
    const isSelected = isCardSelectedForPrint(c.id)
    const checkboxMode = app.printSelectionMode
    const deleting = isPendingDelete(c.id)
    const attrs = spacer
        ? 'aria-hidden="true" inert'
        : `data-id="${cardId}" ${deleting ? "" : checkboxMode ? `role="button" tabindex="0" data-action="select-card" aria-pressed="${isSelected}"` : `role="button" tabindex="0" data-action="edit-card"`}
         style="${isHidden && !app.showHiddenCards && !app.editingCollection ? "display:none;" : ""} --vt-name: card-${cardId}"`
    return `
    <div class="list-row cl-row${spacer ? " cl-spacer" : ""}${isHidden ? " card-hidden" : ""}${checkboxMode ? " in-selection" : ""}${deleting ? " is-pending-delete" : ""}"
         ${attrs}>
        <div class="print-checkbox-wrapper ${checkboxMode ? "show" : ""}">
            <input type="checkbox" class="print-checkbox" ${isSelected ? "checked" : ""} data-action="toggle-print" aria-label="Select ${esc(c.simp)} for printing">
        </div>
        <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="cl-pinyin" data-field="pinyin">${esc(c.customPinyin || c.pinyin)}</div>
        <div class="cl-english" data-field="translation">${formatEnglish(c, true, openMeanings.has(c.id))}</div>
        <div class="cl-note" data-field="note">${c.notes ? `<span>${esc(c.notes)}</span>` : ""}</div>
        <div class="cl-mem">${memoryMeterHtml(c)}</div>
        <div class="cl-hsk">${hskLabel(c) ? `<span class="hsk-tag">${hskLabel(c)}</span>` : ""}</div>
        ${deleting ? pendingDeleteHtml(c) : ""}
    </div>`
}
/** Words to look at, not to edit, as the list view's rows (the quiz's "to
 *  look at again"): characters, pinyin and the main meanings. Their table is
 *  narrow, so its container query gives them the two-line layout. No
 *  strength meter: right after an answer every word reads as well known,
 *  missed ones included. */
export function wordRowsHtml(cards: any[]): string {
    const row = (c: any) => `<div class="list-row cl-row">
        <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="cl-pinyin">${esc(c.customPinyin || c.pinyin)}</div>
        <div class="cl-english">${formatEnglish(c, false)}</div>
    </div>`
    return `<div class="list-table word-rows">${cards.map(row).join("")}</div>`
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
    <div class="list-row cl-row sr-card sr-${r.state}" data-sr-key="${esc(r.key)}">
        <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="cl-pinyin">${esc(c.customPinyin || c.pinyin)}</div>
        <div class="cl-english">${formatEnglish(c, true)}</div>
        <div class="cl-note">${c.notes ? `<span>${esc(c.notes)}</span>` : ""}</div>
        <div class="cl-mem">${r.state === "ghost" ? "" : memoryMeterHtml(c)}</div>
        <div class="cl-hsk">${hskLabel(c) ? `<span class="hsk-tag">${hskLabel(c)}</span>` : ""}</div>
        ${resultCellHtml(r, c.simp)}
    </div>`
}
// A result row's Add or Undo: a column of its own at the row's end (the
// pill over a card's edge would cover the HSK tag here). Every result row
// has the cell, so the columns line up; the button holds both labels, so
// Add ↔ Undo keeps its width (.btn-swap).
function resultCellHtml(r: SearchResult, word: string): string {
    if (r.state === "in") return `<div class="sr-act"></div>`
    const add = r.state === "ghost"
    return `<div class="sr-act"><button type="button" class="btn ${add ? "btn-primary" : "btn-secondary"}" data-sr="${add ? "add" : "undo"}" data-key="${esc(r.key)}" aria-label="${add ? "Add" : "Undo adding"} ${esc(word)}"><span class="btn-swap" aria-hidden="true"><span class="btn-label"${add ? "" : " hidden"}>＋ Add</span><span class="btn-label"${add ? " hidden" : ""}>Undo</span></span></button></div>`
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
export const LIST_HEAD = `<div class="list-row list-head cl-row" aria-hidden="true"><div lang="zh-Hans" class="cl-hanzi">Hanzi</div><div lang="zh-Latn-pinyin" class="cl-pinyin">Pinyin</div><div class="cl-english">Translation</div><div class="cl-note">Note</div><div class="cl-mem">Memory</div><div class="cl-hsk">HSK</div></div>`
export const LIST_ADD = `<button type="button" class="list-add" onclick="window.openAddModal()">＋ Add cards</button>`
// Row size for the list view (percent; scales the whole row: characters, text, padding), separate from the card text sizes.
export function listScale(): number {
    const v = Number(localStorage.getItem(PREF_KEYS.listScale))
    return v >= 70 && v <= 200 ? v : 100
}
export function applyListScale() {
    document.documentElement.style.setProperty("--list-scale", String(listScale() / 100))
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
    const t = document.createElement("template")
    t.innerHTML = (app.collectionListView ? cardListHtml(c) : cardHtml(c)).trim()
    const next = t.content.firstElementChild as HTMLElement | null
    if (!next) return
    // A list row becoming its editor grows to its height instead of jumping:
    // the editor over the row grows from the row's height (nothing below
    // moves); a row in the flow (the whole collection edited) grows itself,
    // and the rows below glide.
    const before = app.collectionListView ? el.getBoundingClientRect().height : 0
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
    const hidden = raw.filter((c) => c.hidden).length
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    if (app.showStruggling) return `${plural(raw.filter((c) => !c.hidden && !isPendingDelete(c.id) && isStruggling(c)).length, "word", "words")} to work on`
    if (app.showHiddenCards) return `${hidden} hidden ${hidden === 1 ? "card" : "cards"}`
    return hidden > 0 ? `${plural(total, "card", "cards")} (${hidden} hidden)` : plural(total, "card", "cards")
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
    if (v === "collection") {
        const ed = app.editingCollection
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" onclick="${ed ? "window.finishCollectionEditing(false)" : "window.showStartView()"}" title="${ed ? "Cancel changes" : "Back to collections"}" aria-label="${ed ? "Cancel changes" : "Back to collections"}">${ed ? ICON_X : ICON_ARROW_LEFT}${swapLabels(!ed, "Collections", "Cancel")}</button>`,
            head: `<div class="ch-mid">${ed ? `<h1 class="ch-title ch-title-edit" id="collection-title-input" ${collectionTitleAttrs()}>${esc(app.currentCollection)}</h1>` : `<h1 class="ch-title" id="collection-title-text" onclick="window.editCurrentCollection()" title="Edit collection">${esc(app.currentCollection)}</h1>`}<div class="ch-count" id="card-count">${cardCountText()}</div></div>`,
            edit: `<button type="button" class="btn ${ed ? "btn-primary is-done" : "btn-secondary"} bar-btn ch-btn ch-edit" onclick="${ed ? "window.finishCollectionEditing(true)" : "window.editCurrentCollection()"}" title="${ed ? "Save changes" : "Edit collection"}" aria-label="${ed ? "Save changes" : "Edit collection"}">${ed ? ICON_CHECK : ICON_EDIT}${swapLabels(!ed, "Edit", "Done")}</button>`,
        }
    }
    if (v === "progress" || v === "archive")
        return {
            nav: `<button type="button" class="btn btn-secondary bar-btn ch-btn ch-back" id="btn-topbar-nav" onclick="window.showStartView()" title="Back to collections" aria-label="Back to collections">${ICON_ARROW_LEFT}<span class="btn-label">Collections</span></button>`,
            head: `<div class="ch-mid"><h1 class="ch-title">${v === "progress" ? "Progress" : "Archive"}</h1></div>`,
            edit: "",
        }
    // Home: nothing to go back to; the app's name in the way back's place.
    return { nav: `<button type="button" class="bar-logo" onclick="window.showStartView()" title="Collections">Chinese Cards</button>`, head: "", edit: "" }
}

function drawMyCards() {
    const grid = document.getElementById("my-cards-grid")

    const rawCards = [...getMyCards()].sort(
        (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    )

    let myCards = rawCards
    if (app.showHiddenCards) {
        myCards = rawCards.filter((c) => c.hidden)
        if (myCards.length === 0 && rawCards.length > 0) {
            app.showHiddenCards = false
            myCards = rawCards
        }
    }
    if (app.showStruggling) {
        myCards = rawCards.filter((c) => !c.hidden && isStruggling(c))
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

    if (myCards.length === 0 && !app.showHiddenCards) {
        if (app.collectionListView) {
            grid.innerHTML = `<div class="list-table">${LIST_ADD}</div>`
        } else {
            grid.innerHTML = addBoxHtml
        }
        return
    }

    if (app.collectionListView) {
        grid.innerHTML = `${listToolbar()}<div class="list-table${app.printSelectionMode ? " selecting" : ""}">${LIST_HEAD}${myCards.map((c) => cardListHtml(c)).join("")}${app.showHiddenCards || app.showStruggling ? "" : LIST_ADD}</div>`
    } else {
        grid.innerHTML =
            myCards.map((c) => cardHtml(c)).join("") +
            (app.showHiddenCards || app.showStruggling ? "" : addBoxHtml)
    }
}

export function viewSwitchHtml(): string {
    return `<div class="seg-control view-switch" role="group" aria-label="Show cards as">
        <button type="button" id="view-btn-card" aria-pressed="${!listShown()}" onclick="window.setCollectionView('card')" title="Cards" aria-label="Cards">${ICON_GRID}<span class="vs-label">Cards</span></button>
        <button type="button" id="view-btn-list" aria-pressed="${listShown()}" onclick="window.setCollectionView('list')" title="List" aria-label="List">${ICON_LIST}<span class="vs-label">List</span></button>
    </div>`
}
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
