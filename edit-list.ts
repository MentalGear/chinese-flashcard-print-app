// ── Editing a collection's list (three panes) ──────────────────────────────
// Edit list turns the rows into a list to work on: a checkbox in front of
// each word, a handle at its end to move it, the header's checkbox for all.
// Words ticked get a bar at the bottom of the page: Move to…, Copy to…,
// Print, Remove from list, and ✕ to clear. Moving, copying and removing
// happen at once, each with Undo (toast.ts). The name is edited in the bar
// (render.ts pageHead); Done ends it all. The words themselves are edited
// on their cards, outside Edit list.
import { app, getMyCards } from "./state.ts"
import { checkBox, esc, quoted } from "./ui.ts"
import { saveState } from "./persist.ts"
import { runTransition } from "./transitions.ts"
import { renderMyCards } from "./render.ts"
import { keepOwn, restoreOwn, wordKey } from "./memory.ts"
import { inUse } from "./pending-delete.ts"
import { showUndo } from "./toast.ts"
import { updatePrintArea } from "./print.ts"

const selected = new Set<string>()
// Edit list at every width (not each row as an editor, as it once was below three panes)
// Edit is one mode in both views: ticked words and the bar for them (rows in
// List, cards in Cards).
export const editListShown = () => app.editingCollection && app.currentView === "collection"

const GRIP = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>`
const box = (on: boolean | "mixed") => checkBox(on) // the one checkbox (ui.ts)

/** The header: the checkbox for every word, then the columns. */
export function editHeadHtml(cards: any[], sortCols: string): string {
    const live = cards.filter(inUse)
    const n = live.filter((c) => selected.has(c.id)).length
    const all: boolean | "mixed" = n === 0 ? false : n === live.length ? true : "mixed"
    return `<div class="ld-head el-head"><label class="el-check"><input type="checkbox" data-el-all aria-label="Select every word" aria-checked="${all}"${all === true ? " checked" : ""}>${box(all)}</label>${sortCols}<span></span></div>`
}
/** A card in Edit (Cards view): the same box as a row's, over its corner; a
 *  click anywhere on it ticks it too. */
export function editCardHtml(c: any, card: string): string {
    const on = selected.has(c.id)
    const id = esc(c.id)
    return `<div class="el-card el-row-like" data-row="${id}" aria-selected="${on}">
        <label class="el-check"><input type="checkbox" data-el-pick="${id}" aria-label="Select ${esc(c.simp)}"${on ? " checked" : ""}>${box(on)}</label>
        ${card}
    </div>`
}
/** A row: its checkbox, the word's columns (as the list has them), its handle. */
export function editRowHtml(c: any, cells: string, movable: boolean): string {
    const on = selected.has(c.id)
    const id = esc(c.id)
    return `<div class="list-row ld-row el-row" data-row="${id}" aria-selected="${on}" style="--vt-name: row-${id}">
        <label class="el-check"><input type="checkbox" data-el-pick="${id}" aria-label="Select ${esc(c.simp)}"${on ? " checked" : ""}>${box(on)}</label>
        ${cells}
        ${movable ? `<button type="button" class="el-grip" data-el-move="${id}" aria-label="Move ${esc(c.simp)}: drag, or press ↑ or ↓" title="Drag to move">${GRIP}</button>` : "<span></span>"}
    </div>`
}
/** The bar for the words ticked, at the page's foot. */
export function selectionBarHtml(): string {
    const n = [...selected].filter((id) => getMyCards().some((c) => c.id === id && inUse(c))).length
    if (!n) return ""
    const others = Object.keys(app.collections).filter((k) => k !== app.currentCollection).length
    const btn = (act: string, label: string, extra = "") => `<button type="button" class="el-act${act === "remove" ? " el-danger" : ""}" data-el-act="${act}"${extra}>${label}</button>`
    return `<div class="el-bar" role="toolbar" aria-label="${n} ${n === 1 ? "word" : "words"} selected">
        <span class="el-n">${n} selected</span>
        ${others ? btn("move", "Move to…", ' popovertarget="el-dest" data-dest="move"') + btn("copy", "Copy to…", ' popovertarget="el-dest" data-dest="copy"') : ""}
        ${btn("print", "Print")}${btn("remove", "Remove from list")}
        <span class="el-sep" aria-hidden="true"></span>
        <button type="button" class="el-clear" data-el-act="clear" aria-label="Clear the selection"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`
}
export function clearSelection() {
    selected.clear()
}

let destKind: "move" | "copy" = "move"
function destMenuHtml(): string {
    const others = Object.keys(app.collections).filter((k) => k !== app.currentCollection)
    return others.map((k) => `<button type="button" class="btn btn-secondary bar-btn" role="menuitem" data-el-dest="${esc(k)}"><span class="bar-label">${esc(k)}</span></button>`).join("")
}

const redraw = () => runTransition(() => renderMyCards(), "cards")
const pickedCards = () => getMyCards().filter((c) => selected.has(c.id) && inUse(c))

/** Moves or copies the words ticked to another collection; a word already
 *  there isn't added twice. Undo puts it all back. */
function sendTo(dest: string, kind: "move" | "copy") {
    const from = app.currentCollection
    if (!from || !app.collections[dest] || !app.collections[from]) return
    const src = app.collections[from]!, to = app.collections[dest]!
    const cards = pickedCards()
    const there = new Set(to.cards.map((c: any) => wordKey(c)))
    const fresh = cards.filter((c) => !there.has(wordKey(c))).map((c) => (kind === "copy" ? { ...structuredClone(c), id: crypto.randomUUID(), addedAt: Date.now() } : c))
    const srcBefore = [...src.cards], toBefore = [...to.cards]
    to.cards = [...fresh, ...to.cards]
    if (kind === "move") src.cards = src.cards.filter((c: any) => !selected.has(c.id))
    src.lastModified = to.lastModified = Date.now()
    saveState()
    selected.clear()
    redraw()
    const n = cards.length
    showUndo(`${kind === "move" ? "Moved" : "Copied"} ${n} ${n === 1 ? "word" : "words"} to ${quoted(dest)}`, () => {
        if (app.collections[from]) app.collections[from]!.cards = srcBefore
        if (app.collections[dest]) app.collections[dest]!.cards = toBefore
        src.lastModified = to.lastModified = Date.now()
        saveState()
        redraw()
    })
}
/** Takes the words ticked out of the collection at once, with Undo. Each
 *  word keeps what was made of it (memory.ts keepOwn), as Delete does. */
function removePicked() {
    const name = app.currentCollection
    const col = name ? app.collections[name] : null
    if (!col) return
    const before = [...col.cards]
    const gone = pickedCards()
    for (const c of gone) keepOwn(app.memory, c)
    col.cards = col.cards.filter((c: any) => !selected.has(c.id))
    col.lastModified = Date.now()
    saveState()
    selected.clear()
    redraw()
    showUndo(`Removed ${gone.length} ${gone.length === 1 ? "word" : "words"} from ${quoted(name)}`, () => {
        const now = app.collections[name!]
        if (!now) return
        for (const c of gone) restoreOwn(app.memory, c)
        now.cards = before
        now.lastModified = Date.now()
        saveState()
        redraw()
    })
}
/** Prints the words ticked: the print dialog, for them only. */
let printingPicked = false
function printPicked() {
    app.selectedForPrint = new Set(pickedCards().map((c) => c.id))
    app.printSelectionMode = true
    printingPicked = true
    updatePrintArea()
    ;(window as any).openPrintDialog()
}
function afterPrintDialog() {
    if (!printingPicked) return
    printingPicked = false
    app.printSelectionMode = false
    app.selectedForPrint.clear()
    updatePrintArea()
}

/** A word moved in the list's own order (newest first): it takes a place
 *  between its new neighbours, by the time it counts as added. */
function moveTo(id: string, to: number) {
    const col = app.currentCollection ? app.collections[app.currentCollection] : null
    if (!col) return
    const order = [...col.cards].sort((a: any, b: any) => (b.addedAt || 0) - (a.addedAt || 0))
    const from = order.findIndex((c: any) => c.id === id)
    if (from === -1 || to === from) return
    const [card] = order.splice(from, 1)
    order.splice(Math.max(0, Math.min(order.length, to)), 0, card)
    // newest first: give every card a time in its new order, kept apart by a millisecond
    const top = Math.max(Date.now(), ...order.map((c: any) => c.addedAt || 0))
    order.forEach((c: any, i: number) => (c.addedAt = top - i))
    col.lastModified = Date.now()
    saveState()
    redraw()
    refocus(`[data-el-move="${CSS.escape(id)}"]`)
}
/** Focus back on the control the redraw replaced (now, and after the transition's own redraw). */
function refocus(sel: string) {
    const go = () => document.querySelector<HTMLElement>(`#my-cards-grid ${sel}`)?.focus({ preventScroll: true })
    go()
    setTimeout(go, 60)
    setTimeout(go, 420)
}
/** The header box: a native "mixed" state, so it is announced as such. */
export function markMixed() {
    const all = document.querySelector<HTMLInputElement>("#my-cards-grid [data-el-all]")
    if (all) all.indeterminate = all.getAttribute("aria-checked") === "mixed"
}
const rowIndex = (id: string) => [...document.querySelectorAll<HTMLElement>("#my-cards-grid .el-row")].findIndex((r) => r.dataset.row === id)

export function setupEditList() {
    document.addEventListener("change", (e) => {
        const t = e.target as HTMLInputElement
        if (t.dataset.elPick) {
            const id = t.dataset.elPick
            if (t.checked) selected.add(id)
            else selected.delete(id)
            renderMyCards()
            refocus(`[data-el-pick="${CSS.escape(id)}"]`)
        } else if (t.hasAttribute("data-el-all")) {
            const live = getMyCards().filter(inUse)
            const all = live.every((c) => selected.has(c.id))
            if (all) selected.clear()
            else live.forEach((c) => selected.add(c.id))
            renderMyCards()
            refocus("[data-el-all]")
        }
    })
    document.addEventListener("click", (e) => {
        const t = e.target as HTMLElement
        const act = t.closest<HTMLElement>("[data-el-act]")
        if (act) {
            const a = act.dataset.elAct
            if (a === "move" || a === "copy") destKind = a
            else if (a === "clear") { selected.clear(); renderMyCards() }
            else if (a === "remove") removePicked()
            else if (a === "print") printPicked()
            return
        }
        const dest = t.closest<HTMLElement>("[data-el-dest]")?.dataset.elDest
        if (dest) return sendTo(dest, destKind)
        // a click on a row (not its controls) ticks it
        const row = t.closest<HTMLElement>("#my-cards-grid :is(.el-row, .el-card)")
        if (row && !t.closest("label, button, input")) {
            const id = row.dataset.row!
            if (selected.has(id)) selected.delete(id)
            else selected.add(id)
            renderMyCards()
        }
    })
    // the destinations, when Move to… or Copy to… opens them
    document.getElementById("el-dest")?.addEventListener("beforetoggle", (e: any) => {
        if (e.newState === "open") (e.target as HTMLElement).innerHTML = destMenuHtml()
    })
    // Esc leaves Edit list, keeping what was done (a menu or dialog takes it first)
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !editListShown()) return
        if (document.querySelector(".overlay.open, dialog[open], :popover-open")) return
        e.preventDefault()
        ;(window as any).finishCollectionEditing(true)
    })
    // ↑ ↓ on a handle move its word
    document.addEventListener("keydown", (e) => {
        const g = (e.target as HTMLElement).closest?.<HTMLElement>("[data-el-move]")
        if (!g || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
        e.preventDefault()
        const id = g.dataset.elMove!
        moveTo(id, rowIndex(id) + (e.key === "ArrowDown" ? 1 : -1))
    })
    // dragging a handle: the row follows the pointer; dropped, it takes the place it is over
    document.addEventListener("pointerdown", (e) => {
        const g = (e.target as HTMLElement).closest<HTMLElement>("[data-el-move]")
        if (!g || e.button !== 0) return
        const row = g.closest<HTMLElement>(".el-row")
        if (!row) return
        e.preventDefault()
        const rows = [...document.querySelectorAll<HTMLElement>("#my-cards-grid .el-row")]
        const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 })
        const y0 = e.clientY
        row.classList.add("is-dragging")
        g.setPointerCapture(e.pointerId)
        const move = (ev: PointerEvent) => (row.style.transform = `translateY(${ev.clientY - y0}px)`)
        const up = (ev: PointerEvent) => {
            g.removeEventListener("pointermove", move)
            g.removeEventListener("pointerup", up)
            g.removeEventListener("pointercancel", up)
            row.classList.remove("is-dragging")
            row.style.transform = ""
            const from = rows.indexOf(row)
            const y = mids[from]! + (ev.clientY - y0)
            let to = mids.filter((m, i) => i !== from && m < y).length
            if (ev.type === "pointerup" && to !== from) moveTo(row.dataset.row!, to)
        }
        g.addEventListener("pointermove", move)
        g.addEventListener("pointerup", up)
        g.addEventListener("pointercancel", up)
    })
    // the print dialog closed: printing the ticked words is over
    const closePrint = (window as any).closePrintDialog
    ;(window as any).closePrintDialog = () => {
        closePrint?.()
        afterPrintDialog()
    }
}
