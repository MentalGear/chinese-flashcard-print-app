// ── New collection: the home page, with a search ───────────────────────────
// New collection slides a search in above the home page, which shows the
// Example Collections in a grid (every one in view): one for each HSK level
// (the official words, from the dictionary) and the topic lists (topics.ts).
// Typing a name filters them, and slides in My Collections above them: the
// collections (archived ones too) whose names match, or, with none, where
// Add New is.
//
// Add New (in the main bar, or Enter) makes an empty collection with the
// name typed, or opens the one that already has it. An example, chosen,
// opens a panel under its row: its levels as toggles (a topic's words span
// several), and one Create button under them; the collection is made with
// those words and opens in Add (search-page.ts), to trim it or add more.
// Cancel, Escape or Back leave.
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
import { HSK_LEVELS } from "./hsk-words.ts"
import { hskLevelWords } from "./dictionary.ts"
import { cardFor } from "./search-page.ts"

// An example collection: a topic list (its words given), or an HSK level
// (its words looked up when it's made).
type Example = { id: string; title: string; scene: string; keywords: string[]; hsk?: number; cards: TopicCard[] }
const HSK_EXAMPLES: Example[] = HSK_LEVELS.map((list, i) => ({
    id: `hsk${i + 1}`,
    title: `HSK ${i + 1}`,
    scene: `All ${list.split(" ").filter(Boolean).length.toLocaleString("en")} words of level ${i + 1}, as the official list has them`,
    keywords: ["hsk", `hsk${i + 1}`, `level`, String(i + 1)],
    hsk: i + 1,
    cards: [],
}))
const EXAMPLES: Example[] = [...HSK_EXAMPLES, ...TOPICS]
const sizeOf = (t: Example) => (t.hsk ? HSK_LEVELS[t.hsk - 1]!.split(" ").filter(Boolean).length : t.cards.length)

let preset: Example | null = null
let levelsOff = new Set<number>()
const $ = (id: string) => document.getElementById(id)
const field = () => $("col-name-input") as HTMLInputElement | null
const typed = () => field()?.value.trim() ?? ""
const level = (c: TopicCard) => officialHsk(c.simp) ?? 7 // the official lists (hsk.ts); off them, after HSK 6
const levelName = (l: number) => (l >= 7 ? "Beyond HSK" : `HSK ${l}`)
const levelsOf = (t: Example) => [...new Set(t.cards.map(level))].sort((a, b) => a - b)
const wordsOf = (t: Example) => t.cards.filter((c) => !levelsOff.has(level(c)))
const span = (t: Example) => {
    if (t.hsk) return `HSK ${t.hsk}`
    const ls = levelsOf(t).filter((l) => l < 7)
    return ls.length ? (ls[0] === ls.at(-1) ? `HSK ${ls[0]}` : `HSK ${ls[0]}–${ls.at(-1)}`) : "Beyond HSK"
}

// Examples whose title or keywords hold a word of what is typed (all of
// them, with nothing typed). "hsk 2" finds HSK 2; "hsk", every level.
function presetsFor(q: string): Example[] {
    const words = q.toLowerCase().split(/[^a-zà-ÿ0-9]+/).filter((w) => w.length > 2 || /^\d$/.test(w))
    if (!words.length) return EXAMPLES
    const level = words.find((w) => /^\d$/.test(w))
    return EXAMPLES.filter((t) => {
        if (t.hsk && level) return words.includes("hsk") && String(t.hsk) === level
        const hay = [t.title.toLowerCase(), ...t.keywords]
        return words.some((w) => !/^\d$/.test(w) && hay.some((h) => h.includes(w) || (w.length > 3 && w.includes(h))))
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

// The page's parts stay while it's open (so My Collections can slide in);
// what is typed or chosen redraws their contents.
const SHELL = `<div class="nc-mine" id="nc-mine" aria-hidden="true">
        <div class="nc-mine-inner">
            <p class="nc-label" id="nc-cols">My Collections</p>
            <div class="nc-row" role="group" aria-labelledby="nc-cols" id="nc-mine-row"></div>
        </div>
    </div>
    <p class="nc-label" id="nc-presets">Example Collections</p>
    <div class="nc-row" role="group" aria-labelledby="nc-presets" id="nc-examples-row"></div>
    <div id="nc-panel"></div>
    <p class="nc-note" id="nc-note" aria-live="polite"></p>`

function mineHtml(q: string): string {
    const found = collectionsFor(q)
    if (!found.length) return emptyHtml(`No collection is called “${esc(q)}” yet`, "To make it, press")
    return found
        .map((c) => tile(`data-nc="${c.archived ? "archived" : "open"}" data-name="${esc(c.name)}"`, esc(c.name), `${c.n} ${c.n === 1 ? "card" : "cards"}${c.archived ? " · archived" : ""}`))
        .join("")
}
function examplesHtml(q: string): string {
    const found = presetsFor(q)
    if (!found.length) return `<div class="nc-none"><p class="nc-none-title">No example collection matches “${esc(q)}”</p></div>`
    return found
        .map((t) => tile(`data-nc="preset" data-topic="${t.id}" aria-pressed="${preset?.id === t.id}"`, esc(t.title), t.hsk ? words(sizeOf(t)) : `${span(t)} · ${words(sizeOf(t))}`, t.hsk ? " nc-hsk" : ""))
        .join("")
}
const words = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "word" : "words"}`
const CHECK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`
// The example chosen: what it is; for a topic, its levels as toggles (a tick
// in a box: on is taken), each with its count; then one button that makes it.
function presetHtml(t: Example): string {
    const levels = t.hsk ? [] : levelsOf(t)
    const toggles = levels
        .map((l) => {
            const on = !levelsOff.has(l)
            return `<button type="button" class="tp-chip" role="checkbox" data-level="${l}" aria-checked="${on}"><span class="tp-box">${CHECK}</span><span class="tp-chip-name">${levelName(l)}</span><span class="tp-chip-n">${words(t.cards.filter((c) => level(c) === l).length)}</span></button>`
        })
        .join("")
    const n = t.hsk ? sizeOf(t) : wordsOf(t).length
    return `<section class="nc-preset" aria-labelledby="nc-preset-title">
        <div class="nc-preset-head">
            <h3 class="nc-preset-title" id="nc-preset-title">${esc(t.title)}</h3>
            <p class="nc-preset-scene">${esc(t.scene)}</p>
        </div>
        ${levels.length > 1 ? `<div class="nc-step">
            <p class="nc-step-label" id="nc-levels-label">Words from these levels <span>(tap one to leave it out)</span></p>
            <div class="tp-chips" role="group" aria-labelledby="nc-levels-label">${toggles}</div>
        </div>` : ""}
        <button type="button" class="btn btn-primary btn-cta nc-create" id="nc-create" data-nc="make" ${n ? "" : "disabled"}>${n ? `Create “${esc(t.title)}” with ${words(n)}` : "Choose at least one level"}</button>
    </section>`
}
function draw(what: "all" | "panel" = "all") {
    const rows = $("new-rows")
    if (!rows) return
    if (!rows.querySelector("#nc-examples-row")) rows.innerHTML = SHELL
    const q = typed()
    if (what === "all") {
        const mine = $("nc-mine")!
        mine.classList.toggle("is-shown", !!q)
        mine.setAttribute("aria-hidden", String(!q))
        mine.toggleAttribute("inert", !q)
        if (q) $("nc-mine-row")!.innerHTML = mineHtml(q)
        const grid = $("nc-examples-row")!, pnl = $("nc-panel")
        if (pnl && pnl.parentElement === grid) grid.after(pnl) // kept out of the redraw
        grid.innerHTML = examplesHtml(q)
    }
    const panel = $("nc-panel")!
    panel.innerHTML = preset ? presetHtml(preset) : ""
    placePanel()
}
/** The chosen example's panel right under its row of the grid (after the
 *  row's last tile, across the whole row), so it opens where the eye is. */
function placePanel() {
    const panel = $("nc-panel"), grid = $("nc-examples-row")
    if (!panel || !grid) return
    const tile = preset ? grid.querySelector<HTMLElement>(`[data-topic="${CSS.escape(preset.id)}"]`) : null
    if (!tile) {
        if (panel.parentElement === grid) grid.after(panel) // its home, under the grid
        return
    }
    let last = tile
    for (let n = tile.nextElementSibling as HTMLElement | null; n && n !== panel; n = n.nextElementSibling as HTMLElement | null) {
        if (n.offsetTop !== tile.offsetTop) break
        last = n
    }
    if (last.nextElementSibling !== panel) last.after(panel)
}
if (typeof window !== "undefined") window.addEventListener("resize", () => preset && placePanel())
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
    // beside the sidebar: the page's own calm crossfade (transitions: "pane")
    const kind = document.documentElement.hasAttribute("data-panes") ? "pane" : "swap"
    runTransition(() => {
        app.creating = true
        $("new-search")?.removeAttribute("inert")
        $("start-view")?.classList.add("is-creating")
        const rows = $("new-rows")
        if (rows) rows.hidden = false
        draw()
        renderBars()
    }, kind)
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
    if (animate) runTransition(end, document.documentElement.hasAttribute("data-panes") ? "pane" : "swap")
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
// The example's words, as a new collection named after it, opened in Add.
// An HSK level's come from the dictionary (its worker), as Add makes them.
let making = false
async function makeFromPreset() {
    const t = preset
    if (!t || making) return
    let cards: any[]
    if (t.hsk) {
        making = true
        const btn = $("nc-create") as HTMLButtonElement | null
        if (btn) {
            btn.disabled = true
            btn.textContent = `Making “${t.title}”…`
        }
        try {
            cards = (await hskLevelWords(t.hsk)).map((e, i) => ({ ...cardFor(e), addedAt: Date.now() - i }))
        } catch (err) {
            console.warn("HSK example: the dictionary didn't answer", err)
            say("The dictionary couldn't be loaded, so the words can't be looked up. Try again in a moment.")
            cards = []
        } finally {
            making = false
        }
        if (preset !== t || !app.creating) return // left, or chose another, meanwhile
        if (!cards.length) return draw("panel")
    } else cards = wordsOf(t).map((c, i) => ({ ...c, id: crypto.randomUUID(), addedAt: Date.now() - i }))
    for (const card of cards) restoreOwn(app.memory, card) // what the word kept when it last left a collection
    if (!cards.length) return
    let name = t.title
    for (let i = 2; nameTaken(name) || Object.hasOwn(app.collections, name); i++) name = `${t.title} ${i}`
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
            // Changed in place, not redrawn: a new panel would play its
            // entrance again (the whole box flickered on every tick).
            b.setAttribute("aria-checked", String(!levelsOff.has(l)))
            const make = $("nc-create") as HTMLButtonElement | null
            if (make && preset) {
                const n = wordsOf(preset).length
                make.disabled = !n
                make.textContent = n ? `Create “${preset.title}” with ${words(n)}` : "Choose at least one level"
            }
            return
        }
        const act = b.dataset.nc
        if (act === "open") open(b.dataset.name || "")
        else if (act === "archived") {
            endNewCollection(false)
            ;(window as any).openArchivedCollectionOptions(b.dataset.name || "")
        } else if (act === "preset") {
            const t = EXAMPLES.find((x) => x.id === b.dataset.topic) ?? null
            preset = preset?.id === t?.id ? null : t
            levelsOff = new Set()
            draw()
            // in view, the tile and its panel (it may open below the fold)
            requestAnimationFrame(() => document.querySelector(".nc-preset")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }))
        } else if (act === "make") makeFromPreset()
    })
}
