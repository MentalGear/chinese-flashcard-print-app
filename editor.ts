import { dictionaryEntryFor, ensureEntriesFor, entriesFetched } from "./dictionary.ts"
import { readable, sameReading } from "./pinyin.ts"
import { hskLabel } from "./hsk.ts"
import { app, getMyCards, readOnly } from "./state.ts"
import { ICON_RESET, ICON_TRASH, MORE_DOTS, esc, formatEnglish, openMeanings, quoted } from "./ui.ts"
import { cardRowsHtml } from "./card-rows.ts"
import { cardFace, cardMeanings, composeMeanings, editorLines, newCardMeanings, type Line } from "./meanings.ts"
import { animateCards, runTransition } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { onOverlayOpen, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { memoryMeterHtml, redrawCard, renderMyCards } from "./render.ts"
import { markForDelete, undoDelete } from "./pending-delete.ts"
import { showUndo } from "./toast.ts"
import { listDetailShown, pickWord, pickedWord, stepOffRemoved, wordPageOpen } from "./list-detail.ts"

;(window as any).removeCard = (cardId: string) => {
    const colName = app.currentCollection
    if (!colName || !getMyCards().some((c) => c.id === cardId)) return
    // No question first: the card waits, faded, with Undo over it, and goes
    // for good when the collection is left (pending-delete.ts).
    if (app.editingCardId === cardId) finishEditing(true, false)
    // the card shown moves on to the next one (list-detail.ts); its row,
    // where Undo waits, is under the card (or off a phone's page), so Undo
    // is offered in a toast too
    const wasShown = stepOffRemoved(cardId)
    markForDelete(cardId, colName)
    runTransition(renderMyCards, "cards")
    const card = getMyCards().find((c) => c.id === cardId)
    if (wasShown && card) showUndo(`Removed ${card.simp} from ${quoted(colName)}`, () => (window as any).undoDelete(cardId))
}
;(window as any).undoDelete = (cardId: string) => {
    undoDelete(cardId)
    runTransition(renderMyCards, "cards")
}

// ── EDITING A CARD IN PLACE ─────────────────────────────────────────────
// Tapping a card turns that same card into its editor, where it is: the
// pinyin, meanings and note become editable in the card's own type, and
// Hide, Delete, Cancel and Done appear at its foot. In list view the row
// opens the same card editor below it. Done, Back or a click elsewhere
// keeps the changes; Cancel or Escape drops them.
// Data saved in another window, or arriving from another device, while a
// card is being edited: applied in order when the editor closes. A queue,
// not a slot: an update arriving after another must not replace it.
const pendingExternal: (() => void)[] = []
export function deferUntilEditorCloses(apply: () => void) {
    pendingExternal.push(apply)
}
export const externalPending = () => pendingExternal.length > 0

export { dictionaryEntryFor }

// The meanings, as checkboxes (show on the card) with editable text: the
// card's face first, exactly as on the card, in its order, the person's own
// meanings among them (meanings.ts editorLines); each of those lines can be
// moved up or down. The dictionary's other meanings wait, unticked, behind
// the same "…" chip, which slides them open; ticked, one joins the end of
// the face. So opening the editor moves nothing, and saving shows what it showed.
/** The meanings part of an editor, as it is now (a redraw while editing):
 *  `main`, the lines in the face's place, in order (switched off ones
 *  stay there until saved); a dictionary line's text and state. */
type MeaningsState = { main: Line[]; texts: Map<number, string>; on: Map<number, boolean> }
function meaningsEditorHtml(c: any, now?: CardEdits): string {
    const entry = dictionaryEntryFor(c)
    // A word the dictionary doesn't have: all its meanings are the person's
    // own, each a line to edit, and the blank line to add one.
    if (!entry && entriesFetched(c)) return `<ul class="definition-list ce-defs ce-own-only">${(now ? now.main.filter((l): l is string => typeof l === "string") : cardMeanings(c)).map(ownRow).join("")}</ul>${addMeaningHtml()}`
    // The dictionary couldn't be asked (offline before it loaded): as shown.
    if (!entry)
        return `<div class="ce-static">${formatEnglish(c, true)}</div>
           <p class="ce-hint">The dictionary isn't loaded, so the meanings can't be changed right now.</p>`
    const defs: string[] = entry.definitions
    let state: MeaningsState
    if (now) {
        state = { main: now.main, texts: new Map(now.defs.map((d) => [d.index, d.text])), on: new Map(now.defs.map((d) => [d.index, d.on])) }
    } else {
        const { on } = editorLines(c, defs)
        const overrides = c.definitionOverrides ?? {}
        const onSet = new Set(on)
        state = { main: on, texts: new Map(defs.map((d, i) => [i, overrides[i] || d])), on: new Map(defs.map((_, i) => [i, onSet.has(i)])) }
    }
    const inMain = new Set(state.main)
    const rest = defs.map((_, i) => i).filter((i) => !inMain.has(i))
    let n = 0
    const line = (l: Line) => (typeof l === "string" ? ownRow(l, ++n) : defRow(l, defs[l]!, state.texts.get(l) ?? defs[l]!, state.on.get(l) ?? false, ++n, true))
    // The card shows a "…" chip where this one is, or none: then this one
    // opens once the editor is settled, with the "Add a meaning" line, so
    // entering edit mode adds no row (CSS, .ce-more-late).
    const late = !cardFace(c).rest.length
    // The shown lines first, so they are numbered in the order they appear
    // (built after, the hidden ones took 1–3 and the shown ones 4–7).
    const mainHtml = state.main.filter((l) => typeof l === "string" || l < defs.length).map(line).join("")
    const more = rest.length
        ? // In the chip's own row, wrapped under it: shut, it adds no height
          // (a list item of its own would add the list's gap), and its lines
          // take no focus or click (inert), so Tab never lands on one unseen.
          `<li class="definition-item def-more ce-more${late ? " ce-more-late" : ""}">${late ? '<div class="ce-reveal ce-late-reveal"><div class="ce-reveal-inner">' : ""}<button type="button" class="def-more-chip" data-ce="more" aria-expanded="false" title="${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}" aria-label="Show ${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}">${MORE_DOTS}</button><div class="ce-reveal ce-more-reveal" inert><div class="ce-reveal-inner"><ul class="definition-list ce-defs">${rest.map((i) => defRow(i, defs[i]!, state.texts.get(i) ?? defs[i]!, state.on.get(i) ?? false, ++n, false)).join("")}</ul></div></div>${late ? "</div></div>" : ""}</li>`
        : ""
    // Open as the card's chip was, so starting to edit moves nothing; or
    // as the editor opened them (revealHidden), when it is drawn again.
    const open = rest.length > 0 && (openMeanings.has(c.id) || revealed.has(c.id))
    return `<ul class="definition-list ce-defs${open ? " is-more" : ""}">${mainHtml}${open ? more.replace('aria-expanded="false"', 'aria-expanded="true"').replace(" inert>", ">") : more}</ul>${addMeaningHtml()}`
}
// Editing a card shows every meaning, those it keeps behind its "…" chip
// too. They slide open in the editor's own opening, with its other parts:
// the text above them stays put, and nothing moves a second time (opened a
// moment later, they moved the buttons from under a tap meant for them).
// Not in collection Edit, where every card would grow at once. The cards they were opened
// in, so a redraw while editing (another window's save) keeps them open;
// folded again with the chip, they stay folded.
const revealed = new Set<string>()
function revealHidden(editors: Iterable<HTMLElement>) {
    for (const ed of editors) {
        const list = ed.querySelector<HTMLElement>(".ce-defs")
        // only the meanings behind the card's own "…" chip: a card without one
        // keeps its switched-off lines folded as before (.ce-more-late)
        const chip = list?.querySelector<HTMLElement>(':scope > .ce-more:not(.ce-more-late) [data-ce="more"]')
        if (!list || !chip || list.classList.contains("is-more")) continue
        list.classList.add("is-more")
        chip.setAttribute("aria-expanded", "true")
        list.querySelector(":scope > .ce-more .ce-more-reveal")?.removeAttribute("inert")
        const id = ed.closest<HTMLElement>("[data-id]")?.dataset.id
        if (id) revealed.add(id)
    }
}
const defRow = (i: number, original: string, text: string, on: boolean, n: number, movable: boolean) => `<li class="definition-item ce-def ce-restorable${on ? "" : " is-off"}${movable ? " ce-movable" : ""}">
                    <span class="ce-def-check" role="checkbox" tabindex="0" data-index="${i}" aria-checked="${on}" aria-label="Show meaning ${n} on the card"></span>
                    <span class="ce-text ce-def-text" data-index="${i}" data-original="${esc(original)}" ${editableAttrs(`Meaning ${n}`)}${movable ? MOVE_KEYS : ""}>${esc(text)}</span>
                    ${restoreHtml(original, text)}
                    <span class="ce-move">${moveBtn("up")}${moveBtn("down")}</span>
                  </li>`
// Moving a line: ↑ and ↓ beside the line that has focus (CSS), or Alt+↑/↓
// in it. They sit past the end of the line's column, in the card's margin
// (index.html .ce-move): in the line they took its width, so a long meaning
// rewrapped; in the pill they took Hide and Delete's places, so a click
// meant for one could land on the other. Every line has them, shown only
// once it can move (.ce-movable), so a line that becomes movable needs no
// new markup. They take no focus: the line keeps it, caret and all.
const MOVE_KEYS = ' aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"'
const CHEVRON = (d: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
const moveBtn = (dir: "up" | "down") => `<button type="button" class="ce-move-btn" data-ce="${dir}" tabindex="-1" title="Move this meaning ${dir} (Alt+${dir === "up" ? "↑" : "↓"})" aria-label="Move this meaning ${dir}">${CHEVRON(dir === "up" ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6")}</button>`

// The person's own meanings: always on the card (emptying one removes it).
// Their slot is the checkbox's, empty, so the texts line up.
const ownRow = (text: string, n = 0) => `<li class="definition-item ce-def ce-own ce-movable">
                    <span class="ce-def-slot" aria-hidden="true"></span>
                    <span class="ce-text ce-own-text" ${editableAttrs(n ? `Meaning ${n}, your own` : "Your meaning")}${MOVE_KEYS}>${esc(text)}</span>
                    <span class="ce-move">${moveBtn("up")}${moveBtn("down")}</span>
                  </li>`
// Then a blank line to add one, after the list (inside it, even shut, it
// would add the list's gap). It opens while a meaning has focus once the
// editor is settled (CSS, .is-settled), so starting to edit, even by a
// meaning, moves nothing. Typing in it moves the text into a new
// meaning above, and the blank line stays last.
const addMeaningHtml = () => `<div class="ce-reveal ce-add-meaning"><div class="ce-reveal-inner"><div class="definition-item ce-def ce-own-line">
                    <span class="ce-def-slot" aria-hidden="true"></span>
                    <span class="ce-text ce-add-text" data-placeholder="Add a meaning" ${editableAttrs("Add a meaning")}></span>
                  </div></div></div>`

// A field changed from the dictionary's value gets ↺ at its end; pointing
// at it shows the original, tapping it opens the original with a Restore
// button underneath (so it works on touch too).
const restoreHtml = (original: string, current: string) =>
    `<button type="button" class="ce-restore" data-ce="restore" title="Original: ${esc(original)}" aria-label="Show the original: ${esc(original)}" aria-expanded="false" ${current.trim() === original.trim() ? "hidden" : ""}>↺</button>
     <div class="ce-orig" hidden><span class="ce-orig-label">Original</span> <span class="ce-orig-value">${esc(original)}</span><button type="button" class="ce-orig-use" data-ce="use-original">Restore</button></div>`

// ── Fields: the card's own text, made editable ─────────────────────────────
// A field in the editor is the same kind of element, with the same classes
// and sizes, as the text the card shows: a <div> or <span> that becomes
// editable, not a form control put in its place. Form controls are drawn by
// each browser in its own way (padding, line height, vertical centring), so
// a text line and an input can only be matched per browser; the same element
// is the same in every browser, and nothing moves when editing starts.
// Underlines are painted (a background), never borders, for the same reason.
const EDITABLE = (() => {
    const d = document.createElement("div")
    d.contentEditable = "plaintext-only"
    return d.contentEditable === "plaintext-only" ? "plaintext-only" : "true"
})()
const editableAttrs = (label: string, multiline = false) =>
    `contenteditable="${EDITABLE}" role="textbox" aria-label="${label}" spellcheck="false"${multiline ? ' aria-multiline="true"' : ""}`
/** The collection's name while it is edited: the title itself, editable
 *  (same element and type as when it isn't, so nothing moves). */
export const collectionTitleAttrs = () => editableAttrs("Collection name")
const titleEl = () => document.querySelector<HTMLElement>("#collection-title-input")
/** A field's text (a note keeps its line breaks). */
export function fieldText(el: Element | null | undefined): string {
    if (!el) return ""
    const t = el.classList.contains("ce-note") ? (el as HTMLElement).innerText : (el.textContent ?? "")
    return t.replace(/\u00a0/g, " ")
}
function setFieldText(el: Element, text: string) {
    el.textContent = text
}
const isOn = (toggle: Element | null | undefined) => toggle?.getAttribute("aria-checked") === "true"
/** Whether the card would still show a meaning without this toggle's one. */
function otherMeaningShown(toggle: Element): boolean {
    const ed = toggle.closest(".is-editing")
    if (!ed) return true
    const others = [...ed.querySelectorAll(".ce-def-check")].some((t) => t !== toggle && isOn(t))
    const own = [...ed.querySelectorAll(".ce-own-text")].some((t) => fieldText(t).trim())
    return others || own
}
/** The meanings part of an editor, drawn again from what it holds now (a
 *  redraw: the card's saved lines would undo any moving and ticking). */
function setMeanings(ed: HTMLElement, card: any, edits: CardEdits) {
    const box = ed.querySelector<HTMLElement>('[data-field="translation"], .ce-cell-english')
    if (box && dictionaryEntryFor(card)) box.innerHTML = meaningsEditorHtml(card, edits)
}
/** Each line's name says where it is (Meaning 1, 2, …), after a move. */
function relabel(ed: Element) {
    let n = 0
    for (const row of ed.querySelectorAll(".ce-def:not(.ce-own-line)")) {
        n++
        const text = row.querySelector(".ce-text")
        if (row.classList.contains("ce-own")) text?.setAttribute("aria-label", `Meaning ${n}, your own`)
        else {
            text?.setAttribute("aria-label", `Meaning ${n}`)
            row.querySelector(".ce-def-check")?.setAttribute("aria-label", `Show meaning ${n} on the card`)
        }
    }
}
/** The face's lines in an editor's list (not the "…" chip's row). */
const faceRows = (list: Element) => [...list.children].filter((r) => r.classList.contains("ce-def"))
/** Moves a line one place up or down among the face's lines, sliding the
 *  two that swap (FLIP); nothing else moves. The line moved keeps focus:
 *  its neighbour is the one taken out and put back. */
function moveLine(row: HTMLElement, dir: -1 | 1) {
    const list = row.parentElement
    if (!list) return
    const rows = faceRows(list)
    const other = rows[rows.indexOf(row) + dir] as HTMLElement | undefined
    if (!other) return
    slide([row, other], () => list.insertBefore(other, dir < 0 ? row.nextSibling : row))
    relabel(row.closest(".is-editing") ?? list)
}
/** Changes the DOM, then slides these elements from where they were. */
function slide(els: HTMLElement[], change: () => void) {
    const before = els.map((el) => el.getBoundingClientRect().top)
    change()
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    els.forEach((el, k) => {
        const dy = before[k]! - el.getBoundingClientRect().top
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.4, 0, .2, 1)" })
    })
}
/** Typing in the blank line: its text becomes a new meaning above it, with
 *  the caret, and the blank line empties again. */
function addMeaningFrom(add: HTMLElement) {
    const text = fieldText(add)
    if (!text.trim()) return
    const ed = add.closest(".is-editing")
    const list = ed?.querySelector(".ce-defs")
    if (!ed || !list) return
    const t = document.createElement("template")
    t.innerHTML = ownRow(text)
    const row = t.content.firstElementChild as HTMLElement
    list.insertBefore(row, list.querySelector(":scope > .ce-more"))
    relabel(ed)
    setFieldText(add, "")
    const field = row.querySelector<HTMLElement>(".ce-own-text")!
    field.focus({ preventScroll: true })
    const r = document.createRange()
    r.selectNodeContents(field)
    r.collapse(false)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(r)
}
function setOn(toggle: Element, on: boolean) {
    toggle.setAttribute("aria-checked", String(on))
    toggle.closest(".ce-def")?.classList.toggle("is-off", !on)
}
/** The caret in a field, as character offsets (null: not in it). */
function caretIn(el: Element): [number, number] | null {
    const sel = getSelection()
    if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return null
    const r = sel.getRangeAt(0)
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(r.startContainer, r.startOffset)
    const start = before.toString().length
    return [start, start + r.toString().length]
}
/** Puts the caret at a character offset (clamped to the text). */
function setCaret(el: HTMLElement, start: number, end = start) {
    const at = (offset: number): [Node, number] => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let left = offset
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const len = n.textContent?.length ?? 0
            if (left <= len) return [n, left]
            left -= len
        }
        return [el, el.childNodes.length]
    }
    const r = document.createRange()
    r.setStart(...at(start))
    r.setEnd(...at(Math.max(start, end)))
    const sel = getSelection()
    sel?.removeAllRanges()
    sel?.addRange(r)
}

const pinyinEditorHtml = (c: any, size: string) => `<div class="ce-pinyin-row ce-restorable">
                    <div ${app.editingCollection ? "" : 'id="ce-pinyin"'} class="card-field-value ce-text ce-pinyin" lang="zh-Latn-pinyin" data-field="pinyin" data-original="${esc(readable(c.pinyin || ""))}" style="font-size: ${size}; color: var(--primary)" ${editableAttrs("Pinyin")}>${esc(readable(c.customPinyin || c.pinyin || ""))}</div>
                    ${restoreHtml(readable(c.pinyin || ""), readable(c.customPinyin || c.pinyin || ""))}
                </div>`

const noteEditorHtml = (c: any, size: string) =>
    `<div ${app.editingCollection ? "" : 'id="ce-note"'} class="card-field-value ce-text ce-note" data-field="note" data-placeholder="Add a note" style="font-size: ${size}; font-weight: normal; color: var(--secondary)" ${editableAttrs("Note", true)}>${esc(c.notes || "")}</div>`

// Parts the card doesn't show when not editing (the buttons, an empty note)
// slide open rather than appear at once: the layout grows a frame at a time,
// so the cards below move smoothly instead of jumping.
const reveal = (html: string, extra = "") => `<div class="ce-reveal ${extra}"><div class="ce-reveal-inner">${html}</div></div>`

// The card's buttons: a pill on the card's bottom edge (Remove in red, as on
// a card while adding: it is the same act, and keeps the card's edits), over the gap below
// (index.html, EDITOR), so they take no room and nothing below moves. When
// the whole collection is edited, only Reset and Delete (Cancel and Save are
// in the main bar). Reset shows only on a card that differs from the
// dictionary (there is no Hide: Delete keeps a card's edits with its word,
// and adding the word again brings them back; memory.ts keepOwn).
const actionsHtml = (c: any) => `<div class="ce-actions ce-pill${app.editingCollection ? " ce-pill-compact" : ""}" role="toolbar" aria-label="Card actions">
                ${differsFromDictionary(c) ? `<button type="button" class="btn btn-secondary ce-icon" data-ce="reset" title="Reset card: the dictionary's pinyin and meanings (the note stays)" aria-label="Reset card to the dictionary's pinyin and meanings">${ICON_RESET}</button>` : ""}
                <button type="button" class="btn btn-remove ce-icon" data-ce="delete" title="Remove card" aria-label="Remove card">${ICON_TRASH}</button>
                ${!c.notes ? `<button type="button" class="btn btn-secondary ce-add-note" data-ce="add-note">+ Note</button>` : ""}
                ${app.editingCollection ? "" : `<span class="ce-pill-gap" aria-hidden="true"></span>
                <button type="button" class="btn btn-secondary" data-ce="cancel">Cancel</button>
                <button type="button" class="btn btn-primary" id="btn-save-card-edit" data-ce="done">Save</button>`}
            </div>`

const openClass = () => (app.editorOpen ? " is-open" : "")

// ── Editing is a state, not a page detail ───────────────────────────────────
// States: closed → opening → open → closed. app.editingCardId and
// app.editorOpen hold it; everything on the page is drawn from them, so a
// redraw at any moment shows the editor exactly as it was, typing included
// (keepEditorAcrossRedraw). Anything that covers the collection ends editing
// first, keeping what was typed: opening any overlay except a confirm
// question (which asks about the card being edited), and leaving the page.
onOverlayOpen((id) => {
    if (id === "shared-confirm-modal") return
    if (app.editingCardId) finishEditing(true)
    if (app.editingCollection) finishCollectionEditing(true)
})

/** For a redraw while editing: what was typed in every open editor (one
 *  card, or all of them while the collection is edited), the collection's
 *  name field, and where the cursor was; put back into the new editors. */
export function keepEditorAcrossRedraw(): () => void {
    if (!app.editingCardId && !app.editingCollection) return () => {}
    const editors = () => [...document.querySelectorAll<HTMLElement>("#my-cards-grid .is-editing")]
    const idOf = (ed: HTMLElement) => ed.closest<HTMLElement>("[data-id]")?.dataset.id ?? ""
    const kept = new Map(editors().map((ed) => [idOf(ed), readEdits(ed)] as const))
    // What the person has opened in it: the note, the "Add a meaning" line.
    const STATES = ["is-settled", "is-note-on"]
    const states = new Map(editors().map((ed) => [idOf(ed), STATES.filter((c) => ed.classList.contains(c))] as const))
    const title = titleEl() ? fieldText(titleEl()) : undefined
    const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
    const activeEd = active?.closest<HTMLElement>(".is-editing")
    const fieldsOf = (ed: HTMLElement) => [...ed.querySelectorAll<HTMLElement>(".ce-text, .ce-def-check")]
    const activeField = active?.closest<HTMLElement>(".ce-text, .ce-def-check")
    const at = activeEd && activeField ? { id: idOf(activeEd), i: fieldsOf(activeEd).indexOf(activeField), sel: caretIn(activeField) } : null
    const titleFocused = active?.id === "collection-title-input"
    if (!kept.size && title === undefined) return () => {}
    return () => {
        for (const now of editors()) {
            const edits = kept.get(idOf(now))
            if (!edits) continue
            now.classList.add(...(states.get(idOf(now)) ?? []))
            const pinyin = now.querySelector(".ce-pinyin")
            if (pinyin) setFieldText(pinyin, edits.pinyin)
            const note = now.querySelector(".ce-note")
            if (note) setFieldText(note, edits.notes)
            const card = getMyCards().find((c) => c.id === idOf(now))
            if (card) setMeanings(now, card, edits)
            for (const f of now.querySelectorAll<HTMLElement>(".ce-text[data-original]")) {
                const field = f.closest(".ce-restorable")
                if (field) showRestore(field, f)
            }
        }
        const titleInput = titleEl()
        if (titleInput && title !== undefined) setFieldText(titleInput, title)
        if (titleFocused) titleInput?.focus({ preventScroll: true })
        else if (at && at.i !== -1) {
            const ed = editors().find((e) => idOf(e) === at.id)
            const back = ed ? fieldsOf(ed)[at.i] : null
            if (back) {
                openingFocus = true // put back, not moved: it settles nothing
                back.focus({ preventScroll: true })
                openingFocus = false
                if (at.sel && back.classList.contains("ce-text")) setCaret(back, at.sel[0], at.sel[1])
            }
        }
    }
}

// ── Editing the whole collection ────────────────────────────────────────────
// The collection's Edit button opens every card as its editor and the title
// as a text field; Save keeps all of it, Cancel none. Each card keeps only
// Hide and Delete (they act at once; Delete can be undone).
export function startCollectionEditing() {
    if (app.editingCollection || !app.currentCollection || readOnly()) return // an archived collection is read, not edited
    if (app.editingCardId) finishEditing(true, false)
    app.editingCollection = true
    app.editorOpen = false
    // (the page's flag is "page-editing": ".is-editing" is a card's editor
    // and nothing else, so a rule about one editor can't match the page)
    document.body.classList.add("page-editing", "is-editing-collection")
    pushDialogEntry("edit")
    revealed.clear()
    const open = () => {
        app.editorOpen = true
        const editors = [...document.querySelectorAll<HTMLElement>("#my-cards-grid .is-editing")]
        editors.forEach((ed) => ed.classList.add("is-open"))
    }
    // the cards' dictionary entries (their meanings to pick), usually fetched already
    ensureEntriesFor(getMyCards())
        .catch((err) => console.warn("Dictionary not loaded for editing:", err))
        .then(() => {
            if (!app.editingCollection) return
            runTransition(renderMyCards, listEditKind())
            requestAnimationFrame(() => requestAnimationFrame(() => app.editingCollection && open()))
        })
}
/** Ends editing the collection: save keeps every card's edits and the new
 *  name. Returns false (and stays) if the new name can't be used. */
export function finishCollectionEditing(save: boolean, rerender = true): boolean {
    if (!app.editingCollection) return true
    // As finishEditing: read what was typed, take in what other windows saved
    // meanwhile, then put the edits (and the new name) on that.
    const title = save ? fieldText(titleEl()).replace(/\s*\n\s*/g, " ").trim() : ""
    // what was typed, and each editor as it opened (the edits are what differs)
    const typed = save
        ? [...document.querySelectorAll<HTMLElement>("#my-cards-grid .is-editing")].map((ed) => {
              const id = ed.closest<HTMLElement>("[data-id]")?.dataset.id
              const card = id ? getMyCards().find((c) => c.id === id) : null
              return [id, readEdits(ed), card ? untouchedEdits(card) : null] as const
          })
        : []
    for (const apply of pendingExternal.splice(0)) apply()
    if (save) {
        if (title && title !== app.currentCollection && !(window as any).renameCurrentCollection(title)) return false
        for (const [id, edits, base] of typed) {
            const card = id ? getMyCards().find((c) => c.id === id) : null
            if (card && base) applyEdits(card, edits, base)
        }
    }
    app.editingCollection = false
    app.editorOpen = false
    document.body.classList.remove("page-editing", "is-editing-collection")
    popDialogEntry("edit")
    if (rerender) {
        // Every card's extra parts slide shut, then the cards show their text.
        const open = [...document.querySelectorAll<HTMLElement>("#my-cards-grid .is-editing.is-open")]
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        if (open.length && !reduce) {
            for (const ed of open) {
                ed.classList.remove("is-open")
                ed.classList.add("is-closing")
            }
            setTimeout(() => {
                if (!app.editingCollection) runTransition(renderMyCards, listEditKind())
            }, REVEAL_MS)
        } else runTransition(renderMyCards, listEditKind())
    }
    return true
}
/** Into or out of Edit list (List view): the page crossfades in place, its
 *  rows staying where they are as the boxes come and go; the card grid's
 *  edit mode keeps its own transition (cards growing into editors). */
function listEditKind(): "pane" | "edit" {
    return app.collectionListView ? "pane" : "edit"
}
;(window as any).startCollectionEditing = startCollectionEditing
;(window as any).finishCollectionEditing = (save: boolean) => finishCollectionEditing(save)

// The card's editor: the same card, with its text fields editable.
/** The editor being used (not one sliding shut after it was left). */
const currentEditor = () => document.querySelector<HTMLElement>("#my-cards-grid .is-editing:not(.is-closing)")

export function cardEditorHtml(c: any): string {
    const charCount = c.simp.length
    const fontSize = charCount > 4 ? "3.5rem" : charCount > 2 ? "5.5rem" : "7.5rem"
    return `
        <div class="card ui-card-combined is-editing${openClass()}" tabindex="-1" role="group" aria-label="Editing ${esc(c.simp)}">
            ${hskLabel(c) ? `<div class="hsk-badge">${hskLabel(c)}</div>` : ""}
            <div lang="zh-Hans" class="big-char-ui" style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))"><span class="hz-ink">${esc(c.simp)}</span></div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                ${pinyinEditorHtml(c, "calc(2rem * var(--ui-pinyin, 1))")}
            </div>
            ${cardRowsHtml(c, {
                edit: true,
                // as on the card, so nothing under the meanings moves as the editor opens
                meaning: `<div class="english-ui" data-field="translation">${meaningsEditorHtml(c)}</div>`,
                notes: noteEditorHtml(c, "inherit"),
                notesAlways: true,
                wrapNotes: c.notes ? undefined : (row) => reveal(row, "ce-note-reveal"),
            })}
            ${actionsHtml(c)}
        </div>`
}

// In list view, the row itself becomes the editor: each column turns into
// its field, in the same place and size, with the actions beneath.
export function rowEditorHtml(c: any): string {
    return `
        <div class="ce-row is-editing${openClass()}" tabindex="-1" role="group" aria-label="Editing ${esc(c.simp)}">
            <div lang="zh-Hans" class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
            <div class="ce-cell ce-cell-pinyin">${pinyinEditorHtml(c, "calc(1.15rem * var(--list-scale, 1) * var(--ui-pinyin, 1))")}</div>
            <div class="ce-cell ce-cell-english">${meaningsEditorHtml(c)}</div>
            <div class="ce-cell ce-cell-note">${(c.notes ? (h: string) => h : (h: string) => reveal(h, "ce-note-reveal"))(noteEditorHtml(c, "calc(.95rem * var(--list-scale, 1) * var(--ui-notes, 1))"))}</div>
            <div class="cl-mem">${memoryMeterHtml(c)}</div>
            <div class="cl-hsk">${hskLabel(c) ? `<span class="hsk-tag">${hskLabel(c)}</span>` : ""}</div>
            ${actionsHtml(c)}
        </div>`
}


;(window as any).openEditModal = (cardId: string) => startEditing(cardId)
/** Where to put the cursor when the editor opens: the clicked field and spot. */
export interface FocusTarget {
    field: "pinyin" | "translation" | "note"
    /** For a translation: the meaning clicked, as shown. */
    text?: string
    offset: number
}
export async function startEditing(cardId: string, focus?: FocusTarget) {
    if (app.editingCardId === cardId || readOnly()) return
    // The card being edited closes as it always does (sliding shut) while
    // this one opens: only the two cards change. Opening another card
    // without Save leaves the first one as it was: its edits are discarded.
    if (app.editingCardId) finishEditing(false)
    if (!getMyCards().some((c) => c.id === cardId)) return
    // Beside the list, a word is edited on its card: brought into view first
    // (the floating card opened, or on a phone the word's page).
    if (listDetailShown() && (pickedWord() !== cardId || (document.documentElement.dataset.vp === "narrow" && !wordPageOpen))) pickWord(cardId)
    revealed.delete(cardId) // opened fresh: its hidden meanings slide open again
    // The editor lists the word's dictionary meanings; usually fetched already
    // (when the collection opened), else fetched now from the dictionary worker.
    const card = getMyCards().find((c) => c.id === cardId)!
    if (!entriesFetched(card)) {
        const collection = app.currentCollection
        await ensureEntriesFor([card]).catch((err) => console.warn("Dictionary lookup failed:", err))
        // While it loaded, the user may have left, opened another card, or
        // the card may have gone: then this request is stale.
        if (app.editingCardId || app.currentView !== "collection" || app.currentCollection !== collection) return
        if (!getMyCards().some((c) => c.id === cardId)) return
    }
    app.editingCardId = cardId
    app.editorOpen = false // opening: drawn shut, then slides open
    document.body.classList.add("page-editing")
    pushDialogEntry("edit")
    // This card may still be sliding shut from a moment ago: it opens again.
    clearTimeout(closingTimers.get(cardId))
    closingTimers.delete(cardId)
    redrawCard(cardId)
    coverRows(currentEditor())
    // Next frame: the extra parts slide open (CSS transition).
    requestAnimationFrame(() =>
        requestAnimationFrame(() => {
            if (app.editingCardId !== cardId) return
            app.editorOpen = true
            const ed = currentEditor()
            ed?.classList.add("is-open")
            if (ed) revealHidden([ed]) // in the same slide as the editor's own parts
            watchPill(ed)
        }),
    )
    // After the transition has drawn the editor: bring it into view. The
    // cursor goes where the card's text was clicked; otherwise in the pinyin
    // where a keyboard won't pop up over it.
    setTimeout(() => {
        const ed = currentEditor()
        // Scroll only if the editor's top is hidden (above the page's top,
        // under the top bar); a card tapped in view stays where it is.
        const head = document.getElementById("main-canvas")?.getBoundingClientRect().top ?? 0
        const top = ed?.getBoundingClientRect().top ?? 0
        if (ed && top < head) window.scrollBy({ top: top - head - 12, behavior: "smooth" })
        // A row's editor lies over the rows below and may reach past the
        // bottom bar: brought up until it and its buttons clear it (never
        // so far that its top goes under the header).
        else if (ed?.parentElement?.classList.contains("cl-editor-over")) {
            const canvas = document.getElementById("main-canvas")
            const limit = (canvas?.getBoundingClientRect().bottom ?? innerHeight) - 12
            const pill = ed.querySelector(".ce-pill")?.getBoundingClientRect().bottom ?? 0
            const below = Math.max(ed.getBoundingClientRect().bottom, pill) - limit
            if (below > 0) canvas?.scrollBy({ top: Math.min(below, top - head - 12), behavior: "smooth" })
        }
        const field = focus && fieldFor(ed, focus)
        if (field) {
            const id = app.editingCardId
            clearOfKeyboard(field, () => {
                // closed or another card opened meanwhile: no focus
                if (app.editingCardId !== id || !field.isConnected) return
                // The editor's own opening focus: it doesn't settle the editor
                // (the "Add a meaning" line stays shut; see setupCardEditor).
                openingFocus = true
                field.focus({ preventScroll: true })
                openingFocus = false
                setCaret(field, Math.min(focus!.offset, fieldText(field).length))
            })
        } else if (window.matchMedia?.("(pointer: fine)").matches) {
            const pinyin = ed?.querySelector<HTMLElement>(".ce-pinyin")
            pinyin?.focus({ preventScroll: true })
            if (pinyin) setCaret(pinyin, fieldText(pinyin).length)
        }
        else ed?.focus({ preventScroll: true })
    }, 360)
}

// ── Room for the keyboard (touch) ───────────────────────────────────────────
// Focusing a field brings up the on-screen keyboard over the lower part of
// the screen, and a browser whose focused field ends up under it scrolls the
// page while the keyboard is still growing: the page jumps. So, before the
// focus, a field below the upper part of the screen is scrolled up to just
// under the top bar, and focused once the scroll has ended. Near a page's end
// there may be too little below to scroll that far: room is added under the
// page for as long as the editor is open.
const KEYBOARD_SAFE = 0.38 // of the screen's height, from the page's top: never covered
function clearOfKeyboard(field: HTMLElement, then: () => void) {
    const canvas = document.getElementById("main-canvas")
    if (!canvas || window.matchMedia?.("(pointer: fine)").matches) return then()
    const head = canvas.getBoundingClientRect().top
    const screen = window.visualViewport?.height ?? innerHeight
    const f = field.getBoundingClientRect()
    if (f.bottom <= head + screen * KEYBOARD_SAFE) return then()
    const by = f.top - head - 16
    // (a spacer at the page's end: its height is exactly the scroll it adds,
    // with some to spare: the editor settles a little shorter as the field
    // takes focus, and a page scrolled to its very end would then follow)
    const short = by - (canvas.scrollHeight - canvas.clientHeight - canvas.scrollTop)
    if (short > 0) {
        const room = document.createElement("div")
        room.className = "keyboard-room"
        room.setAttribute("aria-hidden", "true")
        room.style.height = `${Math.ceil(short + screen / 4)}px`
        canvas.append(room)
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    let done = false
    const finish = () => {
        if (done) return
        done = true
        canvas.removeEventListener("scrollend", finish)
        then()
    }
    canvas.addEventListener("scrollend", finish)
    setTimeout(finish, reduce ? 0 : 600) // no scrollend (older Safari), or nothing to scroll
    canvas.scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" })
}
/** The room added for the keyboard goes when the editor closes. */
function dropKeyboardRoom() {
    document.querySelectorAll("#main-canvas > .keyboard-room").forEach((r) => r.remove())
}

function fieldFor(ed: HTMLElement | null, f: FocusTarget): HTMLElement | null {
    if (!ed) return null
    if (f.field === "pinyin") return ed.querySelector(".ce-pinyin")
    if (f.field === "note") return ed.querySelector(".ce-note")
    const meanings = [...ed.querySelectorAll<HTMLElement>(".ce-def-text")]
    return meanings.find((m) => fieldText(m).trim() === f.text?.trim()) ?? meanings.find((m) => !m.closest(".is-off")) ?? null
}

const REVEAL_MS = 260 // matches .ce-reveal's transition in index.html
// Editors sliding shut, by card: each is redrawn as its card when done.
const closingTimers = new Map<string, ReturnType<typeof setTimeout>>()

// Ends editing. save: keep what was typed. animate (the default): the editor
// closes as it opened, its extra parts sliding shut, then the card shows its
// text; whatever ended editing (Save, Escape, a click elsewhere, another card
// opened). false only where the caller replaces the cards itself at once
// (leaving the page, deleting or hiding the card, editing the collection).
export function finishEditing(save: boolean, animate = true) {
    dropKeyboardRoom()
    const ed = currentEditor()
    const edits = save && ed ? readEdits(ed) : null
    const id = app.editingCardId
    // The editor as it opened (before another window's copy comes in): the
    // edits are what differs from it.
    const opened = id ? getMyCards().find((c) => c.id === id) : null
    const base = edits && opened ? untouchedEdits(opened) : null
    // Data another window saved meanwhile goes in first, so the edits land
    // on its copy and nothing it changed is written back over.
    for (const apply of pendingExternal.splice(0)) apply()
    const card = id ? getMyCards().find((c) => c.id === id) : null
    if (card && edits && base) applyEdits(card, edits, base)
    // Keyboard focus was inside the editor: give it back to the card itself.
    const hadFocus = !!ed?.contains(document.activeElement)
    app.editingCardId = null
    app.editorOpen = false
    coverRows(null)
    watchPill(null)
    document.body.classList.remove("page-editing")
    popDialogEntry("edit")
    if (animate && id) {
        // The extra parts slide shut first; then the card shows its text again
        // (a crossfade, unless another editor is opening: then a plain swap,
        // as text and boxes are the same in both).
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        const showText = () => {
            closingTimers.delete(id)
            if (app.editingCardId === id) return // opened again meanwhile
            // A list row shrinks back by itself (redrawCard); a card crossfades.
            if (app.editingCardId || app.editingCollection || app.collectionListView) redrawCard(id)
            else runTransition(() => redrawCard(id), "edit")
        }
        if (ed && ed.classList.contains("is-open") && !reduce) {
            ed.classList.remove("is-open")
            ed.classList.add("is-closing")
            // A row's editor over the rows below shrinks back to the row's
            // height as it shuts, so the row it becomes is the same size.
            const spacer = ed.parentElement?.querySelector<HTMLElement>(":scope > .cl-spacer")
            if (spacer) {
                ed.style.overflow = "clip"
                ed.animate([{ height: `${ed.getBoundingClientRect().height}px` }, { height: `${spacer.getBoundingClientRect().height}px` }], { duration: REVEAL_MS, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" })
            }
            clearTimeout(closingTimers.get(id))
            closingTimers.set(id, setTimeout(showText, REVEAL_MS))
        } else showText()
    }
    if (hadFocus && id) {
        setTimeout(() => {
            document
                .querySelector<HTMLElement>(`#my-cards-grid [data-id="${CSS.escape(id)}"] [data-action="edit-card"], #my-cards-grid [data-id="${CSS.escape(id)}"][data-action="edit-card"]`)
                ?.focus({ preventScroll: true })
        }, 360)
    }
}
;(window as any).closeEditModal = () => finishEditing(false)

/** What an editor holds. `defs`: every dictionary line, shown or not;
 *  `main`: the lines in the face's place, in order (a dictionary index, or
 *  an own meaning's text), switched off ones included until saved; `own`:
 *  the person's own meanings. */
export type CardEdits = { pinyin: string; notes: string; defs: { index: number; on: boolean; text: string }[]; own: string[]; main: Line[] }
/** One meaning stays one: "; " separates a card's meanings (meanings.ts),
 *  so inside one it becomes ", ". */
const oneMeaning = (t: string) => t.replace(/\s*;\s*/g, ", ").trim()
const oneLine = (el: Element | null | undefined) => fieldText(el).replace(/\s*\n\s*/g, " ").trim()
export function readEdits(ed: HTMLElement): CardEdits {
    const lineOf = (row: Element): Line | null => {
        const check = row.querySelector<HTMLElement>(".ce-def-check")
        if (check) return Number(check.dataset.index)
        const own = oneMeaning(oneLine(row.querySelector(".ce-own-text")))
        return own || null
    }
    const list = ed.querySelector(".ce-defs")
    return {
        pinyin: oneLine(ed.querySelector(".ce-pinyin")),
        notes: fieldText(ed.querySelector(".ce-note")).trim(),
        defs: [...ed.querySelectorAll<HTMLElement>(".ce-def:has(> .ce-def-check)")].map((row) => ({
            index: Number(row.querySelector<HTMLElement>(".ce-def-check")!.dataset.index),
            on: isOn(row.querySelector(".ce-def-check")),
            text: oneMeaning(oneLine(row.querySelector(".ce-def-text"))),
        })),
        own: [...ed.querySelectorAll(".ce-own-text")].map(oneLine).map(oneMeaning).filter(Boolean),
        main: list ? faceRows(list).map(lineOf).filter((l): l is Line => l !== null) : [],
    }
}
/** The lines the card will show, in order: the face's lines that are on,
 *  then any ticked behind the chip. */
export function linesOf(edits: CardEdits): Line[] {
    const on = new Set(edits.defs.filter((d) => d.on).map((d) => d.index))
    const main = edits.main.filter((l) => typeof l === "string" || on.has(l))
    const inMain = new Set(edits.main)
    return [...main, ...edits.defs.filter((d) => d.on && !inMain.has(d.index)).map((d) => d.index)]
}
/** What an editor opened on this card reads, untouched: drawn off the page
 *  from the card itself, so it is right however often the editor redrew. */
function untouchedEdits(card: any): CardEdits {
    const t = document.createElement("template")
    t.innerHTML = cardEditorHtml(card)
    const box = document.createElement("div")
    box.append(t.content)
    return readEdits(box)
}
const sameEdits = (a: CardEdits, b: CardEdits) => JSON.stringify(a) === JSON.stringify(b)

/** The edits, applied as changes: only what differs from `base` (the editor
 *  as it opened, untouched) is written, each part on its own (pinyin, note,
 *  meanings). A part not touched keeps the card's own value, which may have
 *  come from another window or device meanwhile; closed without a change,
 *  the card stays exactly as it was (no rewrite, no new change time that
 *  would win a sync over a real edit elsewhere). */
export function applyEdits(card: any, edits: CardEdits, base: CardEdits = untouchedEdits(card)) {
    if (sameEdits(edits, base)) return
    const entry = dictionaryEntryFor(card)
    const { pinyin, notes } = edits
    const before = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.ownMeanings, card.meaningLines, card.english, card.customEnglish])
    // (shown a syllable at a time: the dictionary's own reading, spaced or not, is no custom one)
    if (pinyin !== base.pinyin) card.customPinyin = !pinyin || sameReading(pinyin, card.pinyin ?? "") ? "" : pinyin
    if (notes !== base.notes) card.notes = notes
    const meaningsChanged = JSON.stringify([edits.defs, edits.own, linesOf(edits)]) !== JSON.stringify([base.defs, base.own, linesOf(base)])
    if (!meaningsChanged) {
        // nothing to do for the meanings
    } else if (entry && edits.defs.length) {
        card.definitionOverrides = {}
        for (const d of edits.defs) {
            if (d.text && d.text !== entry.definitions[d.index]) card.definitionOverrides[d.index] = d.text
        }
        // One order for the dictionary's lines and the person's own, as left
        // in the editor (meanings.ts composeMeanings writes every field).
        // Switched off: what was on as the editor opened and is off now, and
        // what was off before and stays off (switched on, it leaves the list).
        const nums = (ls: Line[]) => ls.filter((l): l is number => typeof l === "number")
        const onNow = new Set(nums(linesOf(edits)))
        const off = [...(Array.isArray(card.offDefs) ? card.offDefs : []), ...nums(linesOf(base))].filter((i) => !onNow.has(i))
        delete card.offDefs
        Object.assign(card, composeMeanings(entry.definitions, card.definitionOverrides, linesOf(edits), off))
        if (!card.ownMeanings.length) delete card.ownMeanings
    } else if (meaningsChanged && !entry && entriesFetched(card) && edits.own.length) {
        // Not in the dictionary: its meanings are all its own (a card keeps
        // one at least), in the order left.
        const own = linesOf(edits).filter((l): l is string => typeof l === "string")
        const text = own.join("; ")
        if (card.customEnglish) card.customEnglish = text
        else card.english = text
        card.ownMeanings = own
        card.meaningLines = own
    }
    const after = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.ownMeanings, card.meaningLines, card.english, card.customEnglish])
    if (before !== after) {
        app.collections[app.currentCollection]!.lastModified = Date.now()
        saveState()
    }
}

;(window as any).removeEditedCard = () => {
    const id = app.editingCardId
    if (id) (window as any).removeCard(id)
}

/** A card whose pinyin or meanings are its own, not the dictionary's as
 *  a new card would have them (the note doesn't count: the dictionary has
 *  none). Unknown to the dictionary (not loaded, or not in it): no. */
export function differsFromDictionary(c: any): boolean {
    const entry = dictionaryEntryFor(c)
    if (!entry) return false
    const ownPinyin = !!c.customPinyin && !sameReading(c.customPinyin, c.pinyin ?? "")
    if (ownPinyin || c.customEnglish || Object.keys(c.definitionOverrides ?? {}).length) return true
    if (!c.meaningLines) return false // never chose: as the dictionary drew it
    return JSON.stringify(c.meaningLines) !== JSON.stringify(newCardMeanings(entry.definitions).meaningLines)
}
/** Reset card: the dictionary's pinyin and meanings again (the note stays;
 *  each field's ↺ puts back just that one). */
function resetCard(id: string | null | undefined) {
    const card = id ? getMyCards().find((c) => c.id === id) : null
    const entry = card && dictionaryEntryFor(card)
    if (!card || !entry) return
    const name = app.currentCollection
    const apply = () => {
        delete card.customPinyin
        delete card.customEnglish
        delete card.definitionOverrides
        delete card.offDefs
        Object.assign(card, newCardMeanings(entry.definitions))
        if (!card.ownMeanings?.length) delete card.ownMeanings
        app.collections[name]!.lastModified = Date.now()
        saveState()
    }
    if (app.editingCollection) {
        apply()
        renderMyCards()
        return
    }
    finishEditing(true, false)
    animateCards(() => {
        if (!Object.hasOwn(app.collections, name)) return
        apply()
        if (app.currentCollection === name) renderMyCards()
    })
}

// ↺ shows while a field's value differs from the original.
function showRestore(field: Element, input: HTMLElement) {
    const btn = field.querySelector<HTMLElement>(".ce-restore")
    const panel = field.querySelector<HTMLElement>(".ce-orig")
    const differs = fieldText(input).trim() !== (input.dataset.original || "").trim()
    if (btn) btn.hidden = !differs
    if (panel && !differs) {
        panel.hidden = true
        btn?.setAttribute("aria-expanded", "false")
    }
}

// Enter in the collection's name confirms the name (it is one line) and
// moves on to the first card, as Tab would: the rest of the collection is
// still being edited, so it must not end that (Save in the bar does).
document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || (e.target as HTMLElement)?.id !== "collection-title-input") return
    e.preventDefault()
    // (Edit ticks words, in both views: the next stop is the first word's box)
    const next = document.querySelector<HTMLElement>("#my-cards-grid .is-editing .ce-text") ?? document.querySelector<HTMLElement>("#my-cards-grid [data-el-pick]")
    if (next?.classList.contains("ce-text")) {
        next.focus()
        setCaret(next, fieldText(next).length)
    } else if (next) next.focus()
    else (e.target as HTMLElement).blur()
})

// The rows under a row's editor (it lies over them): seen through nothing,
// and taking no click or focus while it is open (inert), so Tab from the
// editor goes past them. Kept up to date as the editor grows.
let covering: ResizeObserver | null = null
function coverRows(ed: HTMLElement | null) {
    covering?.disconnect()
    covering = null
    const uncover = () => document.querySelectorAll<HTMLElement>("#my-cards-grid .is-covered").forEach((r) => {
        r.classList.remove("is-covered")
        r.inert = false
    })
    uncover()
    if (!ed?.parentElement?.classList.contains("cl-editor-over")) return
    const slot = ed.parentElement
    covering = new ResizeObserver(() => {
        if (!ed.isConnected || ed.classList.contains("is-closing")) return uncover()
        const bottom = ed.getBoundingClientRect().bottom
        for (let r = slot.nextElementSibling as HTMLElement | null; r; r = r.nextElementSibling as HTMLElement | null) {
            const under = r.getBoundingClientRect().top < bottom - 1
            if (!under && !r.classList.contains("is-covered")) break // and none after it
            r.classList.toggle("is-covered", under)
            r.inert = under
        }
    })
    covering.observe(ed)
}

// A card's pill rides up the card while the card's foot is off screen
// (sticky, so Save stays in reach). Then the field being typed in, and the
// "Add a meaning" line once open (the next thing to tap), are kept clear of
// it: scrolled up above it whenever they would go under it, as the editor
// grows or the focus moves. (A row's editor holds its pill inside: CSS.)
let pillTimer: ReturnType<typeof setTimeout> | undefined
export function keepClearOfPill(delay = 0) {
    clearTimeout(pillTimer)
    pillTimer = setTimeout(() => {
        const ed = currentEditor()
        const pill = ed?.querySelector<HTMLElement>(":scope.ui-card-combined > .ce-pill")
        const canvas = document.getElementById("main-canvas")
        if (!ed || !pill || !canvas || !ed.classList.contains("is-open")) return
        const p = pill.getBoundingClientRect()
        const active = document.activeElement?.closest<HTMLElement>(".ce-text")
        const add = ed.querySelector<HTMLElement>(".ce-add-meaning")
        const targets = [active && ed.contains(active) ? active : null, add && add.getBoundingClientRect().height > 8 ? add : null]
        // Clear means above the pill: a field wholly below it (a note just
        // opened at the card's foot, the pill following above it) is as
        // hidden as one under it, so the only test is where it ends.
        const clear = p.top - 8
        const lowest = Math.max(0, ...targets.filter((t): t is HTMLElement => !!t).map((t) => t.getBoundingClientRect().bottom))
        if (lowest > clear) canvas.scrollBy({ top: lowest - clear, behavior: "smooth" })
    }, delay)
}
let pillWatch: ResizeObserver | null = null
function watchPill(ed: HTMLElement | null) {
    pillWatch?.disconnect()
    pillWatch = null
    if (!ed?.classList.contains("ui-card-combined")) return
    pillWatch = new ResizeObserver(() => keepClearOfPill(30))
    pillWatch.observe(ed)
}

// Focus put in a field by the editor itself as it opens (startEditing).
let openingFocus = false

export function setupCardEditor() {
    const grid = document.getElementById("my-cards-grid")!
    // The "Add a meaning" line opens only once the editor is settled: the
    // first time focus comes into the meanings by the person's own move
    // (another meaning, Tab, Enter, the line itself, which stays focusable
    // while shut), not by the editor opening at a clicked meaning. Opening
    // it then grew a card by a line the moment editing started (32 px).
    grid.addEventListener("focusin", () => keepClearOfPill(300))
    grid.addEventListener("input", () => keepClearOfPill(30))
    // The keyboard opening (often well after the focus) shrinks the page
    // and brings the pill up over the field: checked again when it does.
    window.visualViewport?.addEventListener("resize", () => keepClearOfPill(60))
    window.addEventListener("resize", () => keepClearOfPill(60))
    grid.addEventListener("focusin", (e) => {
        if (openingFocus) return
        const t = e.target as HTMLElement
        if (!t.closest('[data-field="translation"], .ce-cell-english')) return
        t.closest(".is-editing")?.classList.add("is-settled")
    })
    // The editor's own buttons (the pill's, ↑ and ↓) don't take focus from
    // the field being typed in: on a phone, the first tap would only close
    // the keyboard, and the main bar coming back would move the pill out
    // from under the finger before the tap's click (two taps for Save). The
    // field keeps focus and the caret; the click does the rest.
    for (const type of ["pointerdown", "mousedown"])
        grid.addEventListener(type, (e) => {
            if ((e.target as HTMLElement).closest(".ce-pill button, .ce-move button")) e.preventDefault()
        })
    // So does pressing in the meanings of an open editor: a second tap on
    // the meaning the editor opened at is the person's own move too.
    grid.addEventListener("pointerdown", (e) => {
        const t = e.target as HTMLElement
        if (t.closest('[data-field="translation"], .ce-cell-english')) t.closest(".is-editing.is-open")?.classList.add("is-settled")
    })
    grid.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-ce]")
        if (!btn) return
        const action = btn.dataset.ce
        if (action === "done") finishEditing(true)
        else if (action === "cancel") finishEditing(false)
        else if (action === "reset") {
            resetCard(app.editingCollection ? btn.closest<HTMLElement>("[data-id]")?.dataset.id : app.editingCardId)
        } else if (action === "delete") {
            const id = app.editingCollection ? btn.closest<HTMLElement>("[data-id]")?.dataset.id : app.editingCardId
            if (id) (window as any).removeCard(id)
        }
        else if (action === "add-note") {
            // The note field slides open (the card had none) and takes the cursor.
            const card = btn.closest<HTMLElement>(".is-editing")
            card?.classList.add("is-note-on")
            const note = card?.querySelector<HTMLElement>(".ce-note")
            if (note) {
                note.focus({ preventScroll: true })
                setCaret(note, 0)
            }
        } else if (action === "more") {
            // The meanings beyond those the card shows slide open (and shut).
            const list = btn.closest(".ce-defs")
            const open = !list?.classList.contains("is-more")
            list?.classList.toggle("is-more", open)
            btn.setAttribute("aria-expanded", String(open))
            // Shut, its lines take no focus or click (they are only faded out).
            btn.closest(".ce-more")?.querySelector(".ce-more-reveal")?.toggleAttribute("inert", !open)
            const id = btn.closest<HTMLElement>("[data-id]")?.dataset.id
            if (id) open ? openMeanings.add(id) : openMeanings.delete(id)
            if (id && !open) revealed.delete(id)
        }
        else if (action === "up" || action === "down") {
            // The line these buttons sit beside.
            const row = btn.closest<HTMLElement>(".ce-def.ce-movable")
            if (row) moveLine(row, action === "up" ? -1 : 1)
        } else if (action === "restore") {
            const panel = btn.parentElement?.querySelector<HTMLElement>(".ce-orig")
            if (!panel) return
            panel.hidden = !panel.hidden
            btn.setAttribute("aria-expanded", String(!panel.hidden))
            if (!panel.hidden) panel.querySelector<HTMLElement>(".ce-orig-use")?.focus()
        } else if (action === "use-original") {
            const field = btn.closest(".ce-restorable")
            const input = field?.querySelector<HTMLElement>(".ce-text[data-original]")
            if (!field || !input) return
            setFieldText(input, input.dataset.original || "")
            showRestore(field, input)
            input.focus()
            setCaret(input, fieldText(input).length)
        }
    })
    grid.addEventListener("input", (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".ce-text")
        if (!t) return
        // Emptied by the browser, a field may keep a stray <br>: then it
        // isn't :empty, and its placeholder wouldn't show.
        if (!fieldText(t).trim() && t.innerHTML !== "") t.innerHTML = ""
        const field = t.dataset.original !== undefined ? t.closest(".ce-restorable") : null
        if (field) showRestore(field, t)
        if (t.classList.contains("ce-add-text")) addMeaningFrom(t)
    })
    // An own meaning emptied and left is removed (it would be dropped on save
    // anyway).
    grid.addEventListener("focusout", (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".ce-own-text")
        if (t && !fieldText(t).trim()) t.closest(".ce-own")?.remove()
    })
    // A meaning's toggle: shown on the card or not (click, Space, Enter). A
    // card keeps at least one meaning: the last one on doesn't switch off
    // (it says so, and shakes).
    const toggle = (el: HTMLElement) => {
        if (isOn(el) && !otherMeaningShown(el)) {
            el.title = "A card shows at least one meaning"
            el.classList.remove("is-refused")
            void el.offsetWidth // restart the shake
            el.classList.add("is-refused")
            return
        }
        setOn(el, !isOn(el))
        // Ticked behind the chip: it joins the end of the card's lines, where
        // it can be moved, and slides there.
        const row = el.closest<HTMLElement>(".ce-def")
        const face = el.closest(".is-editing")?.querySelector(".ce-defs")
        if (isOn(el) && row && face && row.parentElement !== face) {
            const chipRow = face.querySelector<HTMLElement>(":scope > .ce-more")
            slide([row, ...(chipRow ? [chipRow] : [])], () => {
                face.insertBefore(row, chipRow)
                row.querySelector(".ce-def-text")?.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown")
                row.classList.add("ce-movable")
            })
            el.focus({ preventScroll: true })
            relabel(face.closest(".is-editing") ?? face)
            // The chip's count: what is still behind it.
            if (chipRow) {
                const left = chipRow.querySelectorAll(".ce-def").length
                const chip = chipRow.querySelector(".def-more-chip")
                if (!left) chipRow.remove()
                else chip?.setAttribute("aria-label", `Show ${left} more ${left === 1 ? "meaning" : "meanings"}`)
            }
        }
    }
    grid.addEventListener("click", (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".ce-def-check")
        if (t) toggle(t)
    })
    grid.addEventListener("keydown", (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".ce-def-check")
        if (t && (e.key === " " || e.key === "Enter")) {
            e.preventDefault()
            e.stopPropagation()
            toggle(t)
        }
    })
    // Fields take plain text only (where the browser has no plaintext-only).
    grid.addEventListener("paste", (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(".ce-text")
        if (!t || EDITABLE === "plaintext-only") return
        e.preventDefault()
        const text = e.clipboardData?.getData("text/plain") ?? ""
        document.execCommand("insertText", false, t.classList.contains("ce-note") ? text : text.replace(/\s*\n\s*/g, " "))
    })
    grid.addEventListener("keydown", (e) => {
        const target = e.target as HTMLElement
        // Alt+↑/↓ on a line of the card's meanings moves it.
        if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            const row = target.closest<HTMLElement>(".ce-def")
            if (row?.classList.contains("ce-movable")) {
                e.preventDefault()
                moveLine(row, e.key === "ArrowUp" ? -1 : 1)
                return
            }
        }
        // Enter in a one-line field (pinyin, a meaning) never adds a line:
        // it saves the card (or, editing the whole collection, does nothing).
        // In a meaning of one's own, with text, it goes to the blank line to
        // add the next one instead.
        const oneLineField = target.closest(".ce-text:not(.ce-note)")
        if (e.key === "Enter" && oneLineField && !e.isComposing) e.preventDefault()
        const ownLine = target.closest<HTMLElement>(".ce-own-text")
        if (e.key === "Enter" && ownLine && fieldText(ownLine).trim() && !e.isComposing) {
            ownLine.closest(".is-editing")?.querySelector<HTMLElement>(".ce-add-text")?.focus()
            return
        }
        if (!app.editingCardId) return
        const inEditor = target.closest(".is-editing")
        if (!inEditor) return
        if (e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            finishEditing(false)
        } else if (e.key === "Enter" && oneLineField && !e.isComposing) {
            finishEditing(true)
        }
    })
    // A click outside the card, or focus leaving it, changes nothing: the
    // editor stays open until Save, Cancel (or Escape), Back, or another
    // card is opened (which discards these edits; startEditing).
}
