import { entries, loadDictionary, dictionaryReady } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import { ICON_EYE, ICON_EYE_OFF, ICON_TRASH, esc, formatEnglish } from "./ui.ts"
import { animateCards, runTransition } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { confirmDialog, onOverlayOpen, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { renderMyCards } from "./render.ts"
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
export function dictionaryEntryFor(card: any) {
    return entries.find((x: any) => x.simp === card.simp && x.pinyin === card.pinyin)
}

// The meanings, as checkboxes (show on the card) with editable text.
function meaningsEditorHtml(c: any): string {
    const entry = dictionaryEntryFor(c)
    return entry
        ? `<ul class="definition-list ce-defs">${entry.definitions
              .map((d: string, i: number) => {
                  const on = c.selectedDefs ? c.selectedDefs.includes(i) : true
                  const text = c.definitionOverrides?.[i] || d
                  return `<li class="definition-item ce-def ce-restorable${on ? "" : " is-off"}">
                    <input type="checkbox" class="ce-def-check" data-index="${i}" ${on ? "checked" : ""} aria-label="Show this meaning on the card">
                    <input type="text" class="ce-input ce-def-text" data-index="${i}" data-original="${esc(d)}" value="${esc(text)}" aria-label="Meaning ${i + 1}">
                    ${restoreHtml(d, text)}
                  </li>`
              })
              .join("")}</ul>`
        : `<div class="card-field-value english-ui ce-static">${formatEnglish(c.customEnglish || c.english, true)}</div>
           <p class="ce-hint">Not in the dictionary with this pinyin, so the meanings can't be picked here.</p>`
}

// A field changed from the dictionary's value gets ↺ at its end; pointing
// at it shows the original, tapping it opens the original with a Restore
// button underneath (so it works on touch too).
const restoreHtml = (original: string, current: string) =>
    `<button type="button" class="ce-restore" data-ce="restore" title="Original: ${esc(original)}" aria-label="Show the original: ${esc(original)}" aria-expanded="false" ${current.trim() === original.trim() ? "hidden" : ""}>↺</button>
     <div class="ce-orig" hidden><span class="ce-orig-label">Original</span> <span class="ce-orig-value">${esc(original)}</span><button type="button" class="ce-orig-use" data-ce="use-original">Restore</button></div>`

const pinyinEditorHtml = (c: any, size: string) => `<div class="ce-pinyin-row ce-restorable">
                    <input type="text" ${app.editingCollection ? "" : 'id="ce-pinyin"'} class="ce-input ce-pinyin" value="${esc(c.customPinyin || c.pinyin || "")}" data-original="${esc(c.pinyin || "")}" style="font-size: ${size}" autocomplete="off" spellcheck="false" aria-label="Pinyin">
                    ${restoreHtml(c.pinyin || "", c.customPinyin || c.pinyin || "")}
                </div>`

const noteEditorHtml = (c: any, size: string) =>
    `<textarea ${app.editingCollection ? "" : 'id="ce-note"'} class="ce-input ce-note" rows="1" placeholder="Add a note" aria-label="Note" style="font-size: ${size}">${esc(c.notes || "")}</textarea>`

// Parts the card doesn't show when not editing (the buttons, an empty note)
// slide open rather than appear at once: the layout grows a frame at a time,
// so the cards below move smoothly instead of jumping.
const reveal = (html: string, extra = "") => `<div class="ce-reveal ${extra}"><div class="ce-reveal-inner">${html}</div></div>`

const actionsHtml = (c: any) => `<div class="ce-actions">
                <button type="button" class="btn btn-secondary ce-icon" data-ce="hide" title="${c.hidden ? "Show card" : "Hide card"}" aria-label="${c.hidden ? "Show card" : "Hide card"}">${c.hidden ? ICON_EYE : ICON_EYE_OFF}</button>
                <button type="button" class="btn btn-secondary ce-icon" data-ce="delete" title="Delete card" aria-label="Delete card">${ICON_TRASH}</button>
                ${app.editingCollection ? "" : `<span class="ce-spacer"></span>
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
    const title = document.querySelector<HTMLInputElement>("#collection-title-input")?.value
    const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
    const activeEd = active?.closest<HTMLElement>(".is-editing")
    const fieldsOf = (ed: HTMLElement) => [...ed.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")]
    const at = activeEd ? { id: idOf(activeEd), i: fieldsOf(activeEd).indexOf(active!), sel: [active!.selectionStart, active!.selectionEnd] } : null
    const titleFocused = active?.id === "collection-title-input"
    if (!kept.size && title === undefined) return () => {}
    return () => {
        for (const now of editors()) {
            const edits = kept.get(idOf(now))
            if (!edits) continue
            const pinyin = now.querySelector<HTMLInputElement>(".ce-pinyin")
            if (pinyin) pinyin.value = edits.pinyin
            const note = now.querySelector<HTMLTextAreaElement>(".ce-note")
            if (note) {
                note.value = edits.notes
                fitNote(note)
            }
            const checks = now.querySelectorAll<HTMLInputElement>(".ce-def-check")
            const texts = now.querySelectorAll<HTMLInputElement>(".ce-def-text")
            edits.defs.forEach((d, k) => {
                if (checks[k]) {
                    checks[k]!.checked = d.on
                    checks[k]!.closest(".ce-def")?.classList.toggle("is-off", !d.on)
                }
                if (texts[k]) texts[k]!.value = d.text
            })
            for (const f of now.querySelectorAll<HTMLInputElement>("input[data-original]")) {
                const field = f.closest(".ce-restorable")
                if (field) showRestore(field, f)
            }
        }
        const titleInput = document.querySelector<HTMLInputElement>("#collection-title-input")
        if (titleInput && title !== undefined) titleInput.value = title
        if (titleFocused) titleInput?.focus({ preventScroll: true })
        else if (at && at.i !== -1) {
            const ed = editors().find((e) => idOf(e) === at.id)
            const back = ed ? fieldsOf(ed)[at.i] : null
            if (back) {
                back.focus({ preventScroll: true })
                if ("setSelectionRange" in back) back.setSelectionRange(at.sel[0] ?? null, at.sel[1] ?? null)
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
    loadDictionary()
        .catch((err) => console.warn("Dictionary not loaded for editing:", err))
        .then(() => {
            if (!app.editingCollection) return
            runTransition(() => {
                renderMyCards()
                document.querySelectorAll<HTMLTextAreaElement>("#my-cards-grid .ce-note").forEach(fitNote)
            }, "edit")
            requestAnimationFrame(() => requestAnimationFrame(() => app.editingCollection && open()))
        })
}
/** Ends editing the collection: save keeps every card's edits and the new
 *  name. Returns false (and stays) if the new name can't be used. */
export function finishCollectionEditing(save: boolean, rerender = true): boolean {
    if (!app.editingCollection) return true
    if (save) {
        const title = document.querySelector<HTMLInputElement>("#collection-title-input")?.value.trim()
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
    if (rerender) runTransition(renderMyCards, "edit")
    return true
}
;(window as any).startCollectionEditing = startCollectionEditing
;(window as any).finishCollectionEditing = (save: boolean) => finishCollectionEditing(save)

// The card's editor: the same card, with its text fields editable.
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
                <div class="english-ui" style="font-size: calc(1.2rem * var(--ui-english, 1)); font-weight: 500">${meaningsEditorHtml(c)}</div>
            </div>
            ${(c.notes ? (h: string) => h : reveal)(`<div class="card-field" style="margin-top:5px">
                <div class="card-field-label">Note</div>
                ${noteEditorHtml(c, "calc(1.1rem * var(--ui-notes, 1))")}
            </div>`)}
            ${reveal(actionsHtml(c))}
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
            <div class="cl-hsk"><span class="hsk-tag">${esc(String(c.hsk || "?"))}</span></div>
            ${reveal(actionsHtml(c), "ce-reveal-row")}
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
    if (app.editingCardId) finishEditing(true, false)
    if (!getMyCards().some((c) => c.id === cardId)) return
    // The editor lists the word's dictionary meanings; usually already loaded.
    if (!dictionaryReady()) {
        const collection = app.currentCollection
        await loadDictionary().catch(() => {})
        // While it loaded, the user may have left, opened another card, or
        // the card may have gone: then this request is stale.
        if (app.editingCardId || app.currentView !== "collection" || app.currentCollection !== collection) return
        if (!getMyCards().some((c) => c.id === cardId)) return
    }
    app.editingCardId = cardId
    app.editorOpen = false // opening: drawn shut, then slides open
    document.body.classList.add("is-editing")
    pushDialogEntry("edit")
    if (closingTimer) clearTimeout(closingTimer)
    closingTimer = null
    rerenderCards()
    const note = document.querySelector<HTMLTextAreaElement>("#my-cards-grid .is-editing .ce-note")
    if (note) fitNote(note)
    // Next frame: the extra parts slide open (CSS transition).
    requestAnimationFrame(() =>
        requestAnimationFrame(() => {
            if (app.editingCardId !== cardId) return
            app.editorOpen = true
            document.querySelector("#my-cards-grid .is-editing")?.classList.add("is-open")
        }),
    )
    // After the transition has drawn the editor: bring it into view. The
    // cursor goes where the card's text was clicked; otherwise in the pinyin
    // where a keyboard won't pop up over it.
    setTimeout(() => {
        const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
        // Scroll only if the editor's top is hidden (under the sticky header,
        // or above the screen); a card tapped in view stays where it is.
        const head = document.querySelector(".collection-view-header")?.getBoundingClientRect().bottom ?? 0
        const top = ed?.getBoundingClientRect().top ?? 0
        if (ed && top < head) window.scrollBy({ top: top - head - 12, behavior: "smooth" })
        const field = focus && fieldFor(ed, focus)
        if (field) {
            field.focus({ preventScroll: true })
            const at = Math.min(focus!.offset, field.value.length)
            field.setSelectionRange(at, at)
        } else if (window.matchMedia?.("(pointer: fine)").matches) ed?.querySelector<HTMLInputElement>(".ce-pinyin")?.focus({ preventScroll: true })
        else ed?.focus({ preventScroll: true })
    }, 360)
}

function fieldFor(ed: HTMLElement | null, f: FocusTarget): HTMLInputElement | HTMLTextAreaElement | null {
    if (!ed) return null
    if (f.field === "pinyin") return ed.querySelector(".ce-pinyin")
    if (f.field === "note") return ed.querySelector(".ce-note")
    const meanings = [...ed.querySelectorAll<HTMLInputElement>(".ce-def-text")]
    return meanings.find((m) => m.value.trim() === f.text?.trim()) ?? meanings.find((m) => !m.closest(".is-off")) ?? null
}

// The note box is as tall as its text, like the note shown on the card.
function fitNote(t: HTMLTextAreaElement) {
    t.style.height = "auto"
    t.style.height = `${t.scrollHeight + (t.offsetHeight - t.clientHeight)}px`
}

const REVEAL_MS = 260 // matches .ce-reveal's transition in index.html
let closingTimer: ReturnType<typeof setTimeout> | null = null

// Ends editing. save: keep what was typed. rerender: redraw the cards now
// (callers that redraw in their own transition pass false).
export function finishEditing(save: boolean, rerender = true) {
    const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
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
    if (rerender) {
        // The extra parts slide shut first; then the card shows its text again.
        const open = document.querySelector("#my-cards-grid .is-editing.is-open")
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        if (open && !reduce) {
            open.classList.remove("is-open")
            if (closingTimer) clearTimeout(closingTimer)
            closingTimer = setTimeout(() => {
                closingTimer = null
                runTransition(rerenderCards, "edit")
            }, REVEAL_MS)
        } else runTransition(rerenderCards, "edit")
    }
    if (hadFocus && id) {
        setTimeout(() => {
            document
                .querySelector<HTMLElement>(`#my-cards-grid [data-id="${CSS.escape(id)}"] [data-action="edit-card"], #my-cards-grid [data-id="${CSS.escape(id)}"][data-action="edit-card"]`)
                ?.focus({ preventScroll: true })
        }, 360)
    }
}
;(window as any).closeEditModal = () => finishEditing(false, false)

export type CardEdits = { pinyin: string; notes: string; defs: { index: number; on: boolean; text: string }[] }
export function readEdits(ed: HTMLElement): CardEdits {
    const texts = ed.querySelectorAll<HTMLInputElement>(".ce-def-text")
    return {
        pinyin: ed.querySelector<HTMLInputElement>(".ce-pinyin")?.value.trim() ?? "",
        notes: ed.querySelector<HTMLTextAreaElement>(".ce-note")?.value.trim() ?? "",
        defs: [...ed.querySelectorAll<HTMLInputElement>(".ce-def-check")].map((c, k) => ({
            index: Number(c.dataset.index),
            on: c.checked,
            text: texts[k]?.value.trim() ?? "",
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
function showRestore(field: Element, input: HTMLInputElement) {
    const btn = field.querySelector<HTMLElement>(".ce-restore")
    const panel = field.querySelector<HTMLElement>(".ce-orig")
    const differs = input.value.trim() !== (input.dataset.original || "").trim()
    if (btn) btn.hidden = !differs
    if (panel && !differs) {
        panel.hidden = true
        btn?.setAttribute("aria-expanded", "false")
    }
}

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
        else if (action === "restore") {
            const panel = btn.parentElement?.querySelector<HTMLElement>(".ce-orig")
            if (!panel) return
            panel.hidden = !panel.hidden
            btn.setAttribute("aria-expanded", String(!panel.hidden))
            if (!panel.hidden) panel.querySelector<HTMLElement>(".ce-orig-use")?.focus()
        } else if (action === "use-original") {
            const field = btn.closest(".ce-restorable")
            const input = field?.querySelector<HTMLInputElement>("input[data-original]")
            if (!field || !input) return
            input.value = input.dataset.original || ""
            showRestore(field, input)
            input.focus()
        }
    })
    grid.addEventListener("input", (e) => {
        const t = e.target as HTMLInputElement
        if (t.classList.contains("ce-note")) fitNote(t as unknown as HTMLTextAreaElement)
        const field = t.dataset.original !== undefined ? t.closest(".ce-restorable") : null
        if (field) showRestore(field, t)
        if (t.classList.contains("ce-def-check")) t.closest(".ce-def")?.classList.toggle("is-off", !t.checked)
    })
    grid.addEventListener("keydown", (e) => {
        if (!app.editingCardId) return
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
