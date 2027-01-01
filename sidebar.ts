// ── The sidebar (three panes) ───────────────────────────────────────────────
// On a wide screen (:root[data-panes], appearance.ts trackViewport) the app is
// three panes: this sidebar with the app's name, Study (the words due across
// every collection) and Custom Study (custom-study.ts), then every collection;
// the page (a collection's words, Home, Progress, Archive); and a word's card
// floating over the words (list-detail.ts). The sidebar replaces the way
// back and the bottom bar there: Progress, All my cards (Home), Archive and
// Settings live at its foot. Drawn from app state alone, like the bars, whenever they are.
import { app, readOnly } from "./state.ts"
import { esc } from "./ui.ts"
import { allCards, goalToday, oneCardPerWord, studyOutlook } from "./review.ts"
const allWords = () => oneCardPerWord(allCards()).length
import type { Collection } from "./storage.ts"

const icon = (paths: string) =>
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
const ICON_HOME = icon(`<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>`)
const ICON_LIST = icon(`<path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h5"/>`)
const ICON_PLUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`
const ICON_ARCHIVE = icon(`<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>`)
const ICON_GEAR = icon(
    `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>`,
)
const ICON_STUDY_S = icon(`<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2"/>`)
const ICON_SLIDERS = icon(`<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`)
const ICON_PROGRESS = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="var(--line-soft)"/><path d="M12 3a9 9 0 1 1 -5.29 16.28" stroke="var(--action)"/></svg>`

const item = (o: { label: string; icon: string; on: boolean; onclick: string; count?: string; title?: string; attrs?: string }) =>
    `<button type="button" class="side-item" aria-current="${o.on ? "page" : "false"}"${o.onclick ? ` onclick="${o.onclick}"` : ""}${o.attrs ? " " + o.attrs : ""}${o.title ? ` title="${esc(o.title)}"` : ""}>${o.icon}<span class="side-label">${esc(o.label)}</span><span class="side-count">${o.count ?? ""}</span></button>`

/** Collections newest first, as on Home (render.ts renderCollectionGrid). */
const ordered = (map: Record<string, Collection>) =>
    Object.keys(map).sort((a, b) => (map[b]!.createdAt || 0) - (map[a]!.createdAt || 0) || a.localeCompare(b))

let drawn = ""
/** What the sidebar's Study says of the day (its title, and the status a
 *  screen reader hears): the one source for both. */
export function studyStatus(toStudy: number, goal: ReturnType<typeof goalToday>): { state: "working" | "done" | "rest"; text: string } {
    if (goal.done) return { state: "done", text: toStudy ? `Today's goal reached · ${toStudy} more due` : "Today's goal reached" }
    if (goal.rest || !toStudy) return { state: "rest", text: "Nothing due today" }
    return { state: "working", text: `${goal.counted} of ${goal.target} cards today` }
}
/** Study (every collection), with the day's goal in it: the icon, "Study"
 *  and a bar under it that fills as the day's words are done, and a badge:
 *  the count to study while working toward the goal, a ✓ once it is
 *  reached, none (and a quieter fill) with nothing due. One line, the same
 *  height in every state (the badge's slot is kept); what the day is, in
 *  words, is its title and an sr-only description. */
function studyButton(toStudy: number, goal: ReturnType<typeof goalToday>): string {
    const share = goal.rest ? 1 : Math.min(1, goal.counted / Math.max(1, goal.target))
    const { state, text } = studyStatus(toStudy, goal)
    const badge = state === "working" ? String(toStudy) : state === "done" ? "✓" : ""
    return `<button type="button" class="side-study is-${state}" onclick="window.studyEverything()" title="${esc(text)}" aria-describedby="side-goal">
        ${ICON_STUDY_S}<span class="side-study-text"><span>Study</span><span class="side-study-bar" aria-hidden="true" style="--goal:${(share * 100).toFixed(1)}%"></span></span><span class="side-badge" aria-hidden="true">${badge}</span><span class="sr-only" id="side-goal">${esc(text)}</span>
    </button>`
}
export function renderSidebar() {
    const nav = document.getElementById("side-nav")
    if (!nav) return
    // Drawn only where it shows (three panes), so nothing in it can be reached otherwise.
    if (!document.documentElement.hasAttribute("data-panes")) {
        if (drawn) nav.innerHTML = drawn = ""
        return
    }
    // Settings open (a page beside the sidebar): it is the one marked
    const settings = document.documentElement.hasAttribute("data-settings-open")
    const v = settings ? "settings" : app.currentView
    const cols = ordered(app.collections)
    const toStudy = studyOutlook(allCards()).toStudy
    const goal = goalToday()
    // the logo and the Collections heading both go to the collections page
    const html = `<button type="button" class="side-brand" onclick="window.showStartView()" title="All collections"><span class="side-logo zh" lang="zh-Hans" aria-hidden="true">字</span><span class="side-name">Chinese Cards</span></button>
        <div class="side-scroll">
            ${studyButton(toStudy, goal)}
            <button type="button" class="side-custom" onclick="window.openCustomStudy()" aria-current="${v === "custom" ? "page" : "false"}">${ICON_SLIDERS}<span>Custom Study</span></button>
            <div class="side-head"><h2><button type="button" class="side-head-btn" onclick="window.showStartView()" aria-current="${v === "start" ? "page" : "false"}" title="All collections">Collections</button></h2><button type="button" class="side-add" onclick="window.newCollection()" aria-label="New collection" title="New collection">${ICON_PLUS}</button></div>
            ${cols.map((k) => item({ label: k, icon: ICON_LIST, on: v === "collection" && app.currentCollection === k, onclick: "", attrs: `data-side-open="${esc(k)}"`, count: String(app.collections[k]!.cards.length) })).join("")}
        </div>
        <div class="side-foot">
            ${item({ label: "Progress", icon: ICON_PROGRESS, on: v === "progress", onclick: "window.showProgressView()" })}
            ${item({ label: "All my cards", icon: ICON_HOME, on: v === "allcards", onclick: "window.showAllCards()", count: String(allWords()) })}
            ${item({ label: "Archive", icon: ICON_ARCHIVE, on: v === "archive" || readOnly(), onclick: "window.showArchiveView()" })}
            ${item({ label: "Settings", icon: ICON_GEAR, on: settings, onclick: "window.toggleSettingsModal()" })}
        </div>`
    if (html !== drawn) {
        drawn = html
        nav.innerHTML = html
        nav.querySelector(".side-scroll")?.addEventListener("scroll", placeArrow, { passive: true })
    }
    placeArrow()
}
/** The arrow from the open collection into its words, at the item's middle
 *  (hidden when the item is scrolled out of the sidebar's view). */
function placeArrow() {
    const nav = document.getElementById("side-nav")
    const on = nav?.querySelector<HTMLElement>(".side-scroll .side-item[aria-current='page'][data-side-open]")
    const box = nav?.querySelector<HTMLElement>(".side-scroll")
    if (!nav || !on || !box) return nav?.classList.remove("has-arrow")
    const n = nav.getBoundingClientRect(), r = on.getBoundingClientRect(), b = box.getBoundingClientRect()
    const mid = r.top + r.height / 2
    nav.classList.toggle("has-arrow", mid > b.top + 8 && mid < b.bottom - 8)
    nav.style.setProperty("--arrow-y", `${mid - n.top}px`)
}
if (typeof window !== "undefined") window.addEventListener("resize", () => requestAnimationFrame(placeArrow))

// Leaving the Settings page by the sidebar leaves Settings first, as ✕ does
// (appearance.ts leaveSettings: asked first if there are changes not saved,
// the click then carried on once it has closed); Settings' own item toggles
// it as before.
if (typeof document !== "undefined")
    document.addEventListener(
        "click",
        (e) => {
            if (!document.documentElement.hasAttribute("data-settings-open")) return
            const b = (e.target as HTMLElement).closest<HTMLElement>("#side-nav button")
            if (!b || b.getAttribute("onclick") === "window.toggleSettingsModal()" || b.classList.contains("side-add")) return
            const leave = (window as any).leaveSettings as (then?: () => void) => void
            if (!(window as any).settingsChanged?.()) return leave()
            e.preventDefault()
            e.stopImmediatePropagation()
            leave(() => b.click())
        },
        true,
    )
// A collection in the sidebar: opened, unless it is the one open.
if (typeof document !== "undefined")
    document.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("#side-nav [data-side-open]")
        const name = b?.dataset.sideOpen
        if (!name) return
        if (app.currentView === "collection" && app.currentCollection === name) return renderSidebar()
        ;(window as any).openCollection(name)
    })

if (typeof window !== "undefined") (window as any).renderSidebar = renderSidebar
