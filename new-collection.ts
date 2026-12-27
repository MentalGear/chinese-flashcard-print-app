// ── New collection: the home page, with a search ───────────────────────────
// New collection slides a search in above the collections (as Add does above
// a collection's cards), and the grid becomes two rows that scroll sideways:
// Collections, first "+ Create" with the name typed, then the collections
// (archived ones too) whose names match; and Presets, the topic lists
// (topics.ts) whose title or keywords match. Typing filters both.
//
// Create (its tile, or Enter) makes an empty collection with the name typed,
// or opens the one that already has it. A preset asks which HSK levels to
// take, then makes the collection with those words and opens it in Add
// (search-page.ts), to trim it or add more. Cancel, Escape or Back leave.
import { app } from "./state.ts"
import { esc } from "./ui.ts"
import { saveState } from "./persist.ts"
import { renderCollections } from "./render.ts"
import { runTransition } from "./transitions.ts"
import { renderBars } from "./bars.ts"
import { popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { restoreOwn } from "./memory.ts"
import { TOPICS, type Topic, type TopicCard } from "./topics.ts"
import { officialHsk } from "./hsk.ts"
import { nameTaken, showNewCollection } from "./collections.ts"

let preset: Topic | null = null
let levelsOff = new Set<number>()
const $ = (id: string) => document.getElementById(id)
const field = () => $("col-name-input") as HTMLInputElement | null
const typed = () => field()?.value.trim() ?? ""
const level = (c: TopicCard) => officialHsk(c.simp) ?? 7 // the official lists (hsk.ts); off them, after HSK 6
const levelName = (l: number) => (l >= 7 ? "Beyond HSK" : `HSK ${l}`)
const levelsOf = (t: Topic) => [...new Set(t.cards.map(level))].sort((a, b) => a - b)
const wordsOf = (t: Topic) => t.cards.filter((c) => !levelsOff.has(level(c)))
const span = (t: Topic) => {
    const ls = levelsOf(t).filter((l) => l < 7)
    return ls.length ? (ls[0] === ls.at(-1) ? `HSK ${ls[0]}` : `HSK ${ls[0]}–${ls.at(-1)}`) : "Beyond HSK"
}

// Presets whose title or keywords hold a word of what is typed (all of them,
// with nothing typed).
function presetsFor(q: string): Topic[] {
    const words = q.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length > 2)
    if (!words.length) return TOPICS
    return TOPICS.filter((t) => {
        const hay = [t.title.toLowerCase(), ...t.keywords]
        return words.some((w) => hay.some((h) => h.includes(w) || (w.length > 3 && w.includes(h))))
    })
}
function collectionsFor(q: string): { name: string; n: number; archived: boolean }[] {
    const has = (name: string) => !q || name.toLowerCase().includes(q.toLowerCase())
    const list = (cols: Record<string, any>, archived: boolean) =>
        Object.entries(cols)
            .filter(([name]) => has(name))
            .map(([name, c]) => ({ name, n: c.cards.length, archived }))
    return [...list(app.collections, false), ...list(app.archivedCollections, true)]
}

const tile = (attrs: string, title: string, sub: string, cls = "") =>
    `<button type="button" class="nc-tile${cls}" ${attrs}><b>${title}</b><span>${sub}</span></button>`

// Where Add New is: the main bar is on top on a computer, at the bottom on a
// phone (index.html BARS); CSS shows the words for the bar's place.
const ADD_NEW_AT = `<strong>Add New</strong> <span class="nc-at-top">at the top right</span><span class="nc-at-bottom">in the bar at the bottom</span>.`
const emptyHtml = (title: string, lead: string) =>
    `<div class="nc-none"><p class="nc-none-title">${title}</p><p class="nc-none-hint">${lead} ${ADD_NEW_AT}</p></div>`

function rowsHtml(): string {
    const q = typed()
    const found0 = collectionsFor(q)
    const cols = !found0.length ? emptyHtml(q ? `No collection is called “${esc(q)}” yet` : "No collections yet", q ? "To make it, press" : "Type a name above, then press") : found0
        .map((c) => tile(`data-nc="${c.archived ? "archived" : "open"}" data-name="${esc(c.name)}"`, esc(c.name), `${c.n} ${c.n === 1 ? "card" : "cards"}${c.archived ? " · archived" : ""}`))
        .join("")
    const found = presetsFor(q)
    const presets = found.length
        ? found.map((t) => tile(`data-nc="preset" data-topic="${t.id}" aria-pressed="${preset?.id === t.id}"`, esc(t.title), `${span(t)} · ${t.cards.length} words`)).join("")
        : `<div class="nc-none"><p class="nc-none-title">No preset matches “${esc(q)}”</p></div>`
    return `<p class="nc-label" id="nc-cols">Existing Collections</p>
        <div class="nc-row" role="group" aria-labelledby="nc-cols">${cols}</div>
        <p class="nc-label" id="nc-presets">Presets</p>
        <div class="nc-row" role="group" aria-labelledby="nc-presets">${presets}</div>
        ${preset ? presetHtml(preset) : ""}
        <p class="nc-note" id="nc-note" aria-live="polite"></p>`
}
// The preset chosen: its levels, each with its count, to take or leave.
function presetHtml(t: Topic): string {
    const chips = levelsOf(t)
        .map((l) => `<button type="button" class="tp-chip" data-level="${l}" aria-pressed="${!levelsOff.has(l)}">${levelName(l)} <span class="tp-chip-n">${t.cards.filter((c) => level(c) === l).length}</span></button>`)
        .join("")
    const n = wordsOf(t).length
    return `<div class="nc-preset">
        <p class="nc-preset-title"><b>${esc(t.title)}</b> <span>${esc(t.scene)}</span></p>
        <div class="tp-chips" role="group" aria-label="HSK levels to take">${chips}</div>
        <button type="button" class="btn btn-primary" id="nc-create" data-nc="make" ${n ? "" : "disabled"}>${n ? `Create with ${n} ${n === 1 ? "word" : "words"}` : "No words chosen"}</button>
    </div>`
}
function draw() {
    const rows = $("new-rows")
    if (rows) rows.innerHTML = rowsHtml()
}
const say = (text: string) => {
    const n = $("nc-note")
    if (n) n.textContent = text
}

/** New collection: the search slides in, the grid becomes the two rows. */
;(window as any).createNewCollection = () => createEmpty()
;(window as any).newCollection = () => {
    if (app.creating) return field()?.focus()
    // From another page: home first. Going up can be a history step, which
    // lands later and leaves this mode, so the mode opens once home is shown.
    // (nextView: a page change still waiting in its transition counts.)
    const home = () => app.currentView === "start" && app.nextView === "start"
    if (!home()) {
        if (app.nextView !== "start") (window as any).showStartView?.()
        const since = Date.now()
        const enter = () => home() && !app.studying ? (window as any).newCollection()
            : Date.now() - since < 1500 ? setTimeout(enter, 30) : console.warn("New collection: home page never showed")
        return void setTimeout(enter, 30)
    }
    preset = null
    levelsOff = new Set()
    const f = field()
    if (f) f.value = ""
    runTransition(() => {
        app.creating = true
        $("new-search")?.removeAttribute("inert")
        $("start-view")?.classList.add("is-creating")
        const rows = $("new-rows")
        if (rows) rows.hidden = false
        draw()
        renderBars()
    }, "swap")
    // its own entry, so Back leaves it and stays on the home page
    pushDialogEntry("new")
    setTimeout(() => field()?.focus({ preventScroll: true }), 60)
}
/** Leaves (Cancel, Escape, Back, or on the way to a collection). */
export function endNewCollection(animate = true) {
    if (!app.creating) return
    const end = () => {
        app.creating = false
        preset = null
        $("new-search")?.setAttribute("inert", "")
        $("start-view")?.classList.remove("is-creating")
        const rows = $("new-rows")
        if (rows) {
            rows.hidden = true
            rows.innerHTML = ""
        }
        if ($("new-search")?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        renderCollections()
    }
    popDialogEntry("new")
    if (animate) runTransition(end, "swap")
    else end()
}
;(window as any).endNewCollection = () => endNewCollection()

// The name typed: an empty collection, or the one that has it already.
function createEmpty() {
    const name = typed()
    if (!name) {
        say("Type the new collection's name first.")
        return field()?.focus()
    }
    if (Object.hasOwn(app.collections, name)) return open(name)
    if (nameTaken(name)) return say(`An archived collection is called “${name}”: pick another name, or restore it from the Archive.`)
    app.collections[name] = { cards: [], lastModified: Date.now(), createdAt: Date.now() }
    saveState()
    endNewCollection(false)
    showNewCollection(name)
}
function open(name: string) {
    endNewCollection(false)
    ;(window as any).openCollection(name)
}
// The preset's words, as a new collection named after it, opened in Add.
function makeFromPreset() {
    if (!preset) return
    const cards = wordsOf(preset).map((c, i) => {
        const card = { ...c, id: crypto.randomUUID(), addedAt: Date.now() - i }
        restoreOwn(app.memory, card) // what the word kept when it last left a collection
        return card
    })
    if (!cards.length) return
    let name = preset.title
    for (let i = 2; nameTaken(name) || Object.hasOwn(app.collections, name); i++) name = `${preset.title} ${i}`
    app.collections[name] = { cards, lastModified: Date.now(), createdAt: Date.now() }
    saveState()
    open(name)
    // in Add, once it has opened: to trim it, or add more
    setTimeout(() => app.currentCollection === name && (window as any).startSearch?.(), 450)
}

export function setupNewCollection() {
    document.addEventListener("input", (e) => {
        if ((e.target as HTMLElement).id === "col-name-input" && app.creating) draw()
    })
    document.addEventListener("keydown", (e) => {
        if (!app.creating) return
        if (e.key === "Enter" && (e.target as HTMLElement).id === "col-name-input" && !e.isComposing) {
            e.preventDefault()
            createEmpty()
        } else if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".overlay.open")) {
            e.preventDefault()
            endNewCollection()
        }
    })
    $("new-rows")?.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("[data-nc], [data-level]")
        if (!b) return
        if (b.dataset.level) {
            const l = Number(b.dataset.level)
            levelsOff.has(l) ? levelsOff.delete(l) : levelsOff.add(l)
            return draw()
        }
        const act = b.dataset.nc
        if (act === "open") open(b.dataset.name || "")
        else if (act === "archived") {
            endNewCollection(false)
            ;(window as any).openArchivedCollectionOptions(b.dataset.name || "")
        } else if (act === "preset") {
            const t = TOPICS.find((x) => x.id === b.dataset.topic) ?? null
            preset = preset?.id === t?.id ? null : t
            levelsOff = new Set()
            draw()
            document.querySelector(".nc-preset")?.scrollIntoView({ block: "nearest", behavior: "smooth" })
        } else if (act === "make") makeFromPreset()
    })
}
