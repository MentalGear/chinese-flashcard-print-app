import { dictionaryEntryFor, ensureEntriesFor, entriesFetched } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import { ICON_EYE, ICON_EYE_OFF, ICON_TRASH, esc, formatEnglish, openMeanings } from "./ui.ts"
import { meaningsText, shownIndices } from "./meanings.ts"
import { animateCards, runTransition } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { confirmDialog, onOverlayOpen, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { memoryMeterHtml, redrawCard, renderMyCards } from "./render.ts"
import { markForDelete, undoDelete } from "./pending-delete.ts"

;(window as any).removeCard = (cardId: string) => {
    const colName = app.currentCollection
    if (!colName || !getMyCards().some((c) => c.id === cardId)) return
    // No question first: the card waits, faded, with Undo over it, and goes
    // for good when the collection is left (pending-delete.ts).
    if (app.editingCardId === cardId) finishEditing(true, false)
    markForDelete(cardId, colName)
    runTransition(renderMyCards, "cards")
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

export function editingCard() {
    if (!app.editingCardId || !app.currentCollection || !Object.hasOwn(app.collections, app.currentCollection)) return null
    return app.collections[app.currentCollection]!.cards.find((c) => c.id === app.editingCardId) ?? null
}
export { dictionaryEntryFor }

// The meanings, as checkboxes (show on the card) with editable text. The
// ones the card shows come first, exactly as on the card (meanings.ts picks
// them for both); the rest, and those switched off, wait behind the same
// "…" chip, which slides them open. So opening the editor moves nothing.
function meaningsEditorHtml(c: any): string {
    const entry = dictionaryEntryFor(c)
    if (!entry)
        return `<div class="card-field-value english-ui ce-static">${formatEnglish(meaningsText(c), true)}</div>
           <p class="ce-hint">Not in the dictionary with this pinyin, so the meanings can't be picked here.</p>`
    const items = entry.definitions.map((d: string, i: number) => ({
        i,
        d,
        on: c.selectedDefs ? c.selectedDefs.includes(i) : true,
        text: c.definitionOverrides?.[i] || d,
    }))
    const onItems = items.filter((x: any) => x.on)
    const shown = new Set(shownIndices(onItems.map((x: any) => x.text)).map((k) => onItems[k]!.i))
    const row = (x: any) => `<li class="definition-item ce-def ce-restorable${x.on ? "" : " is-off"}">
                    <span class="ce-def-check" role="checkbox" tabindex="0" data-index="${x.i}" aria-checked="${x.on}" aria-label="Show this meaning on the card"></span>
                    <span class="ce-text ce-def-text" data-index="${x.i}" data-original="${esc(x.d)}" ${editableAttrs(`Meaning ${x.i + 1}`)}>${esc(x.text)}</span>
                    ${restoreHtml(x.d, x.text)}
                  </li>`
    const rest = items.filter((x: any) => !shown.has(x.i))
    const more = rest.length
        ? // In the chip's own row, wrapped under it: shut, it adds no height
          // (a list item of its own would add the list's gap).
          `<li class="definition-item def-more ce-more"><button type="button" class="def-more-chip" data-ce="more" aria-expanded="false" title="${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}" aria-label="Show ${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}">…</button><div class="ce-reveal ce-more-reveal"><div class="ce-reveal-inner"><ul class="definition-list ce-defs">${rest.map(row).join("")}</ul></div></div></li>`
        : ""
    // Open as the card's chip was, so starting to edit moves nothing.
    const open = rest.length > 0 && openMeanings.has(c.id)
    return `<ul class="definition-list ce-defs${open ? " is-more" : ""}">${items.filter((x: any) => shown.has(x.i)).map(row).join("")}${open ? more.replace('aria-expanded="false"', 'aria-expanded="true"') : more}</ul>`
}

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
                    <div ${app.editingCollection ? "" : 'id="ce-pinyin"'} class="card-field-value ce-text ce-pinyin" data-field="pinyin" data-original="${esc(c.pinyin || "")}" style="font-size: ${size}; color: var(--primary)" ${editableAttrs("Pinyin")}>${esc(c.customPinyin || c.pinyin || "")}</div>
                    ${restoreHtml(c.pinyin || "", c.customPinyin || c.pinyin || "")}
                </div>`

const noteEditorHtml = (c: any, size: string) =>
    `<div ${app.editingCollection ? "" : 'id="ce-note"'} class="card-field-value ce-text ce-note" data-field="note" data-placeholder="Add a note" style="font-size: ${size}; font-weight: normal; color: var(--secondary)" ${editableAttrs("Note", true)}>${esc(c.notes || "")}</div>`

// Parts the card doesn't show when not editing (the buttons, an empty note)
// slide open rather than appear at once: the layout grows a frame at a time,
// so the cards below move smoothly instead of jumping.
const reveal = (html: string, extra = "") => `<div class="ce-reveal ${extra}"><div class="ce-reveal-inner">${html}</div></div>`

// The card's buttons: a pill on the card's bottom edge, over the gap below
// (index.html, EDITOR), so they take no room and nothing below moves. When
// the whole collection is edited, only Hide and Delete (Cancel and Save are
// in the main bar).
const actionsHtml = (c: any) => `<div class="ce-actions ce-pill${app.editingCollection ? " ce-pill-compact" : ""}" role="toolbar" aria-label="Card actions">
                <button type="button" class="btn btn-secondary ce-icon" data-ce="hide" title="${c.hidden ? "Show card" : "Hide card"}" aria-label="${c.hidden ? "Show card" : "Hide card"}">${c.hidden ? ICON_EYE : ICON_EYE_OFF}</button>
                <button type="button" class="btn btn-secondary ce-icon" data-ce="delete" title="Delete card" aria-label="Delete card">${ICON_TRASH}</button>
                ${!c.notes && !app.collectionListView ? `<button type="button" class="btn btn-secondary ce-add-note" data-ce="add-note">+ Note</button>` : ""}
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
            const pinyin = now.querySelector(".ce-pinyin")
            if (pinyin) setFieldText(pinyin, edits.pinyin)
            const note = now.querySelector(".ce-note")
            if (note) setFieldText(note, edits.notes)
            const checks = now.querySelectorAll(".ce-def-check")
            const texts = now.querySelectorAll(".ce-def-text")
            edits.defs.forEach((d, k) => {
                if (checks[k]) setOn(checks[k]!, d.on)
                if (texts[k]) setFieldText(texts[k]!, d.text)
            })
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
                back.focus({ preventScroll: true })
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
    if (app.editingCollection || !app.currentCollection) return
    if (app.editingCardId) finishEditing(true, false)
    app.editingCollection = true
    app.editorOpen = false
    document.body.classList.add("is-editing", "is-editing-collection")
    pushDialogEntry("edit")
    const open = () => {
        app.editorOpen = true
        document.querySelectorAll("#my-cards-grid .is-editing").forEach((ed) => ed.classList.add("is-open"))
    }
    // the cards' dictionary entries (their meanings to pick), usually fetched already
    ensureEntriesFor(getMyCards())
        .catch((err) => console.warn("Dictionary not loaded for editing:", err))
        .then(() => {
            if (!app.editingCollection) return
            runTransition(renderMyCards, "edit")
            requestAnimationFrame(() => requestAnimationFrame(() => app.editingCollection && open()))
        })
}
/** Ends editing the collection: save keeps every card's edits and the new
 *  name. Returns false (and stays) if the new name can't be used. */
export function finishCollectionEditing(save: boolean, rerender = true): boolean {
    if (!app.editingCollection) return true
    if (save) {
        const title = fieldText(titleEl()).replace(/\s*\n\s*/g, " ").trim()
        if (title && title !== app.currentCollection && !(window as any).renameCurrentCollection(title)) return false
        for (const ed of document.querySelectorAll<HTMLElement>("#my-cards-grid .is-editing")) {
            const id = ed.closest<HTMLElement>("[data-id]")?.dataset.id
            const card = id ? getMyCards().find((c) => c.id === id) : null
            if (card) applyEdits(card, readEdits(ed))
        }
    }
    for (const apply of pendingExternal.splice(0)) apply()
    app.editingCollection = false
    app.editorOpen = false
    document.body.classList.remove("is-editing", "is-editing-collection")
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
                if (!app.editingCollection) runTransition(renderMyCards, "edit")
            }, REVEAL_MS)
        } else runTransition(renderMyCards, "edit")
    }
    return true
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
            <div class="hsk-badge">HSK ${esc(String(c.hsk || "?"))}</div>
            <div class="big-char-ui" style="font-size: calc(${fontSize} * 0.8 * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                ${pinyinEditorHtml(c, "calc(2rem * var(--ui-pinyin, 1))")}
            </div>
            <div class="card-field">
                <div class="card-field-label">Translation</div>
                <div class="card-field-value english-ui" data-field="translation" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${meaningsEditorHtml(c)}</div>
            </div>
            ${(c.notes ? (h: string) => h : (h: string) => reveal(h, "ce-note-reveal"))(`<div class="card-field" style="margin-top:5px">
                <div class="card-field-label">Note</div>
                ${noteEditorHtml(c, "calc(1.1rem * var(--ui-notes, 1))")}
            </div>`)}
            ${actionsHtml(c)}
        </div>`
}

// In list view, the row itself becomes the editor: each column turns into
// its field, in the same place and size, with the actions beneath.
export function rowEditorHtml(c: any): string {
    return `
        <div class="ce-row is-editing${openClass()}" tabindex="-1" role="group" aria-label="Editing ${esc(c.simp)}">
            <div class="cl-hanzi" style="--char-count: ${Math.max(2, c.simp.length)}">${esc(c.simp)}</div>
            <div class="ce-cell ce-cell-pinyin">${pinyinEditorHtml(c, "calc(1.15rem * var(--list-scale, 1) * var(--ui-pinyin, 1))")}</div>
            <div class="ce-cell ce-cell-english">${meaningsEditorHtml(c)}</div>
            <div class="ce-cell ce-cell-note">${noteEditorHtml(c, "calc(.95rem * var(--list-scale, 1) * var(--ui-notes, 1))")}</div>
            <div class="cl-mem">${memoryMeterHtml(c)}</div>
            <div class="cl-hsk"><span class="hsk-tag">${esc(String(c.hsk || "?"))}</span></div>
            ${actionsHtml(c)}
        </div>`
}

export function rerenderCards() {
    if (app.currentView === "collection") renderMyCards()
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
    if (app.editingCardId === cardId) return
    // The card being edited closes as it always does (sliding shut) while
    // this one opens: only the two cards change.
    if (app.editingCardId) finishEditing(true)
    if (!getMyCards().some((c) => c.id === cardId)) return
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
    document.body.classList.add("is-editing")
    pushDialogEntry("edit")
    // This card may still be sliding shut from a moment ago: it opens again.
    clearTimeout(closingTimers.get(cardId))
    closingTimers.delete(cardId)
    redrawCard(cardId)
    // Next frame: the extra parts slide open (CSS transition).
    requestAnimationFrame(() =>
        requestAnimationFrame(() => {
            if (app.editingCardId !== cardId) return
            app.editorOpen = true
            currentEditor()?.classList.add("is-open")
        }),
    )
    // After the transition has drawn the editor: bring it into view. The
    // cursor goes where the card's text was clicked; otherwise in the pinyin
    // where a keyboard won't pop up over it.
    setTimeout(() => {
        const ed = currentEditor()
        // Scroll only if the editor's top is hidden (under the sticky header,
        // or above the screen); a card tapped in view stays where it is.
        const head = document.querySelector(".collection-view-header")?.getBoundingClientRect().bottom ?? 0
        const top = ed?.getBoundingClientRect().top ?? 0
        if (ed && top < head) window.scrollBy({ top: top - head - 12, behavior: "smooth" })
        const field = focus && fieldFor(ed, focus)
        if (field) {
            field.focus({ preventScroll: true })
            setCaret(field, Math.min(focus!.offset, fieldText(field).length))
        } else if (window.matchMedia?.("(pointer: fine)").matches) {
            const pinyin = ed?.querySelector<HTMLElement>(".ce-pinyin")
            pinyin?.focus({ preventScroll: true })
            if (pinyin) setCaret(pinyin, fieldText(pinyin).length)
        }
        else ed?.focus({ preventScroll: true })
    }, 360)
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
    const ed = currentEditor()
    const edits = save && ed ? readEdits(ed) : null
    const id = app.editingCardId
    // Data another window saved meanwhile goes in first, so the edits land
    // on its copy and nothing it changed is written back over.
    for (const apply of pendingExternal.splice(0)) apply()
    const card = id ? getMyCards().find((c) => c.id === id) : null
    if (card && edits) applyEdits(card, edits)
    // Keyboard focus was inside the editor: give it back to the card itself.
    const hadFocus = !!ed?.contains(document.activeElement)
    app.editingCardId = null
    app.editorOpen = false
    document.body.classList.remove("is-editing")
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

export type CardEdits = { pinyin: string; notes: string; defs: { index: number; on: boolean; text: string }[] }
export function readEdits(ed: HTMLElement): CardEdits {
    const texts = ed.querySelectorAll(".ce-def-text")
    const oneLine = (el: Element | null | undefined) => fieldText(el).replace(/\s*\n\s*/g, " ").trim()
    return {
        pinyin: oneLine(ed.querySelector(".ce-pinyin")),
        notes: fieldText(ed.querySelector(".ce-note")).trim(),
        defs: [...ed.querySelectorAll<HTMLElement>(".ce-def-check")].map((c, k) => ({
            index: Number(c.dataset.index),
            on: isOn(c),
            text: oneLine(texts[k]),
        })),
    }
}
export function applyEdits(card: any, edits: CardEdits) {
    const entry = dictionaryEntryFor(card)
    const { pinyin, notes } = edits
    const before = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.english])
    card.customPinyin = !pinyin || pinyin === card.pinyin ? "" : pinyin
    card.notes = notes
    if (entry && edits.defs.length) {
        // In the dictionary's order, whatever order the editor lists them in.
        card.selectedDefs = edits.defs.filter((d) => d.on).map((d) => d.index).sort((a, b) => a - b)
        card.definitionOverrides = {}
        for (const d of edits.defs) {
            if (d.text && d.text !== entry.definitions[d.index]) card.definitionOverrides[d.index] = d.text
        }
        card.english = card.selectedDefs.map((i: number) => card.definitionOverrides[i] || entry.definitions[i]).join("; ")
        if (card.selectedDefs.length < entry.definitions.length) card.english += " (...)"
    }
    const after = JSON.stringify([card.customPinyin, card.notes, card.selectedDefs, card.definitionOverrides, card.english])
    if (before !== after) {
        app.collections[app.currentCollection]!.lastModified = Date.now()
        saveState()
    }
}

;(window as any).removeEditedCard = () => {
    const id = app.editingCardId
    if (id) (window as any).removeCard(id)
}

// Hiding asks first (hidden cards leave the grid); showing doesn't.
;(window as any).toggleCardHiddenInModal = () => {
    const card = editingCard()
    if (!card) return
    const name = app.currentCollection
    const setHidden = (hidden: boolean) => {
        finishEditing(true, false)
        animateCards(() => {
            if (!Object.hasOwn(app.collections, name)) return
            card.hidden = hidden
            app.collections[name]!.lastModified = Date.now()
            saveState()
            if (app.currentCollection === name) renderMyCards()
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

// While the whole collection is edited, Hide is immediate (the card stays,
// faded, so it can be shown again in the same place).
function toggleHiddenNow(id: string | undefined) {
    const card = id ? getMyCards().find((c) => c.id === id) : null
    if (!card) return
    card.hidden = !card.hidden
    app.collections[app.currentCollection]!.lastModified = Date.now()
    saveState()
    renderMyCards()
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

// Enter in the collection's name saves, like Done (it is one line).
document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || (e.target as HTMLElement)?.id !== "collection-title-input") return
    e.preventDefault()
    finishCollectionEditing(true)
})

export function setupCardEditor() {
    const grid = document.getElementById("my-cards-grid")!
    grid.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-ce]")
        if (!btn) return
        const action = btn.dataset.ce
        if (action === "done") finishEditing(true)
        else if (action === "cancel") finishEditing(false)
        else if (action === "hide") {
            if (app.editingCollection) toggleHiddenNow(btn.closest<HTMLElement>("[data-id]")?.dataset.id)
            else (window as any).toggleCardHiddenInModal()
        } else if (action === "delete") {
            const id = app.editingCollection ? btn.closest<HTMLElement>("[data-id]")?.dataset.id : app.editingCardId
            if (id) (window as any).removeCard(id)
        }
        else if (action === "add-note") {
            // The note field slides open (the card had none) and takes the cursor.
            const card = btn.closest<HTMLElement>(".ui-card-combined")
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
            const id = btn.closest<HTMLElement>("[data-id]")?.dataset.id
            if (id) open ? openMeanings.add(id) : openMeanings.delete(id)
        }
        else if (action === "restore") {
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
    })
    // A meaning's toggle: shown on the card or not (click, Space, Enter).
    const toggle = (el: HTMLElement) => setOn(el, !isOn(el))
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
        // Enter in a one-line field (pinyin, a meaning) never adds a line:
        // it saves the card (or, editing the whole collection, does nothing).
        const oneLineField = target.closest(".ce-text:not(.ce-note)")
        if (e.key === "Enter" && oneLineField && !e.isComposing) e.preventDefault()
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
    // A click anywhere outside the card (but not in a dialog) keeps the edits.
    document.addEventListener("pointerdown", (e) => {
        if (!app.editingCardId) return
        const t = e.target as HTMLElement
        // Inside the editor or a dialog: nothing to do. On another card or an
        // add button: its own click finishes this edit (a redraw here would
        // swallow that click).
        if (t.closest(".is-editing, .is-editing-row, .overlay, [data-action='edit-card'], .dashed-add-card, .list-add")) return
        finishEditing(true)
    })
    // Keyboard: when focus leaves the editor for something outside it (not a
    // dialog it opened), the edits are kept the same way.
    grid.addEventListener("focusout", (e) => {
        if (!app.editingCardId) return
        const next = e.relatedTarget as HTMLElement | null
        if (!next || next.closest(".is-editing, .is-editing-row, .overlay, [data-action='edit-card']")) return
        finishEditing(true)
    })
}
