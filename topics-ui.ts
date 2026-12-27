// ── Starting a collection from a topic ─────────────────────────────────────
// New collection offers the topics (topics.ts, made by scripts/make-topics.ts
// from the built-in dictionary): scenes such as "At a café". Typing the
// name brings the matching topics first. Picking one shows its words by
// HSK level: a chip per level, with its count, switches those words on or
// off, and each word can be left out on its own. Create makes the
// collection with the words chosen.
import { readable } from "./pinyin.ts"
import { TOPICS, type Topic, type TopicCard } from "./topics.ts"
import { esc } from "./ui.ts"
import { cardMainMeanings } from "./meanings.ts"
import { officialHsk } from "./hsk.ts"

let topic: Topic | null = null
let levelsOff = new Set<number>() // HSK levels switched off
let left = new Set<string>() // words left out one by one (simp|pinyin)
let autoName = "" // the name filled in from the topic, replaced if the topic changes
const key = (c: TopicCard) => `${c.simp}|${c.pinyin}`
const level = (c: TopicCard) => officialHsk(c.simp) ?? 7 // the official lists (hsk.ts); off them, after HSK 6
const levelName = (l: number) => (l >= 7 ? "Beyond HSK" : `HSK ${l}`)
const nameInput = () => document.getElementById("col-name-input") as HTMLInputElement | null

/** The words chosen, as new cards (the way search adds them). */
export function chosenTopicCards(): any[] {
    if (!topic) return []
    return topic.cards
        .filter((c) => !levelsOff.has(level(c)) && !left.has(key(c)))
        .map((c, i) => ({ ...c, id: crypto.randomUUID(), addedAt: Date.now() - i }))
}
export const topicChosen = () => !!topic

// Topics whose title or keywords match words of the name, best first.
function matches(name: string): Set<string> {
    const words = name.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length > 2)
    const out = new Set<string>()
    if (!words.length) return out
    for (const t of TOPICS) {
        const hay = [t.title.toLowerCase(), ...t.keywords]
        if (words.some((w) => hay.some((h) => h.includes(w) || (w.length > 3 && w.includes(h))))) out.add(t.id)
    }
    return out
}

function gridHtml(): string {
    const hit = matches(nameInput()?.value ?? "")
    const ordered = [...TOPICS].sort((a, b) => Number(hit.has(b.id)) - Number(hit.has(a.id)))
    return `<p class="tp-intro">Or start from a topic: words used together in one situation.</p>
        <div class="tp-grid">${ordered
            .map(
                (t) => `<button type="button" class="tp-topic${hit.has(t.id) ? " is-suggested" : ""}" data-topic="${t.id}">
                    <span class="tp-title">${esc(t.title)}</span>
                    <span class="tp-scene">${esc(t.scene)}</span>
                    <span class="tp-count">${t.cards.length} words${hit.has(t.id) ? " · suggested" : ""}</span>
                </button>`,
            )
            .join("")}</div>`
}

function detailHtml(t: Topic): string {
    const levels = [...new Set(t.cards.map(level))].sort((a, b) => a - b)
    const chips = levels
        .map((l) => {
            const n = t.cards.filter((c) => level(c) === l).length
            return `<button type="button" class="tp-chip" data-level="${l}" aria-pressed="${!levelsOff.has(l)}">${levelName(l)} <span class="tp-chip-n">${n}</span></button>`
        })
        .join("")
    const rows = t.cards
        .map((c) => {
            const on = !levelsOff.has(level(c)) && !left.has(key(c))
            // The main meanings, as the card will show them (meanings.ts).
            const meaning = cardMainMeanings(c).slice(0, 2).join("; ")
            return `<label class="tp-word${levelsOff.has(level(c)) ? " is-level-off" : ""}">
                <input type="checkbox" data-word="${esc(key(c))}" ${on ? "checked" : ""} ${levelsOff.has(level(c)) ? "disabled" : ""}>
                <span lang="zh-Hans" class="tp-hanzi">${esc(c.simp)}</span>
                <span class="tp-pinyin">${esc(readable(c.pinyin))}</span>
                <span class="tp-meaning">${esc(meaning)}</span>
                <span class="hsk-tag">${level(c) >= 7 ? "–" : level(c)}</span>
            </label>`
        })
        .join("")
    return `<div class="tp-head"><button type="button" class="btn btn-secondary tp-back" data-topic-back>← Topics</button><div><div class="tp-title">${esc(t.title)}</div><div class="tp-scene">${esc(t.scene)}</div></div></div>
        <div class="tp-chips" role="group" aria-label="HSK levels">${chips}</div>
        <div class="tp-words">${rows}</div>`
}

// Create says how many words it will add.
function updateSave() {
    const save = document.getElementById("btn-save-collection")
    if (!save) return
    const n = chosenTopicCards().length
    save.textContent = topic ? (n ? `Create with ${n} ${n === 1 ? "word" : "words"}` : "Create empty") : "Create"
}

export function renderTopics() {
    const box = document.getElementById("col-topics")
    if (!box) return
    box.innerHTML = topic ? detailHtml(topic) : gridHtml()
    updateSave()
}

/** New collection: no topic yet. Rename: no topics at all. */
export function resetTopics(show: boolean) {
    topic = null
    levelsOff = new Set()
    left = new Set()
    autoName = ""
    const box = document.getElementById("col-topics")
    if (box) box.hidden = !show
    if (show) renderTopics()
}

function choose(id: string) {
    const t = TOPICS.find((x) => x.id === id)
    if (!t) return
    topic = t
    levelsOff = new Set()
    left = new Set()
    // The topic names the collection, unless a name of your own is there.
    const input = nameInput()
    if (input && (!input.value.trim() || input.value === autoName)) {
        input.value = t.title
        autoName = t.title
    }
    renderTopics()
}

export function setupTopics() {
    const box = document.getElementById("col-topics")
    box?.addEventListener("click", (e) => {
        const el = e.target as HTMLElement
        const pick = el.closest<HTMLElement>("[data-topic]")
        if (pick) return choose(pick.dataset.topic!)
        if (el.closest("[data-topic-back]")) {
            const input = nameInput()
            if (input && input.value === autoName) input.value = ""
            topic = null
            autoName = ""
            return renderTopics()
        }
        const chip = el.closest<HTMLElement>("[data-level]")
        if (chip) {
            const l = Number(chip.dataset.level)
            if (levelsOff.has(l)) levelsOff.delete(l)
            else levelsOff.add(l)
            return renderTopics()
        }
    })
    box?.addEventListener("change", (e) => {
        const cb = e.target as HTMLInputElement
        if (!cb.dataset.word) return
        if (cb.checked) left.delete(cb.dataset.word)
        else left.add(cb.dataset.word)
        updateSave()
    })
    // Typing a name brings the matching topics first.
    nameInput()?.addEventListener("input", () => {
        if (!box?.hidden && !topic) renderTopics()
    })
}
