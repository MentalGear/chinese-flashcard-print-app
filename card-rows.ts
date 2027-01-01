// ── A word card's data rows (one renderer for every surface) ────────────────
// Under the hanzi and pinyin, a card's other fields are one quiet table of
// rows, a label and a value each: Meaning, Measure word, Traditional, Notes.
// The collection's cards, the floating card, the editor, study and the
// printed backs all draw their rows here, so they are the same rows.
//
// A row with nothing to say is left out. The secondary rows (Measure word,
// Traditional, Notes) can each be hidden: on screen (Settings → Appearance)
// and in print (Print options), separately. Hiding is by attribute, not by
// leaving the row out of the markup: data-row-<name>="off" on an ancestor
// hides it, and the nearest ancestor that says decides (as data-english
// does), so the Settings dialog can try a draft and the print area can differ
// from the screen, with nothing redrawn and nothing under the table moving.
import { dictionaryEntryFor, ensureEntriesFor, entriesFetched } from "./dictionary.ts"
import { measureWords } from "./meanings.ts"
import { esc } from "./ui.ts"
import { PREF_KEYS } from "./prefs.ts"

export const ROWS = ["measure", "trad", "notes"] as const
export type RowName = (typeof ROWS)[number]
export type RowsShown = Record<RowName, boolean>
export const ROW_LABELS: Record<RowName, string> = { measure: "Measure word", trad: "Traditional", notes: "Notes" }

// ── Which rows show ─────────────────────────────────────────────────────────
const SCREEN_KEYS: Record<RowName, string> = { measure: PREF_KEYS.rowMeasure, trad: PREF_KEYS.rowTrad, notes: PREF_KEYS.rowNotes }
/** On screen every row shows unless switched off. */
export const screenRows = (): RowsShown => ({
    measure: localStorage.getItem(SCREEN_KEYS.measure) !== "off",
    trad: localStorage.getItem(SCREEN_KEYS.trad) !== "off",
    notes: localStorage.getItem(SCREEN_KEYS.notes) !== "off",
})
export function saveScreenRows(r: RowsShown) {
    for (const n of ROWS) r[n] ? localStorage.removeItem(SCREEN_KEYS[n]) : localStorage.setItem(SCREEN_KEYS[n], "off")
}
export const SCREEN_ROW_KEYS = Object.values(SCREEN_KEYS)
/** In print, Measure word and Traditional show unless switched off; Notes
 *  keep the print dialog's own setting (app.includeNotesInPrint, printNotes). */
export const printRows = (notes: boolean): RowsShown => ({
    measure: localStorage.getItem(PREF_KEYS.printMeasure) !== "off",
    trad: localStorage.getItem(PREF_KEYS.printTrad) !== "off",
    notes,
})
export function savePrintRow(n: "measure" | "trad", on: boolean) {
    const k = n === "measure" ? PREF_KEYS.printMeasure : PREF_KEYS.printTrad
    on ? localStorage.removeItem(k) : localStorage.setItem(k, "off")
}
/** Puts `rows` on `el` as data-row-* attributes (the page, the Settings
 *  dialog while a draft is tried, the print area and its preview). */
export function applyRowsTo(el: HTMLElement | null, rows: RowsShown | null) {
    if (!el) return
    for (const n of ROWS) {
        if (rows) el.setAttribute(`data-row-${n}`, rows[n] ? "on" : "off")
        else el.removeAttribute(`data-row-${n}`)
    }
}

// ── Traditional ─────────────────────────────────────────────────────────────
type CardLike = { id?: string; simp: string; pinyin: string; english?: string; notes?: string; trad?: string }
// A word's entry comes from the dictionary worker, which takes a moment to
// start; the traditional forms already seen are kept (by word and reading,
// "" for the same form), so a card drawn again shows its row at once rather
// than growing one when the worker answers. A cache, not card data: it is
// never synced, and losing it costs one late row.
let seen: Record<string, string> | null = null
const seenKey = (c: { simp: string; pinyin: string }) => `${c.simp}\t${c.pinyin}`
function seenMap(): Record<string, string> {
    if (seen) return seen
    try {
        seen = JSON.parse(localStorage.getItem(PREF_KEYS.tradSeen) || "{}") ?? {}
    } catch (err) {
        console.warn("Traditional forms cache unreadable, starting afresh:", err)
        seen = {}
    }
    return seen!
}
let saving = false
function remember(c: { simp: string; pinyin: string }, trad: string) {
    const m = seenMap()
    if (m[seenKey(c)] === trad) return
    m[seenKey(c)] = trad
    if (saving) return
    saving = true
    setTimeout(() => {
        saving = false
        try {
            localStorage.setItem(PREF_KEYS.tradSeen, JSON.stringify(seenMap()))
        } catch (err) {
            console.warn("Traditional forms cache not saved:", err)
        }
    }, 500)
}
/** The word's traditional form when it is written differently; "" when it
 *  is the same, or not known (yet: its dictionary entry comes from the
 *  worker, ensureEntriesFor). */
export function tradOf(c: CardLike): string {
    let t = c.trad
    if (t === undefined && entriesFetched(c)) {
        t = dictionaryEntryFor(c)?.trad ?? ""
        remember(c, t === c.simp ? "" : t)
    }
    if (t === undefined) t = seenMap()[seenKey(c)] ?? ""
    return t && t !== c.simp ? t : ""
}
const tradKnown = (c: CardLike) => c.trad !== undefined || entriesFetched(c) || seenKey(c) in seenMap()
// Cards drawn before their entry was fetched ask for it, together, once; the
// rows waiting for it get their Traditional row when it comes (fillTraditional).
const waiting = new Map<string, { simp: string; pinyin: string }>()
let asking = false
function askLater(c: CardLike) {
    waiting.set(`${c.simp}\t${c.pinyin}`, { simp: c.simp, pinyin: c.pinyin })
    if (asking) return
    asking = true
    queueMicrotask(() => {
        asking = false
        const list = [...waiting.values()]
        waiting.clear()
        ensureEntriesFor(list)
            .then(() => fillTraditional())
            .catch((err: unknown) => console.warn("Dictionary lookup failed (Traditional row):", err))
    })
}

// ── The rows ────────────────────────────────────────────────────────────────
const rowHtml = (name: string, label: string, value: string, edit = false) =>
    edit
        ? `<div class="card-row" data-row="${name}"><div class="card-row-label">${label}</div><div class="card-row-value">${value}</div></div>`
        : `<div class="card-row" data-row="${name}"><dt class="card-row-label">${label}</dt><dd class="card-row-value">${value}</dd></div>`
const measureValue = (c: CardLike) =>
    measureWords(c)
        .map((w) => `<span class="card-row-zh" lang="zh-Hans">${esc(w.word)}</span>${w.pinyin ? ` <span lang="zh-Latn-pinyin">${esc(w.pinyin)}</span>` : ""}`)
        .join('<span class="card-row-sep" aria-hidden="true"> · </span>')
const tradValue = (t: string) => `<span class="card-row-zh" lang="zh-Hant">${esc(t)}</span>`
const notesValue = (c: CardLike) => `<div class="card-row-note" data-field="note">${esc(c.notes ?? "")}</div>`

/** A row's value for a card, as the card draws it ("" when it has nothing
 *  to say and is left out). The one test of whether a card has a row: the
 *  previews (appearance.ts previewCard) use it to pick a card that shows
 *  every row that can be switched, so a new row kind is required there too. */
export function rowValue(c: CardLike, r: RowName): string {
    if (r === "measure") return measureValue(c)
    if (r === "trad") {
        const t = tradOf(c)
        return t ? tradValue(t) : ""
    }
    return c.notes ? notesValue(c) : ""
}
export const hasEveryRow = (c: CardLike) => ROWS.every((r) => !!rowValue(c, r))

export interface RowsOptions {
    /** The Meaning row's value, as this surface writes it (a list with its
     *  chip on screen, the editor's checkboxes, an inline line on A8).
     *  Left out: no Meaning row (study shows the meanings on their own). */
    meaning?: string
    /** The Notes row's value, when it isn't the notes as text (the editor's
     *  field). With `notesAlways` the row is there even with no notes. */
    notes?: string
    notesAlways?: boolean
    /** Wraps the Notes row (the editor slides an empty one open). */
    wrapNotes?: (row: string) => string
    /** Editable: plain divs, not a definition list. */
    edit?: boolean
    /** Extra classes on the table. */
    className?: string
    /** Extra attributes on the table (study's aria-hidden, say). */
    attrs?: string
}
/** A card's rows: Meaning, Measure word, Traditional, Notes, those with a
 *  value. Every surface draws its rows with this. */
export function cardRowsHtml(c: CardLike, o: RowsOptions = {}): string {
    const rows: string[] = []
    if (o.meaning) rows.push(rowHtml("meaning", "Meaning", o.meaning, o.edit))
    const measure = rowValue(c, "measure")
    if (measure) rows.push(rowHtml("measure", ROW_LABELS.measure, measure, o.edit))
    const trad = rowValue(c, "trad")
    const tradUnknown = !tradKnown(c)
    if (trad) rows.push(rowHtml("trad", ROW_LABELS.trad, trad, o.edit))
    else if (tradUnknown) askLater(c)
    if (o.notes !== undefined ? o.notes && (c.notes || o.notesAlways) : c.notes)
        rows.push((o.wrapNotes ?? ((r: string) => r))(rowHtml(o.edit ? "notes-edit" : "notes", ROW_LABELS.notes, o.notes ?? rowValue(c, "notes"), o.edit)))
    if (!rows.length && !tradUnknown) return ""
    const tag = o.edit ? "div" : "dl"
    const wait = tradUnknown ? ` data-trad-wait="${esc(c.simp)}\t${esc(c.pinyin)}"` : ""
    return `<${tag} class="card-rows${o.className ? ` ${o.className}` : ""}"${wait}${o.attrs ? ` ${o.attrs}` : ""}>${rows.join("")}</${tag}>`
}

/** Rows drawn before their word's entry came get their Traditional row, in
 *  its place (before Notes), once it has. Tells whoever fits the rows
 *  (the print area: a back must still fit) with a "card-rows-filled" event. */
export function fillTraditional(root: ParentNode = document) {
    const filled: HTMLElement[] = []
    for (const dl of root.querySelectorAll<HTMLElement>(".card-rows[data-trad-wait]")) {
        const [simp = "", pinyin = ""] = (dl.dataset.tradWait ?? "").split("\t")
        const w = { simp, pinyin }
        if (!entriesFetched(w)) continue
        delete dl.dataset.tradWait
        const t = tradOf(w)
        if (!t || dl.querySelector('[data-row="trad"]')) continue
        const t2 = document.createElement("template")
        t2.innerHTML = rowHtml("trad", ROW_LABELS.trad, tradValue(t), dl.tagName !== "DL")
        const row = t2.content.firstElementChild!
        dl.insertBefore(row, dl.querySelector('[data-row="notes"], [data-row="notes-edit"]'))
        filled.push(dl)
    }
    if (filled.length) document.dispatchEvent(new CustomEvent("card-rows-filled", { detail: filled }))
}
