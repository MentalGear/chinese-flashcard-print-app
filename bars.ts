// ── The two bars ────────────────────────────────────────────────────────────
// One bar holds the screen's main actions (Study, Add, or Cancel and Save
// while editing), the other the secondary ones (Settings, Print, the view
// switches). Desktop: the main bar is on top and the secondary one at the
// bottom. Phones swap them, so the main actions are under the thumb (CSS,
// :root[data-vp="narrow"], index.html BARS). Both are drawn here from app
// state alone: every screen gets the same bars, and no part of a bar can be
// left showing what the previous screen needed.
import { tileProgressOn } from "./progress.ts"
import { app, getMyCards, readOnly } from "./state.ts"
import { ICON_STUDY, quizAllBadge, studyBadge } from "./study.ts"
import { VIEW_SCALE, pageHead, viewScale, viewSwitchHtml } from "./render.ts"
import { ICON_ARROW_LEFT, checkButton } from "./ui.ts"
import { addedCount, barSearch } from "./search-page.ts"
import { updatePrintSelectionButton } from "./print.ts"
import { isPendingDelete } from "./pending-delete.ts"
import { allCards, dueForecast, isStruggling, nextDue, nextDueAfter, studyOutlook, studyPool } from "./review.ts"
import { whenText } from "./study.ts"
import { renderSidebar } from "./sidebar.ts"

const svg = (paths: string, size = 18) =>
    `<svg class="bar-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
const ICON_PLUS = svg(`<path d="M12 5v14M5 12h14"/>`)
const ICON_MORE = `<svg class="bar-icon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>`
const ICON_GEAR = svg(
    `<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>`,
)
const ICON_PRINT = svg(`<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>`)
const ICON_ARCHIVE = svg(`<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>`)
const ICON_STRUGGLE = svg(`<path d="M3 7l6 6 4-4 8 8"/><path d="M21 11v6h-6"/>`) // a line going down
const ICON_CHART = svg(`<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`)
// A tile with its strength bar under it (progress on each collection).
const ICON_COPY = svg(`<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>`)

interface Btn {
    label: string
    icon?: string
    onclick?: string
    attrs?: string
    id?: string
    primary?: boolean
    /** study: gold, the main action (Study). create: light teal, the
     *  second one (Add, New collection). */
    kind?: "study" | "create"
    extra?: string
    title?: string
    cls?: string
}
// A bar button: icon and label. Where a bar shows icons only (the secondary
// bar on phones), the label stays for screen readers.
const button = (b: Btn) =>
    `<button type="button" class="btn ${b.kind === "study" ? "btn-study" : b.kind === "create" ? "btn-create" : b.primary ? "btn-primary" : "btn-secondary"} bar-btn${b.cls ? " " + b.cls : ""}" ${b.id ? `id="${b.id}"` : ""} ${b.onclick ? `onclick="${b.onclick}"` : ""} ${b.attrs ?? ""} title="${b.title ?? b.label}">${b.icon ?? ""}<span class="bar-label">${b.label}</span>${b.extra ?? ""}</button>`

/** What Study will bring now (the badge's count, studyOutlook), then what
 *  comes due by tomorrow and this week (its tooltip). */
function studyTitle(cards: any[], what: string): string {
    const { toStudy } = studyOutlook(cards)
    const f = dueForecast(cards)
    if (!toStudy && !f.week) {
        const next = nextDue(cards)
        return next ? `${what}. Nothing to study; next review ${whenText(next)}.` : what
    }
    return `${what}. To study now: ${toStudy}. Due by tomorrow: ${f.tomorrow}. This week: ${f.week}.`
}

/** The 字 switch, drawn in the current hanzi style so it shows it. */
function hanziToggleHtml(): string {
    const book = document.documentElement.style.getPropertyValue("--font-chinese").includes("book")
    const label = book ? "Hanzi style: Book. Switch to Clean" : "Hanzi style: Clean. Switch to Book"
    // a switch like the others (index.html, BAR TOGGLES): on = the Book style
    return `<button type="button" class="btn btn-secondary bar-btn bar-icon-btn" id="btn-font-toggle" onclick="window.cycleChineseFont()" aria-pressed="${book}" title="${label}" aria-label="${label}" data-menu-label="Hanzi style: ${book ? "Book" : "Clean"}"><span class="bar-hanzi" aria-hidden="true">字</span></button>`
}

const settingsButton = () => button({ id: "btn-settings", label: "Settings", icon: ICON_GEAR, onclick: "window.toggleSettingsModal()", attrs: 'aria-haspopup="dialog"' })

// While adding: Cancel and Done, as in edit mode (the search itself is in
// the page, above the first row: search-page.ts).
function searchBarHtml(): string {
    const n = addedCount()
    return `<button type="button" class="btn btn-secondary bar-btn" id="search-page-cancel" onclick="window.cancelSearch()" title="Undo what was added and removed">Cancel</button>
        <button type="button" class="btn btn-primary bar-btn" id="search-page-done" onclick="window.endSearch()" aria-label="${doneName(n)}" title="${doneName(n)}">${doneLabel(n)}</button>`
}
// Done, with what was added as a badge on its corner: the button keeps its
// width, so the count never takes room from the search field.
const doneLabel = (n: number) => `Done${n ? `<span class="study-badge search-added" aria-hidden="true">+${n}</span>` : ""}`
const doneName = (n: number) => (n ? `Done, ${n} added` : "Done")

// Both sets of a collection's actions in one cell, the other one hidden: the
// cell is as wide as the wider, so Edit, before them, stays where it is when
// it becomes Done and Study and Add become Duplicate and Archive.
const actionFaces = (shown: "use" | "edit", use: string, edit: string) =>
    `<span class="act-swap"><span class="act-face"${shown === "use" ? "" : " inert"}>${use}</span><span class="act-face"${shown === "edit" ? "" : " inert"}>${edit}</span></span>`
const isPanes = () => document.documentElement.hasAttribute("data-panes")
const ICON_SLIDERS = svg(`<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`)
const ICON_DOWNLOAD = svg(`<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>`)
const ICON_TRASH = svg(`<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>`)
/** The collection's ⋯ (three panes): what acts on the whole collection. */
const collMenuButton = () =>
    `<button type="button" class="btn btn-secondary bar-btn bar-icon-btn" id="btn-coll-menu" popovertarget="coll-menu" title="More for this collection" aria-label="More for ${(app.currentCollection ?? "").replace(/"/g, "&quot;")}">${ICON_MORE}</button>`
const menuItem = (label: string, icon: string, act: string, cls = "") =>
    `<button type="button" class="btn btn-secondary bar-btn${cls}" role="menuitem" data-coll-menu="${act}">${icon}<span class="bar-label">${label}</span></button>`
function collMenuHtml(): string {
    // an archived collection, read: nothing to change in it, only to keep or drop
    if (readOnly())
        return (
            menuItem("Print or save as PDF", ICON_PRINT, "print") +
            menuItem("Export collection", ICON_DOWNLOAD, "export") +
            `<span class="menu-sep" role="separator"></span>` +
            menuItem("Restore collection", ICON_ARCHIVE, "restore") +
            menuItem("Delete collection", ICON_TRASH, "delete", " menu-danger")
        )
    return (
        menuItem("Print or save as PDF", ICON_PRINT, "print") +
        menuItem("Export collection", ICON_DOWNLOAD, "export") +
        menuItem("Duplicate collection", ICON_COPY, "duplicate") +
        `<span class="menu-sep" role="separator"></span>` +
        menuItem("Archive collection", ICON_ARCHIVE, "archive") +
        menuItem("Delete collection", ICON_TRASH, "delete", " menu-danger")
    )
}
/** How the words are shown (three panes): Cards or List, only the words you
 *  struggle with, the hanzi style. In the list's header (render.ts), or in
 *  the bar in Cards view, which has no header. */
export const viewButton = (inHeader = false) =>
    // in the bar, Cards or List: the floating card would cover it at the list header's end
    !isPanes() || inHeader
        ? ""
        : `<button type="button" class="btn btn-secondary bar-btn bar-icon-btn view-btn" id="${inHeader ? "btn-view-head" : "btn-view"}" popovertarget="view-menu" title="View: cards or list, struggling words, hanzi style" aria-label="View options">${ICON_SLIDERS}</button>`

/** `edit`: Edit / Done, when this bar is the top one (a computer); `back`:
 *  the way back, when it is the bottom one (a phone: under the thumb). */
function mainActions(edit = "", back = ""): string {
    const v = app.currentView
    if (v === "collection" && app.searching && !barSearch()) return searchBarHtml()
    if (v === "collection" && app.printSelectionMode)
        return (
            button({ label: "Cancel", onclick: "window.cancelPrintSelection()" }) +
            button({ id: "btn-confirm-pdf", label: "Save PDF", onclick: "window.confirmPrintSelection('pdf')", attrs: "disabled" }) +
            button({ id: "btn-confirm-print", label: "Choose cards to print", primary: true, onclick: "window.confirmPrintSelection('print')", attrs: "disabled", cls: "print-only-item" })
        )
    // Editing the collection: Cancel is in the way back's place, Done in Edit's
    // (the bar's end; on a phone, in the top bar); the rest of the bar holds
    // what can be done to the collection.
    // An archived collection, read (state.ts readOnly): Study, and nothing
    // that edits it (no Edit, no Add, no search); Restore is on its banner.
    if (v === "collection" && readOnly()) {
        const study = button({ id: "btn-study", label: "Study", icon: ICON_STUDY, kind: "study", onclick: "window.studyCollection()", title: studyTitle(getMyCards(), "Study these cards"), extra: studyBadge() })
        return isPanes() ? viewButton() + collMenuButton() + study : back + study
    }
    if (v === "collection") {
        const studyBtn = button({ id: "btn-study", label: "Study", icon: ICON_STUDY, kind: "study", onclick: "window.studyCollection()", title: studyTitle(getMyCards(), "Study these cards"), extra: studyBadge() })
        const addBtn = button({ id: "btn-add-cards", label: "Add", icon: ICON_PLUS, kind: "create", onclick: "window.openAddModal()", title: "Add cards" })
        // wider than a phone, adding is the search in the bar
        const use = barSearch() ? studyBtn : studyBtn + addBtn
        const tools =
            button({ label: "Duplicate", icon: ICON_COPY, attrs: 'data-col-action="duplicate"', title: "Duplicate this collection" }) +
            button({ label: "Archive", icon: ICON_ARCHIVE, attrs: 'data-col-action="archive"', title: "Archive this collection" })
        // Three panes: Edit list, the collection's ⋯ menu, Add, Study.
        // (editing: Done alone; the collection's actions are in ⋯ again after)
        if (isPanes() && edit) return app.editingCollection ? edit : viewButton() + edit + collMenuButton() + studyBtn
        // (no divider: Edit is a secondary action before the primary ones, in the same trailing group)
        if (edit) return edit + actionFaces(app.editingCollection ? "edit" : "use", use, tools)
        return back + (app.editingCollection ? tools : use)
    }
    if (v === "start" || v === "progress") {
        const any = Object.values(app.collections).some((c: any) => c.cards.length)
        const study = button({ id: "btn-quiz-all", label: "Study", icon: ICON_STUDY, kind: "study", onclick: "window.quizAll()", title: studyTitle(studyPool("all"), "Study the words of every collection"), extra: quizAllBadge(), attrs: any ? "" : "disabled" })
        if (v === "progress") return back + study
        // New collection open (new-collection.ts): Cancel leaves it
        // New collection: Cancel, and the main action, Add New (an empty one by the typed name)
        if (app.creating) return `<button type="button" class="btn btn-secondary bar-btn" id="btn-new-cancel" onclick="window.endNewCollection()">Cancel</button>`
            + button({ id: "btn-save-collection", label: "Add New", icon: ICON_PLUS, kind: "create", onclick: "window.createNewCollection()" })
        return study + button({ id: "btn-new-collection", label: "New collection", icon: ICON_PLUS, kind: "create", onclick: "window.newCollection()" })
    }
    return back
}

function secondaryActions(): { start: string; end: string } {
    const v = app.currentView
    const start = settingsButton()
    if (v === "collection" && (app.printSelectionMode || app.searching)) return { start, end: viewSwitchHtml() }
    if (v === "collection") {
        // Words you struggle with: a switch to show only them, with their count.
        const struggling = getMyCards().filter((c: any) => !isPendingDelete(c.id) && isStruggling(c)).length
        const struggle =
            struggling || app.showStruggling
                ? button({
                      id: "btn-struggling",
                      label: app.showStruggling ? "All cards" : "Struggling",
                      icon: ICON_STRUGGLE,
                      onclick: "window.toggleShowStruggling()",
                      attrs: `aria-pressed="${app.showStruggling}"`,
                      cls: app.showStruggling ? "toggle-active" : "",
                      title: app.showStruggling ? "Back to all cards" : `Show the ${struggling} ${struggling === 1 ? "word" : "words"} you struggle with`,
                      extra: app.showStruggling ? "" : `<span class="study-badge struggle-badge">${struggling}</span>`,
                  })
                : ""
        // an archived collection, read: Delete beside Print (three panes: in its ⋯)
        const del = readOnly() ? button({ id: "btn-delete-archived-open", label: "Delete", icon: ICON_TRASH, onclick: "window.deleteOpenCollection()" }) : ""
        return {
            start: start + button({ id: "btn-print-main", label: "Print", icon: ICON_PRINT, onclick: "window.openPrintDialog()", attrs: 'aria-haspopup="dialog"' }) + del,
            end: struggle + viewSwitchHtml() + hanziToggleHtml(),
        }
    }
    // The way back is in the top bar's left, as on every page (pageHead).
    if (v === "archive") return { start, end: viewSwitchHtml() }
    if (v === "progress") return { start, end: "" }
    return {
        start: start + button({ id: "btn-progress", label: "Progress", icon: ICON_CHART, onclick: "window.showProgressView()" }),
        end:
            button({ id: "btn-topbar-nav", label: "Archive", icon: ICON_ARCHIVE, onclick: "window.showArchiveView()" }) +
            // Progress on each collection: its due count and strength bar (progress.ts).
            checkButton({ id: "btn-tile-progress", label: "Progress on each collection", on: tileProgressOn(), onclick: "window.toggleTileProgress()" }) +
            viewSwitchHtml(),
    }
}

/** Draws both bars for the current screen and state. */
/** Puts new contents in a bar's group. When its buttons change (not just a
 *  count or a label), the old ones fade out where they were, over the new
 *  ones, so a bar never snaps from one set of actions to another. */
const BAR_SWAP_MS = 180
const buttonsKey = (el: Element) => [...el.querySelectorAll("button, select, input")].map((b) => b.id || b.getAttribute("data-col-action") || b.getAttribute("onclick") || b.className).join("|")
// HTML as the browser writes it back (a self-closed <path/> comes back as
// <path></path>), so unchanged contents compare equal and are left alone:
// compared as written, every redraw replaced every button, even one being
// clicked (a ⋯ replaced mid-click never opened its menu).
let tpl: HTMLTemplateElement | undefined
const normal = (html: string) => {
    tpl ??= document.createElement("template")
    tpl.innerHTML = html
    return tpl.innerHTML
}
function swapContent(group: HTMLElement, raw: string) {
    const html = normal(raw)
    if (group.innerHTML === html) return
    const before = buttonsKey(group)
    const old = group.cloneNode(true) as HTMLElement
    const r = group.getBoundingClientRect() // where the old buttons are, before they go
    group.innerHTML = html
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches || !group.isConnected || !group.offsetParent
    if (quiet || buttonsKey(group) === before || !before) return
    // the old buttons, drawn over the new ones where they were, fading out
    const host = group.offsetParent as HTMLElement, hr = host.getBoundingClientRect()
    for (const el of [old, ...old.querySelectorAll("[id]")]) el.removeAttribute("id")
    // Seen, never touched: clicks go through it to the new buttons (not
    // inert: an inert element still takes the click, for its ancestor).
    old.setAttribute("aria-hidden", "true")
    old.classList.add("bar-fading")
    for (const b of old.querySelectorAll("button, input, select, a")) b.setAttribute("tabindex", "-1")
    Object.assign(old.style, { position: "absolute", left: `${r.left - hr.left}px`, top: `${r.top - hr.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", pointerEvents: "none" })
    // inside the bar, so it paints above the bar's own background (the bar is
    // a layer of its own); positioned against the same frame as measured
    ;(group.closest(".bar") ?? host).appendChild(old)
    // Gone when it has faded, and in any case soon after (an animation that
    // never finishes must not leave it there).
    const gone = () => old.remove()
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: BAR_SWAP_MS, easing: "ease-in" }).finished.then(gone, gone)
    setTimeout(gone, BAR_SWAP_MS + 120)
    // The new buttons are never animated themselves: Chrome's hit-testing of
    // a group under an opacity animation went stale when the group was
    // redrawn mid-fade, and its buttons stopped taking clicks for good. The
    // old ones, on the bar's own background, fade off over them instead.
}

const isNarrow = () => document.documentElement.dataset.vp === "narrow"
// A head slot: the collection's name being edited is never redrawn (what was
// typed would be lost), only its count.
function setHead(slot: HTMLElement, html: string) {
    if (slot.querySelector("#collection-title-input") && html.includes('id="collection-title-input"')) {
        const n = slot.querySelector("#card-count"), fresh = /id="card-count">([^<]*)</.exec(html)?.[1]
        if (n && fresh !== undefined && n.textContent !== fresh) n.textContent = fresh
        return
    }
    if (slot.innerHTML !== normal(html)) slot.innerHTML = html
}

export function renderBars() {
    const main = document.getElementById("bar-main-actions")
    const start = document.getElementById("bar-secondary-start")
    const end = document.getElementById("bar-secondary-end")
    const barMain = document.getElementById("bar-main"), barSec = document.getElementById("bar-secondary")
    const menu = document.getElementById("bar-more-menu")
    const slots = ["bar-main-nav", "bar-main-head", "bar-secondary-nav", "bar-secondary-head"].map((id) => document.getElementById(id))
    if (!main || !start || !end || !barMain || !barSec || !menu || slots.some((s) => !s)) return
    const [navM, headM, navS, headS] = slots as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
    const searching = app.currentView === "collection" && app.searching
    // One top bar: the page's way back, its title and its actions. On top
    // is the main bar, on a phone the secondary one (data-vp="narrow"), whose
    // own buttons then go in its ⋯ menu.
    const narrow = isNarrow()
    const panes = isPanes()
    // an archived collection is open, read only: the bar's search and every
    // editing control are gone (index.html :root[data-readonly])
    document.documentElement.toggleAttribute("data-readonly", readOnly())
    renderSidebar()
    const head = pageHead()
    // While searching, the title and its count stay (the count is how added
    // words show); the way back goes (Done ends the search).
    const mainHead = !narrow
    // The way back, in the leading slot: in the three panes only while the
    // sidebar is hidden (index.html, #bar-main-nav: the same state as the
    // sidebar's), so it is always drawn and CSS shows it with the sidebar gone
    swapContent(navM, mainHead && !searching ? head.nav : "")
    setHead(headM, mainHead ? head.head : "")
    // On a phone the way back is in the bottom bar, with the main actions,
    // under the thumb; the top keeps the title (and the app's name at home).
    const isBack = head.nav.includes("ch-back")
    swapContent(navS, narrow && !isBack ? head.nav : "")
    setHead(headS, narrow ? head.head : "")
    barMain.classList.toggle("has-head", mainHead)
    barSec.classList.toggle("has-head", narrow)
    // Searching with the field already there: only Done's count changes, so
    // the field keeps its text, caret and keyboard.
    const done = document.getElementById("search-page-done")
    if (searching && done) {
        done.innerHTML = doneLabel(addedCount())
        done.setAttribute("aria-label", doneName(addedCount()))
        done.title = doneName(addedCount())
    }
    else swapContent(main, mainActions(narrow ? "" : head.edit, narrow && isBack ? head.nav : ""))
    const sec = secondaryActions()
    if (narrow) {
        swapContent(start, "")
        swapContent(end, head.edit + `<button type="button" class="btn btn-secondary bar-btn bar-icon-btn" id="btn-more" popovertarget="bar-more-menu" title="More" aria-label="More: settings, print and view">${ICON_MORE}</button>`)
        const items = normal(sec.start + sec.end)
        if (menu.innerHTML !== items) menu.innerHTML = items
    } else {
        swapContent(start, panes ? "" : sec.start)
        swapContent(end, panes ? "" : sec.end)
        if (menu.innerHTML) { menu.innerHTML = ""; (menu as any).hidePopover?.() }
    }
    // Three panes: the collection's ⋯ menu, and the view options (what the
    // bottom bar held besides Settings and Print, which the sidebar and ⋯ hold).
    const collMenu = document.getElementById("coll-menu"), viewMenu = document.getElementById("view-menu")
    if (collMenu) {
        const html = normal(panes && app.currentView === "collection" ? collMenuHtml() : "")
        if (collMenu.innerHTML !== html) collMenu.innerHTML = html
    }
    if (viewMenu) {
        // and the characters' size on screen (Settings → Text size → Hanzi),
        // applied as it slides; its value is set after drawing, so the
        // markup stays the same while it moves and is never redrawn under it
        // (the hanzi style as a two-way switch here, and the list's row size)
        const html = normal(panes && app.currentView === "collection" ? sec.end.replace(hanziToggleHtml(), hanziSegHtml()) + sizeSlider() : "")
        if (viewMenu.innerHTML !== html) viewMenu.innerHTML = html
        const r = viewMenu.querySelector<HTMLInputElement>("#vm-rows")
        if (r && document.activeElement !== r) r.value = String(viewScale(app.collectionListView ? "list" : "card"))
    }
    if (app.printSelectionMode) updatePrintSelectionButton()
    refreshOutlookWhenDue()
}

/** One slider for the size of the view shown: rows in List, cards in Cards
 *  (each remembered apart, render.ts viewScale). */
const sizeSlider = () =>
    `<label class="vm-size" for="vm-rows"><span>${app.collectionListView ? "Row size" : "Card size"}</span><input type="range" id="vm-rows" min="${VIEW_SCALE.min}" max="${VIEW_SCALE.max}" step="${VIEW_SCALE.step}" oninput="window.setViewScale(this.value)"></label>`
/** The hanzi style as a two-way switch (the View menu): Clean | Book. */
function hanziSegHtml(): string {
    const book = document.documentElement.style.getPropertyValue("--font-chinese").includes("book")
    return `<div class="vm-row"><span class="vm-lab">Hanzi</span><div class="seg-control vm-seg" role="group" aria-label="Hanzi style">
        <button type="button" aria-pressed="${!book}" onclick="window.setHanziStyle('clean')"><span class="zh" lang="zh-Hans" style="font-family:var(--hanzi-clean)">字</span> Clean</button>
        <button type="button" aria-pressed="${book}" onclick="window.setHanziStyle('book')"><span class="zh" lang="zh-Hans" style="font-family:var(--hanzi-book)">字</span> Book</button>
    </div></div>`
}
// The ⋯ menu (phones): opens under its button, and closes once something in
// it is chosen.
if (typeof document !== "undefined") {
    // Every menu opens under the button that opened it, right edges lined up,
    // and closes once something in it is chosen.
    for (const menu of document.querySelectorAll<HTMLElement>(".more-menu")) {
        menu.addEventListener("beforetoggle", (e: any) => {
            if (e.newState !== "open") return
            const by = [...document.querySelectorAll<HTMLElement>(`[popovertarget="${menu.id}"]`)].find((b) => b.offsetParent)
            const r = by?.getBoundingClientRect()
            if (r) Object.assign(menu.style, { top: `${r.bottom + 6}px`, right: `${Math.max(8, innerWidth - r.right)}px` })
            by?.setAttribute("aria-expanded", "true")
        })
        menu.addEventListener("toggle", (e: any) => {
            // no room below its button (the selection bar at the page's foot): above it
            if (e.newState === "open") {
                const by = [...document.querySelectorAll<HTMLElement>(`[popovertarget="${menu.id}"]`)].find((b) => b.offsetParent)
                const r = by?.getBoundingClientRect(), h = menu.getBoundingClientRect().height
                if (r && r.bottom + 6 + h > innerHeight - 8) menu.style.top = `${Math.max(8, r.top - 6 - h)}px`
            }
            if (e.newState === "closed") document.querySelectorAll(`[popovertarget="${menu.id}"]`).forEach((b) => b.setAttribute("aria-expanded", "false"))
        })
        menu.addEventListener("click", (e) => {
            // a switch in the view menu stays open; anything else closes it
            const b = (e.target as HTMLElement).closest("button")
            if (b && !(menu.id === "view-menu" && b.closest(".view-switch, [aria-pressed]"))) setTimeout(() => (menu as any).hidePopover?.(), 0)
        })
    }
    // A menu's button closes its open menu (with its fade), not closes and
    // opens it again: the press closes it as a click outside would, so the
    // click that follows must not open it anew.
    let closedBy: Element | null = null
    document.addEventListener("pointerdown", (e) => {
        const b = (e.target as HTMLElement).closest("[popovertarget]")
        const m = b && document.getElementById(b.getAttribute("popovertarget")!)
        closedBy = m?.matches(":popover-open") ? b : null
    }, true)
    document.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest("[popovertarget]")
        if (b && b === closedBy) {
            e.preventDefault()
            document.getElementById(b.getAttribute("popovertarget")!)?.hidePopover?.()
        }
        closedBy = null
    }, true)
    // The collection's ⋯ menu (three panes)
    document.addEventListener("click", (e) => {
        const act = (e.target as HTMLElement).closest<HTMLElement>("#coll-menu [data-coll-menu]")?.dataset.collMenu
        const name = app.currentCollection
        if (!act || !name) return
        const w = window as any
        if (act === "print") w.openPrintDialog()
        else if (act === "export") w.exportCollection(name)
        else if (act === "duplicate") w.duplicateCollection(name)
        else if (act === "archive") w.archiveCollection(name)
        else if (act === "restore") w.restoreCollection(name)
        else if (act === "delete") (readOnly() ? w.deleteArchivedCollection : w.deleteCollection)(name)
    })
    // The layout changed between phone and wider: the top bar is the other one.
    new MutationObserver(() => renderBars()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-vp", "data-panes"] })
}
;(window as any).renderBars = renderBars

// One clock for what there is to study. A word answered a minute ago comes
// due again minutes later (FSRS's learning steps), so a count taken when one
// screen was drawn and another taken later disagreed (Progress said 15, the
// badge 18). When the next studied word comes due, every count on screen is
// redrawn together: the badge, the home strip and tiles, Progress.
let outlookTimer: ReturnType<typeof setTimeout> | undefined
function refreshOutlookWhenDue() {
    clearTimeout(outlookTimer)
    const next = nextDueAfter(allCards())
    if (!next) return
    // setTimeout's limit is about 24 days; an hour at most, then look again.
    const wait = Math.min(next.getTime() - Date.now() + 250, 36e5)
    outlookTimer = setTimeout(() => {
        if (app.currentView === "start") (window as any).renderCollections?.()
        else if (app.currentView === "progress") (window as any).renderProgress?.()
        renderBars()
    }, Math.max(250, wait))
}
