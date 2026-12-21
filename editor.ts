import { entries, loadDictionary, dictionaryReady } from "./dictionary.ts"
import { app, getMyCards } from "./state.ts"
import { ICON_EYE, ICON_EYE_OFF, ICON_TRASH, esc, formatEnglish } from "./ui.ts"
import { animateCards, runTransition } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { confirmDialog, openOverlay, popDialogEntry, pushDialogEntry, setConfirmAction } from "./dialogs.ts"
import { renderMyCards } from "./render.ts"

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

    setConfirmAction(() => {
        const colName = app.currentCollection
        if (colName && Object.hasOwn(app.collections, colName)) {
            const idx = app.collections[colName]!.cards.findIndex((c) => c.id === cardId)
            if (idx !== -1) {
                window.closeEditModal()
                // Look the card up again when removing it: the list can
                // change while the dialog fades (another edit, or leaving).
                animateCards(() => {
                        const col = Object.hasOwn(app.collections, colName) ? app.collections[colName] : null
                        const at = col ? col.cards.findIndex((c) => c.id === cardId) : -1
                        if (!col || at === -1) return
                        col.cards.splice(at, 1)
                        col.lastModified = Date.now()
                        saveState()
                        if (app.currentCollection === colName) renderMyCards()
                })
            }
        }
    })

    openOverlay("shared-confirm-modal")
}

// ── EDITING A CARD IN PLACE ─────────────────────────────────────────────
// Tapping a card turns that same card into its editor, where it is: the
// pinyin, meanings and note become editable in the card's own type, and
// Hide, Delete, Cancel and Done appear at its foot. In list view the row
// opens the same card editor below it. Done, Back or a click elsewhere
// keeps the changes; Cancel or Escape drops them.
// Data saved in another window while this one was editing; applied after.
export let pendingExternalState: (() => void) | null = null
export function deferUntilEditorCloses(apply: () => void) {
    pendingExternalState = apply
}

export function editingCard() {
    if (!app.editingCardId || !app.currentCollection || !Object.hasOwn(app.collections, app.currentCollection)) return null
    return app.collections[app.currentCollection]!.cards.find((c) => c.id === app.editingCardId) ?? null
}
export function dictionaryEntryFor(card: any) {
    return entries.find((x: any) => x.simp === card.simp && x.pinyin === card.pinyin)
}

// The card's editor: the same card, with its text fields editable.
export function cardEditorHtml(c: any): string {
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
        <div class="card ui-card-combined is-editing" tabindex="-1" role="group" aria-label="Editing ${esc(c.simp)}">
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

export function rerenderCards() {
    if (app.currentView === "collection") renderMyCards()
}

;(window as any).openEditModal = (cardId: string) => startEditing(cardId)
export async function startEditing(cardId: string) {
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
    document.body.classList.add("is-editing")
    pushDialogEntry("edit")
    runTransition(rerenderCards, "edit")
    // After the transition has drawn the editor: bring it into view, and put
    // the cursor in the pinyin where a keyboard won't pop up over it.
    setTimeout(() => {
        const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
        ed?.scrollIntoView({ block: "nearest", behavior: "smooth" })
        if (window.matchMedia?.("(pointer: fine)").matches) ed?.querySelector<HTMLInputElement>("#ce-pinyin")?.focus({ preventScroll: true })
        else ed?.focus({ preventScroll: true })
    }, 360)
}

// Ends editing. save: keep what was typed. rerender: redraw the cards now
// (callers that redraw in their own transition pass false).
export function finishEditing(save: boolean, rerender = true) {
    const ed = document.querySelector<HTMLElement>("#my-cards-grid .is-editing")
    const edits = save && ed ? readEdits(ed) : null
    const id = app.editingCardId
    // Data another window saved meanwhile goes in first, so the edits land
    // on its copy and nothing it changed is written back over.
    if (pendingExternalState) {
        const apply = pendingExternalState
        pendingExternalState = null
        apply()
    }
    const card = id ? getMyCards().find((c) => c.id === id) : null
    if (card && edits) applyEdits(card, edits)
    // Keyboard focus was inside the editor: give it back to the card itself.
    const hadFocus = !!ed?.contains(document.activeElement)
    app.editingCardId = null
    document.body.classList.remove("is-editing")
    popDialogEntry("edit")
    if (rerender) runTransition(rerenderCards, "edit")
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
        pinyin: ed.querySelector<HTMLInputElement>("#ce-pinyin")?.value.trim() ?? "",
        notes: ed.querySelector<HTMLTextAreaElement>("#ce-note")?.value.trim() ?? "",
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

export function setupCardEditor() {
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
