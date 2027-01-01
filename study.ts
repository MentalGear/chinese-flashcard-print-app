// Study mode: a deck of the collection's cards, one at a time.
//
//   tap or Space          show the pinyin, tap again for the meaning
//   swipe up or ↑         knew it
//   swipe down or ↓       again       (the card comes back later this session)
//   the two buttons below do the same; S says it; Escape or ✕ leaves.
//
// "Knew it" is graded from how the card was answered (review.ts gradeKnown):
// quick and without revealing anything is easy, a long think before the
// first tap is hard, anything else is good.
//
// The card follows the finger, tilts and shows a stamp for the answer it is
// heading to; let go past the line (or with a quick flick) and it flies off,
// otherwise it springs back. The cards below move up as the stack advances.
// Answers are saved as they are given (review.ts schedules each card).
import { cardRowsHtml } from "./card-rows.ts"
import { pinyinStyle, readable, syllables as pinyinSyllables } from "./pinyin.ts"
import { canSay, sayWord } from "./audio.ts"
import { scopeAttrs } from "./say-target.ts"
import { ICON_STUDY } from "./ui.ts"
import { whenText } from "./review.ts"
export { ICON_STUDY, whenText }
import { cardMainMeanings } from "./meanings.ts"
import { app, getMyCards } from "./state.ts"
import { ICON_SPEAKER, esc } from "./ui.ts"
import { beforeCovering, pageState, popDialogEntry, pushHistory, replaceHistory } from "./dialogs.ts"
import { runTransition } from "./transitions.ts"
import { saveState } from "./persist.ts"
import { dirOf, itemId, goalToday, setPractising, setNextSession, recordAnswer, findCard, studyPool, chineseVoice, studyOutlook, gradeKnown, nextDue, sessionCards, speak, resetGains, type Answer } from "./review.ts"
import { endActs, endRing, endWeekHtml, gainsChips, weekSentence } from "./end-screen.ts"
import { restartUnansweredQuiz, setEndFoot, startQuiz, stopQuiz } from "./quiz.ts"
import { QUIZ_KINDS, STUDY_ROWS, quizKinds, quizSetUp, sayOnPinyin, setQuizKinds, setQuizSetUp, setSayOnPinyin, setSoundsOn, setStudyMode, setStudyRow, soundsOn, studyMode, studyRowOn, type StudyMode, type StudyRow } from "./study-prefs.ts"
import { playCue } from "./sounds.ts"
import { inUse } from "./pending-delete.ts"

// ── Mode and options ─────────────────────────────────────────────────────────

// Options belong to the mode: Cards has the audio switch; Quiz adds which
// kinds of question to ask. The panel closes on a mode switch, a click
// outside it, or Escape.
;(window as any).setStudyMode = (m: StudyMode) => {
    closeStudyOptions()
    closeQuizSetup()
    if (m === studyMode() && app.studying) return
    setStudyMode(m)
    stopAutoplay()
    ;(window as any).openStudy(lastAll) // the same words, asked the other way
}
let lastAll = false // the session open is every word (Study all), not the day's
const SPEAKER = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>`
/** Options' button counts what its panel has switched on for the mode: in
 *  Quiz the question types (Meaning, Tones, Characters, Listening: all four,
 *  4), in Flashcards the rows shown on the answer (Show traditional, Show
 *  measure word), so it is seen without opening it. The sound switches are
 *  not counted; nothing on, no number. */
function updateOptionsBadge() {
    const b = $("study-options-btn")
    if (!b) return
    const quiz = studyMode() === "quiz"
    const n = quiz ? quizKinds().length : STUDY_ROWS.filter(studyRowOn).length
    // no count: no badge and no room for one, so the label sits in the
    // button's even padding; the end group is aligned to the header's edge,
    // so the centred mode switch doesn't move between the modes
    const html = n ? `Options<span class="opt-badge" aria-hidden="true">${n}</span>` : "Options"
    if (b.innerHTML !== html) b.innerHTML = html
    b.setAttribute("aria-label", !n ? "Options" : quiz ? `Options, ${n} question ${n === 1 ? "type" : "types"} on` : `Options, ${n} ${n === 1 ? "row" : "rows"} shown on the answer`)
}
/** Flashcards' answer rows, as Options has them: on the study page, the
 *  nearest ancestor saying data-row-*, so the page's own (Settings) don't
 *  apply here (card-rows.ts). */
function applyStudyRows() {
    const page = document.getElementById("study-page") // (run as the module loads: before $ below)
    if (!page) return
    for (const r of STUDY_ROWS) page.setAttribute(`data-row-${r}`, studyRowOn(r) ? "on" : "off")
}
applyStudyRows()
;(window as any).setStudyRowOption = (r: StudyRow, on: boolean) => {
    setStudyRow(r, on)
    applyStudyRows()
    updateOptionsBadge()
}
function renderStudyOptions() {
    queueMicrotask(updateOptionsBadge)
    const quizMode = studyMode() === "quiz"
    const sounds = $("opt-sounds") as HTMLInputElement | null
    if (sounds) sounds.checked = soundsOn()
    const say = $("opt-say") as HTMLInputElement | null
    if (say) say.checked = sayOnPinyin()
    const sayName = $("opt-say-name")
    if (sayName) sayName.textContent = quizMode ? "Say the word after each answer" : "Say the word when its pinyin shows"
    const quizPart = $("so-quiz")
    if (quizPart) quizPart.hidden = !quizMode
    const cardsPart = $("so-cards")
    if (cardsPart) cardsPart.hidden = quizMode
    for (const r of STUDY_ROWS) {
        const sw = $(`opt-row-${r}`) as HTMLInputElement | null
        if (sw) sw.checked = studyRowOn(r)
    }
    const note = $("so-kinds-note")
    if (note) note.textContent = ""
    const box = $("opt-kinds")
    if (box) box.innerHTML = kindTiles()
}
/** The kinds of question, as tiles to switch on and off: in Options, and in
 *  the sheet the first time Quiz opens. */
function kindTiles() {
    const on = quizKinds()
    return QUIZ_KINDS.map(
        (k) => `<button type="button" class="so-kind" data-kind="${k.id}" aria-pressed="${on.includes(k.id)}">
                <span class="so-kind-name">${k.name}</span>
                <span class="so-kind-eg">${k.ask ? `<span${/[\u4e00-\u9fff]/.test(k.ask) ? ' class="zh"' : ""}>${k.ask}</span>` : SPEAKER}<span aria-hidden="true">→</span><span${/[\u4e00-\u9fff]/.test(k.answer) ? ' class="zh"' : ""}>${k.answer}</span></span>
            </button>`,
    ).join("")
}
/** A tile pressed in `box`: switches its kind, keeping at least one on. */
function pressKind(box: HTMLElement, e: Event, note: HTMLElement | null): boolean {
    const tile = (e.target as HTMLElement).closest<HTMLElement>(".so-kind")
    if (!tile) return false
    const turningOff = tile.getAttribute("aria-pressed") === "true"
    const pressed = [...box.querySelectorAll<HTMLElement>('.so-kind[aria-pressed="true"]')]
    if (turningOff && pressed.length === 1) {
        if (note) note.textContent = "Keep at least one kind of question."
        return false
    }
    tile.setAttribute("aria-pressed", String(!turningOff))
    setQuizKinds([...box.querySelectorAll<HTMLElement>('.so-kind[aria-pressed="true"]')].map((t) => t.dataset.kind!) as any)
    updateOptionsBadge()
    if (note) note.textContent = ""
    return true
}
;(window as any).toggleStudyOptions = () => {
    const panel = $("study-options")
    if (!panel) return
    if (panel.hidden) renderStudyOptions()
    panel.hidden = !panel.hidden
    $("study-options-btn")?.setAttribute("aria-expanded", String(!panel.hidden))
}
function closeStudyOptions() {
    const panel = $("study-options")
    if (panel) panel.hidden = true
    $("study-options-btn")?.setAttribute("aria-expanded", "false")
}
const optionsOpen = () => $("study-options")?.hidden === false
;(window as any).setSayOption = (on: boolean) => {
    setSayOnPinyin(on)
    updateOptionsBadge()
}
;(window as any).setSoundsOption = (on: boolean) => {
    setSoundsOn(on)
    updateOptionsBadge()
    if (on) playCue("known") // a sample, so you know what it sounds like
}
document.getElementById("opt-kinds")?.addEventListener("click", (e) => {
    const note = $("so-kinds-note")
    if (!pressKind(e.currentTarget as HTMLElement, e, note)) return
    const restarted = restartUnansweredQuiz()
    if (note) note.textContent = restarted ? "" : "The next round uses these."
})

// The first time Quiz opens, a sheet asks what it should ask (the kinds are
// otherwise only in Options, which is easy to miss). Start, or Escape, keeps
// what is chosen and starts the round with it; it isn't asked again. Closing
// Study, or switching to Cards, before that asks again next time.
const setupOpen = () => !!$("quiz-setup")?.classList.contains("is-open")
let kindsAtSetup = ""
function openQuizSetup() {
    kindsAtSetup = quizKinds().join()
    const sheet = $("quiz-setup"), box = $("qs-kinds")
    if (!sheet || !box) return
    box.innerHTML = kindTiles()
    const note = $("qs-note")
    if (note) note.textContent = ""
    sheet.removeAttribute("inert")
    sheet.classList.add("is-open")
    // Focus once it has faded in: before, it (or the Study dialog still
    // opening around it) takes no focus.
    setTimeout(() => { if (setupOpen()) $("qs-start")?.focus({ preventScroll: true }) }, 260)
}
function closeQuizSetup() {
    const sheet = $("quiz-setup")
    if (!sheet) return
    sheet.classList.remove("is-open")
    sheet.setAttribute("inert", "")
}
function startFromSetup() {
    if (!setupOpen()) return
    setQuizSetUp()
    closeQuizSetup()
    // The round already asks these kinds unless they changed: then it's
    // made again (nothing has been answered yet).
    if (quizKinds().join() !== kindsAtSetup) restartUnansweredQuiz()
}
document.getElementById("qs-kinds")?.addEventListener("click", (e) => void pressKind(e.currentTarget as HTMLElement, e, $("qs-note")))
document.getElementById("qs-start")?.addEventListener("click", startFromSetup)
window.addEventListener(
    "keydown",
    (e) => {
        if (e.key !== "Escape" || !setupOpen()) return
        e.preventDefault()
        e.stopImmediatePropagation()
        startFromSetup()
    },
    true,
)
export const quizSetupOpen = setupOpen
document.addEventListener("pointerdown", (e) => {
    if (!optionsOpen()) return
    const t = e.target as HTMLElement
    if (t.closest("#study-options, #study-options-btn")) return
    closeStudyOptions()
})
// Escape closes the panel first, then Study (caught before the app's own
// Escape handling, which would close Study).
window.addEventListener(
    "keydown",
    (e) => {
        if (e.key !== "Escape" || !optionsOpen()) return
        e.preventDefault()
        e.stopImmediatePropagation()
        closeStudyOptions()
        $("study-options-btn")?.focus()
    },
    true,
)

type Session = {
    collection: string
    queue: string[] // card ids still to answer; again-cards go back in
    total: number // cards in the session (each counted once)
    done: Set<string> // answered got it or hard
    tally: Record<Answer, number>
    streak: number
    all: boolean
    items: string[] // what the session started with, for its replay
    missed: Set<string> // swiped "again" at least once
    answered: Set<string> // tallied: a word counts once, by its first answer
}
let session: Session | null = null
let reveal = 0 // 0 hanzi, 1 + pinyin, 2 + meaning
let shownAt = 0 // when the top card appeared
let firstRevealAt = 0 // when it was first tapped to reveal (0: not yet)
type Swipe = "knew" | "again"
let busy = false // a card is flying off

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null
const cardById = (id: string) => findCard(id)

// ── Opening and closing ────────────────────────────────────────────────────

;(window as any).openStudy = (all = false, how: Arrival = "push") => {
    if (app.studyScope === "collection" && !app.currentCollection) return
    lastAll = all
    const page0 = $("study-page")
    const mode = studyMode()
    $("study-mode-cards")?.setAttribute("aria-pressed", String(mode === "cards"))
    $("study-mode-quiz")?.setAttribute("aria-pressed", String(mode === "quiz"))
    page0?.classList.toggle("is-quiz", mode === "quiz")
    updateOptionsBadge()
    canSay().then((v) => $("study-page")?.classList.toggle("has-voice", v))
    // From a collection, with something due both there and across them all:
    // first the question, which queue (studyCollection)
    page0?.classList.toggle("is-intro", introPending)
    if (introPending) {
        session = null
        stopQuiz()
        page0?.classList.remove("is-finished", "is-empty")
        showStudy(how, drawIntro)
        return
    }
    if (mode === "quiz") {
        session = null
        page0?.classList.remove("is-finished", "is-empty")
        showStudy(how, () => {
            startQuiz(all)
            if (!quizSetUp()) openQuizSetup()
        })
        return
    }
    stopQuiz()
    resetGains() // what this session moves up, for its end
    const cards = sessionCards(studyPool(), all)
    session = {
        collection: app.currentCollection,
        queue: cards.map((c) => itemId(c)), // a direction's item: "id#listen"
        total: cards.length,
        done: new Set(),
        tally: { again: 0, hard: 0, good: 0, easy: 0 },
        streak: 0,
        all,
        items: cards.map((c) => itemId(c)),
        missed: new Set(),
        answered: new Set(),
    }
    showStudy(how, render)
}

// ── Study as a page ─────────────────────────────────────────────────────────
// Study is a page below the collection it studies (Quiz all: below Home),
// with its own address: "#collection=…&study=cards|quiz", "#all&study=quiz".
// It slides in over that page, the whole screen with the bars, and back out;
// the page under it waits as it was (scrolled where it was), inert. Back,
// ✕ and Escape leave it; switching Cards / Quiz changes its address in place.

/** How Study came to be shown: opened (a new history entry), by Back or
 *  Forward onto its entry, or by loading its address. */
type Arrival = "push" | "history" | "load"
// (every collection chosen from a collection's page: that page stays under
// Study, so its address is the collection's with "&scope=all"; the
// question before a collection's round: "&intro", so a reload asks again)
const studyUrl = () => {
    const fromPage = app.currentView === "collection"
    const base = app.studyScope === "all" && !fromPage ? "#all" : `#collection=${encodeURIComponent(app.currentCollection)}`
    return `${base}&study=${studyMode()}${app.studyScope === "all" && fromPage ? "&scope=all" : ""}${introPending ? "&intro" : ""}`
}
const studyEntry = (extra: Record<string, unknown> = {}) => ({ ...pageState(), modal: "study", study: studyMode(), scope: app.studyScope, intro: introPending, ...extra })
/** The address of the page under Study. */
const pageUrl = () => (app.currentView === "collection" ? `#collection=${encodeURIComponent(app.currentCollection)}` : `#${app.currentView}`)
let returnFocus: HTMLElement | null = null
// What Study will draw once its transition shows it (a frame or so after
// opening): the latest asked for, so a mode switched meanwhile wins.
let drawWhenShown: (() => void) | null = null

/** Shows Study (or, already shown, draws the new mode in it). `draw` fills
 *  it: inside the transition, once it is shown, so it measures as itself. */
function showStudy(how: Arrival, draw: () => void) {
    const page = $("study-page")
    if (!page) return
    if (app.studying) {
        replaceHistory(studyEntry({ direct: history.state?.direct }), studyUrl())
        if (drawWhenShown) drawWhenShown = draw // not shown yet: drawn then
        else draw()
        return
    }
    beforeCovering("study-page") // a card being edited keeps its edits, as for a dialog
    if (how === "push") pushHistory(studyEntry(), studyUrl())
    // loaded at its address: the entry is Study's own, with nothing under it
    // unless it was opened from the page before a reload
    if (how === "load") replaceHistory(studyEntry({ direct: history.state?.modal !== "study" }), studyUrl())
    returnFocus = document.activeElement as HTMLElement | null
    // The way back names where it goes, as the bar's does.
    const back = app.studyScope === "all" ? "Collections" : app.currentCollection
    const label = $("study-back-label")
    if (label) label.textContent = back
    $("study-back")?.setAttribute("aria-label", `Back to ${back}`)
    $("study-back")?.setAttribute("title", `Back to ${back}`)
    app.studying = true // at once: a second press finds Study shown (the transition draws it a frame later)
    drawWhenShown = draw
    const update = () => {
        if (!app.studying) return // left again before it was drawn
        page.hidden = false
        document.querySelector<HTMLElement>(".app")?.setAttribute("inert", "")
        const latest = drawWhenShown
        drawWhenShown = null
        latest?.()
        page.focus({ preventScroll: true })
    }
    if (how === "load") update()
    else runTransition(update, "study-in")
}
/** Takes Study away: the session ends and the page under it redraws (its new
 *  due counts) as Study slides off it. */
function hideStudy(animate: boolean) {
    const page = $("study-page")
    if (!page || !app.studying) return
    app.studying = false
    setPractising(false) // Custom Study's free practice ends with the session
    drawWhenShown = null
    const update = () => {
        page.hidden = true
        document.querySelector<HTMLElement>(".app")?.removeAttribute("inert")
        session = null
        stopAutoplay()
        stopQuiz()
        closeStudyOptions()
        closeQuizSetup()
        app.studyScope = "collection"
        introPending = false
        page.classList.remove("is-intro")
        if (app.currentView === "collection") (window as any).rerenderAfterStudy?.()
        else (window as any).renderCollections?.()
        const back = returnFocus?.isConnected ? returnFocus : document.getElementById("btn-study")
        back?.focus({ preventScroll: true })
        returnFocus = null
        document.dispatchEvent(new Event("studyclose")) // the collection is sent soon (app.ts)
    }
    if (animate) runTransition(update, "study-out")
    else update()
}
/** ✕ and Escape: up to the page under Study. Back over Study's entry when it
 *  was opened from that page; loaded at Study's address, its entry becomes
 *  the page's. */
;(window as any).closeStudy = () => {
    if (!app.studying) return
    const st = history.state
    hideStudy(true)
    if (st?.modal === "study" && !st.direct) popDialogEntry("study")
    else replaceHistory(pageState(), pageUrl())
}
/** Back (or Forward) left Study's entry: app.ts's popstate. Animated when
 *  the page under it is where Back lands. */
export const leaveStudy = (animate: boolean) => hideStudy(animate)

// ── Drawing ──────────────────────────────────────────────────────────────────

function cardFace(c: any): string {
    const syllables = pinyinSyllables(String(c.customPinyin || c.pinyin || ""))
    const meanings = cardMainMeanings(c) // the ones the card shows (meanings.ts)
    const size = c.simp.length > 4 ? "3.6rem" : c.simp.length > 2 ? "5rem" : "6.6rem"
    // Listening and speaking ask the other way round (review.ts Dir): the
    // sound, or the meaning, first; the characters come with the first tap.
    const d = dirOf(c)
    if (d !== "read")
        return `
        <span class="sc-dir">${d === "listen" ? "Listen: which word?" : "Say it, then check"}</span>
        ${d === "listen" ? `<button type="button" class="sc-speak sc-speak-big" ${scopeAttrs(c.simp)} data-study="speak" title="Hear it again (S)">${ICON_SPEAKER}<span>Hear it again</span></button>` : `<ul class="sc-ask">${meanings.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>`}
        <div lang="zh-Hans" class="sc-hanzi sc-later" ${scopeAttrs(c.simp)} aria-hidden="${reveal < 1}" style="font-size: calc(${size} * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="sc-pinyin" aria-hidden="${reveal < 1}">${syllables.map((s, i) => `<span style="--i:${i}">${esc(s)}</span>`).join(pinyinStyle() === "words" ? "" : " ")}</div>
        ${d === "listen" ? `<ul class="sc-meaning" aria-hidden="${reveal < 2}">${meanings.map((m, i) => `<li style="--i:${i}">${esc(m)}</li>`).join("")}</ul>` : ""}
        <p class="sc-hint">${reveal === 0 ? "Tap to see the word" : reveal === 1 && d === "listen" ? "Tap again for the meaning" : ""}</p>
        <span class="sc-tint" data-tint="knew" aria-hidden="true"></span>
        <span class="sc-tint" data-tint="again" aria-hidden="true"></span>
        <span class="sc-stamp" data-stamp="knew">Knew it</span>
        <span class="sc-stamp" data-stamp="again">Again</span>`
    return `
        <button type="button" class="sc-speak" ${scopeAttrs(c.simp)} data-study="speak" title="Hear it (S)">${ICON_SPEAKER}<span>Hear it</span></button>
        <div lang="zh-Hans" class="sc-hanzi" ${scopeAttrs(c.simp)} style="font-size: calc(${size} * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
        <div lang="zh-Latn-pinyin" class="sc-pinyin" aria-hidden="${reveal < 1}">${syllables.map((s, i) => `<span style="--i:${i}">${esc(s)}</span>`).join(pinyinStyle() === "words" ? "" : " ")}</div>
        <ul class="sc-meaning" aria-hidden="${reveal < 2}">${meanings.map((m, i) => `<li style="--i:${i}">${esc(m)}</li>`).join("")}</ul>
        ${cardRowsHtml(c, { className: "sc-rows", attrs: `aria-hidden="${reveal < 2}"` }) /* the card's other rows, with the meanings */}
        <p class="sc-hint">${reveal === 0 ? "Tap to see the pinyin" : reveal === 1 ? "Tap again for the meaning" : ""}</p>
        <span class="sc-tint" data-tint="knew" aria-hidden="true"></span>
        <span class="sc-tint" data-tint="again" aria-hidden="true"></span>
        <span class="sc-stamp" data-stamp="knew">Knew it</span>
        <span class="sc-stamp" data-stamp="again">Again</span>`
}

function render() {
    const stage = $("study-stage")
    if (!stage || !session) return
    // A card gone meanwhile (deleted here or on another device, and synced)
    // leaves the queue, so the stage never waits on a card that isn't there.
    session.queue = session.queue.filter((id) => !!cardById(id))
    reveal = 0
    shownAt = performance.now()
    firstRevealAt = 0
    queueMicrotask(autoNext) // autoplay: this card's steps (once it is drawn)
    busy = false
    const left = session.queue.length
    const answered = session.total - new Set(session.queue).size
    $("study-progress")?.style.setProperty("--p", String(session.total ? answered / session.total : 1))
    const count = $("study-count")
    if (count) count.textContent = session.total ? `${Math.min(answered + 1, session.total)} / ${session.total}` : ""
    $("study-page")?.classList.toggle("is-finished", left === 0)
    $("study-page")?.classList.toggle("is-empty", session.total === 0)

    if (left === 0) {
        stage.innerHTML = session.total === 0 ? emptyHtml() : resultsHtml()
        // the same buttons in the foot, where a phone shows them (index.html END SCREENS)
        setEndFoot(stage.querySelector(".study-end-actions")?.innerHTML ?? "")
        focusSoon(stage.querySelector<HTMLElement>(".btn-cta"))
        return
    }
    setEndFoot("")
    // The top card and up to two under it (the stack you see behind).
    const ids = session.queue.slice(0, 3)
    stage.innerHTML = ids
        .map((id, depth) => {
            const c = cardById(id)
            if (!c) return ""
            return depth === 0
                ? `<div class="study-card is-top" id="study-top" data-id="${esc(id)}" tabindex="0" role="group" aria-label="${esc(c.simp)}: tap to reveal">${cardFace(c)}</div>`
                : // Laid out exactly like the top card, so moving up is only a brightening.
                  `<div class="study-card is-under" style="--d:${depth}" aria-hidden="true" inert>${cardFace(c)}</div>`
        })
        .reverse()
        .join("")
    const top = $("study-top")
    if (top) {
        bindGestures(top)
        focusSoon(top)
        // listening: the word is said as its card comes up
        const tc = cardById(top.dataset.id || "")
        if (tc && dirOf(tc) === "listen" && $("study-page")?.classList.contains("has-voice")) setTimeout(() => sayWord(tc.simp), 250)
    }
}

// The dialog becomes visible a frame after it opens (its fade starts then),
// and hidden things can't take focus: focus once it shows.
function focusSoon(el: HTMLElement | null) {
    requestAnimationFrame(() => requestAnimationFrame(() => el?.isConnected && el.focus({ preventScroll: true })))
}

/** The day's goal, said once a session ends: done, or how much is left. */
function goalLine(): string {
    const g = goalToday()
    if (g.rest) return `<p class="study-goal">Nothing was due today: a rest day.</p>`
    return `<p class="study-goal"><b>${g.counted} of ${g.target}</b> cards today${g.done ? ": the day's goal is done." : "."}</p>`
}
/** Nothing due: practise every word anyway, or Custom Study's choices. */
const afterGoal = () =>
    `<div class="study-end-actions">
        <button type="button" class="btn btn-secondary" onclick="window.closeStudy(); window.openCustomStudy()">Custom Study</button>
        <button type="button" class="btn btn-primary btn-cta" onclick="window.replayStudy('every')">Practise every word</button>
    </div>`
/** A session done: go through it again while it is fresh — the missed words
 *  first if there were any — or quiz the same words, or Custom Study. A replay
 *  is practice: it changes no schedule (only a word's first answer of the day
 *  does) and Back still leaves. */
function endActions(s: Session): string {
    const n = s.missed.size
    const main = n ? `Practise the ${n} you missed` : "Go through them again"
    return `<div class="study-end-actions is-stacked">
        <button type="button" class="btn btn-primary btn-cta" onclick="window.replayStudy('${n ? "missed" : "all"}')">${main}</button>
        <div class="study-end-more">
            <button type="button" class="btn btn-secondary" onclick="window.replayStudy('quiz')">Quiz these words</button>
            <button type="button" class="btn btn-secondary" onclick="window.closeStudy(); window.openCustomStudy()">Custom Study</button>
        </div>
    </div>`
}
let lastItems: string[] = []
let lastMissed: string[] = []
;(window as any).replayStudy = (which: "missed" | "all" | "quiz" | "every") => {
    if (which === "every") {
        setPractising(true)
        return (window as any).openStudy(true, "history") // every word, shuffled, in place
    }
    const ids = which === "missed" ? lastMissed : lastItems
    const cards = [...new Set(ids)].map((id) => cardById(id)).filter(Boolean)
    if (!cards.length) return
    setPractising(true)
    setNextSession(cards)
    if (which === "quiz") return (window as any).setStudyMode("quiz")
    ;(window as any).openStudy(lastAll, "history")
}
function emptyHtml(): string {
    const next = nextDue(studyPool())
    const all = studyPool().filter(inUse).length
    return `<div class="study-end">
        ${ICON_DONE}
        <h3>All caught up</h3>
        ${goalLine()}
        <p>${next ? `Next card is due ${whenText(next)}.` : "No cards to study yet."}</p>
        ${all ? afterGoal() : `<div class="study-end-actions"><button type="button" class="btn btn-primary btn-cta" onclick="window.closeStudy()">Done</button></div>`}
    </div>`
}

/** A finished session (the approved "Today's goal reached" screen): the day's
 *  goal as a ring that closes (a check once reached), the heading, the day's
 *  place in this week's goal, what the session did to the words, and the buttons: Keep going
 *  while more is due, Done for today; the replays and Custom Study under
 *  them. The grades stay in a line for screen readers. */
function resultsHtml(): string {
    const s = session!
    lastItems = s.items
    lastMissed = [...s.missed]
    const g = goalToday()
    const n = Math.min(g.counted, g.target)
    const next = nextDue(studyPool())
    const due = studyOutlook(studyPool()).toStudy
    const head = g.done ? `Today's ${g.target} done` : `${s.total} card${s.total === 1 ? "" : "s"} studied`
    const sub = g.done
        ? weekSentence()
        : g.rest
          ? "Nothing was due today: a rest day."
          : `${g.target - n} more to reach today's goal of ${g.target}.`
    const ring = g.rest
        ? endRing(1, `${s.total} studied`, { n: s.total, of: "studied" })
        : endRing(g.target ? n / g.target : 0, g.done ? `${g.target} of ${g.target}: today's goal reached` : `${n} of ${g.target} today`, g.done ? { check: true } : { n, of: `of ${g.target}` })
    const missed = s.missed.size
    return `<div class="study-end${g.done ? " is-reached" : ""}">
        ${ring}
        <div class="end-head"><h3>${head}</h3>${sub ? `<p class="end-sub">${sub}</p>` : ""}</div>
        ${g.rest ? "" : endWeekHtml()}
        ${gainsChips(next ? whenText(next) : null)}
        <p class="study-tally sr-only">${(["easy", "good", "hard", "again"] as Answer[])
            .filter((a) => s.tally[a])
            .map((a) => `<span>${s.tally[a]} ${GRADE_TEXT[a].toLowerCase()}</span>`)
            .join(", ")}</p>
        ${endActs(`${due ? `<button type="button" class="btn btn-secondary" onclick="window.openStudy(${s.all ? "true" : "false"}, 'history')">Keep going: ${due} more due</button>` : ""}<button type="button" class="btn btn-primary btn-cta" onclick="window.closeStudy()">Done for today</button>`)}
        <div class="end-more">
            <button type="button" class="btn-link" onclick="window.replayStudy('${missed ? "missed" : "all"}')">${missed ? `Practise the ${missed} you missed` : "Go through them again"}</button>
            <button type="button" class="btn-link" onclick="window.replayStudy('quiz')">Quiz these words</button>
            <button type="button" class="btn-link" onclick="window.closeStudy(); window.openCustomStudy()">Custom Study</button>
        </div>
    </div>`
}


// ── Revealing and answering ──────────────────────────────────────────────────

// ── Autoplay (Flashcards) ───────────────────────────────────────────────────
// The cards run by themselves: the pinyin after a few seconds, then the
// meaning, then the next card. A ring round the button fills over each step.
// Watching records nothing: only a swipe (or its key) answers, as always, and
// autoplay goes on after it. A card that went by unanswered comes round once
// more at the end. A tap shows the next step at once and restarts the ring.
const AUTO_STEP_MS = 3000
let autoplay = false
let autoTimer: ReturnType<typeof setTimeout> | undefined
const autoSkipped = new Set<string>()
function autoRing(on: boolean) {
    const b = $("study-auto")
    if (!b) return
    b.setAttribute("aria-pressed", String(autoplay))
    b.classList.remove("is-running")
    if (!on) return
    void b.offsetWidth // restart the ring's fill
    b.style.setProperty("--auto-ms", `${AUTO_STEP_MS}ms`)
    b.classList.add("is-running")
}
function autoNext() {
    clearTimeout(autoTimer)
    if (!autoplay || !session || !$("study-top") || studyMode() !== "cards") return autoRing(false)
    autoRing(true)
    autoTimer = setTimeout(() => {
        if (!autoplay || !session) return
        if (reveal < 2) {
            autoStepping = true
            revealMore()
            autoStepping = false
            return autoNext()
        }
        // the card goes by unanswered: once to the end, then out. It leaves
        // its own way, shrinking a little as it fades where it is (not up or
        // down, which are answers): no score was given.
        const top = $("study-top")
        const id = top?.dataset.id || ""
        const next = () => {
            if (!autoplay || !session || $("study-top") !== top) return
            session.queue.shift()
            if (!autoSkipped.has(id)) {
                autoSkipped.add(id)
                session.queue.push(id)
            }
            render()
        }
        if (!top || reduceMotion()) return next()
        busy = true
        top.classList.add("is-passing")
        $("study-stage")?.classList.add("is-advancing")
        setTimeout(() => {
            $("study-stage")?.classList.remove("is-advancing")
            busy = false
            next()
        }, 300)
    }, AUTO_STEP_MS)
}
export function stopAutoplay() {
    autoplay = false
    $("study-page")?.classList.remove("is-autoplay")
    clearTimeout(autoTimer)
    autoSkipped.clear()
    autoRing(false)
}
;(window as any).toggleAutoplay = () => {
    autoplay = !autoplay
    // the card on top lifts a little while the cards run by themselves
    $("study-page")?.classList.toggle("is-autoplay", autoplay)
    if (autoplay) autoNext()
    else stopAutoplay()
}

function revealMore() {
    const top = $("study-top")
    const c = top && cardById(top.dataset.id || "")
    if (!top || !c || reveal >= 2) return
    reveal += 1
    if (!firstRevealAt) firstRevealAt = performance.now()
    // The pinyin shows: say the word, if that's switched on.
    if (reveal === 1 && sayOnPinyin() && $("study-page")?.classList.contains("has-voice")) sayWord(c.simp)
    top.classList.add(`show-${reveal}`)
    top.setAttribute("aria-label", `${c.simp}: ${reveal === 1 ? readable(c.customPinyin || c.pinyin || "") : "meaning shown"}`)
    top.querySelector(".sc-pinyin")?.setAttribute("aria-hidden", String(reveal < 1))
    top.querySelector(".sc-meaning")?.setAttribute("aria-hidden", String(reveal < 2))
    top.querySelector(".sc-rows")?.setAttribute("aria-hidden", String(reveal < 2))
    const hint = top.querySelector(".sc-hint")
    if (hint) hint.textContent = reveal === 1 ? "Tap again for the meaning" : ""
    if (autoplay && !autoStepping) autoNext() // a tap: the ring starts over from here
}
let autoStepping = false

const FLY: Record<Swipe, { y: number; r: number }> = {
    knew: { y: -1, r: -6 },
    again: { y: 1, r: 6 },
}
const GRADE_TEXT: Record<Answer, string> = { easy: "Easy", good: "Knew it", hard: "Hard", again: "Again" }

function answer(swipe: Swipe, from?: { x: number; y: number; vx: number; vy: number }) {
    const s = session
    const top = $("study-top")
    if (!s || !top || busy) return
    const id = top.dataset.id || ""
    const card = cardById(id)
    if (!card) return
    busy = true
    clearTimeout(autoTimer)
    const a: Answer = swipe === "again" ? "again" : gradeKnown((firstRevealAt || performance.now()) - shownAt, reveal > 0)
    // The stamp names the grade it was given.
    const stamp = top.querySelector<HTMLElement>(`[data-stamp="${swipe}"]`)
    if (stamp) {
        stamp.textContent = GRADE_TEXT[a]
        stamp.style.opacity = "1"
    }
    // Save first: the answer counts even if the animation is cut short.
    recordAnswer(card, a)
    playCue(a === "again" ? "again" : "known")

    // the session's tally: each word once, by how it was first answered (a
    // missed word got right later stays "again", not also "easy")
    if (!s.answered.has(id)) s.tally[a] += 1
    s.answered.add(id)
    s.queue.shift()
    if (a === "again") {
        // Back into the deck a few cards later, so it comes round again.
        s.queue.splice(Math.min(3, s.queue.length), 0, id)
        s.missed.add(id)
        s.streak = 0
    } else {
        s.done.add(id)
        s.streak += 1
    }
    if (a === "good" || a === "easy") burst()
    if (s.streak > 0 && s.streak % 5 === 0) cheer(`${s.streak} right in a row`) // this session's answers, not the days in a row

    if (reduceMotion()) return render()
    // Fly off up or down, carrying the finger's speed.
    const h = window.innerHeight
    const f = FLY[swipe]
    const x0 = from?.x ?? 0
    const x1 = x0 + (from?.vx ?? 0) * 120
    const y1 = f.y * (h * 0.9) + (from?.vy ?? 0) * 120
    top.style.transition = "transform 340ms cubic-bezier(.25,.6,.3,1), opacity 340ms ease-in"
    top.style.transform = `translate(${x1}px, ${y1}px) rotate(${f.r + x0 / 40}deg)`
    top.style.opacity = "0"
    top.dataset.leaving = swipe
    // The cards underneath move up one place while it flies.
    $("study-stage")?.classList.add("is-advancing")
    setTimeout(() => {
        $("study-stage")?.classList.remove("is-advancing")
        render()
    }, 300)
}

// A few teal sparks from the card's middle on "Got it".
function burst() {
    if (reduceMotion()) return
    const stage = $("study-stage")
    if (!stage) return
    const b = document.createElement("div")
    b.className = "study-burst"
    b.innerHTML = Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45 + 22}deg"></i>`).join("")
    stage.appendChild(b)
    setTimeout(() => b.remove(), 700)
}
function cheer(text: string) {
    const el = $("study-cheer")
    if (!el) return
    el.textContent = text
    el.classList.remove("show")
    void el.offsetWidth
    el.classList.add("show")
    // Removed when done, or reopening study would play it again.
    el.addEventListener("animationend", () => el.classList.remove("show"), { once: true })
}

// ── Gestures ─────────────────────────────────────────────────────────────────
// Pointer events cover mouse, pen and touch. The thresholds are a fraction
// of the card's size, or a quick flick.
const SWIPE_FRACTION = 0.28
const FLICK_SPEED = 0.7 // px per ms: a flick needs real speed (resistance)

// The whole Study page takes the gestures, not only the card: a tap or a
// swipe anywhere outside the bar and the controls moves the card on top.
// Swipes have resistance: the card follows the finger at a damped rate, more
// so past the line where letting go answers, and a drag only starts after a
// clear movement.
const DRAG_START_PX = 12
function bindGestures(_card: HTMLElement) {
    // the page's handlers below act on whichever card is on top
}
const gesture = { startX: 0, startY: 0, x: 0, y: 0, t0: 0, dragging: false, id: -1, w: 0, h: 0, frame: 0, samples: [] as { x: number; y: number; t: number }[], card: null as HTMLElement | null }
const fadeTo = (card: HTMLElement, to: "knew" | "again", v: number) => {
    for (const el of card.querySelectorAll<HTMLElement>("[data-stamp], [data-tint]")) if ((el.dataset.stamp ?? el.dataset.tint) === to) el.style.opacity = String(v)
}
/** The card's offset for a finger's: damped, and more so past the answer line. */
function resisted(d: number, line: number): number {
    const a = Math.abs(d), near = Math.min(a, line) * 0.8, past = Math.max(0, a - line) * 0.35
    return Math.sign(d) * (near + past)
}
function drawDrag() {
    const g = gesture, card = g.card
    g.frame = 0
    if (!card) return
    const line = g.h * SWIPE_FRACTION * 0.8
    card.style.transform = `translate(${g.x * 0.3}px, ${resisted(g.y, line)}px) rotate(${(g.x / g.w) * 4}deg)`
    // The stamp and tint for where it's heading grow with the distance.
    const vertical = Math.abs(g.y) > Math.abs(g.x) ? 1 : 0.3
    fadeTo(card, "knew", Math.max(0, Math.min(1, -g.y / line)) * vertical)
    fadeTo(card, "again", Math.max(0, Math.min(1, g.y / line)) * vertical)
}
/** Where a gesture may start: the page below the bar, outside its controls. */
const gestureArea = (t: HTMLElement) =>
    !!t.closest("#study-page") && !t.closest(".study-head, .study-options, .quiz, button, a, input, select, textarea, label, [data-study], [contenteditable]")
const studyPage = document.getElementById("study-page")
studyPage?.addEventListener("pointerdown", (e) => {
    const card = $("study-top")
    if (busy || !card || studyMode() !== "cards" || e.button > 0 || !gestureArea(e.target as HTMLElement)) return
    const g = gesture
    g.card = card
    g.id = e.pointerId
    try { studyPage.setPointerCapture(g.id) } catch {}
    g.startX = e.clientX
    g.startY = e.clientY
    g.x = g.y = 0
    g.t0 = performance.now()
    g.samples = [{ x: 0, y: 0, t: g.t0 }]
    g.dragging = false
    g.w = card.offsetWidth
    g.h = card.offsetHeight
    card.style.transition = "none"
    card.classList.add("is-dragging")
})
studyPage?.addEventListener("pointermove", (e) => {
    const g = gesture
    if (e.pointerId !== g.id || !g.card) return
    g.x = e.clientX - g.startX
    g.y = e.clientY - g.startY
    if (!g.dragging && Math.hypot(g.x, g.y) < DRAG_START_PX) return
    g.dragging = true
    g.samples.push({ x: g.x, y: g.y, t: performance.now() })
    if (g.samples.length > 6) g.samples.shift()
    if (!g.frame) g.frame = requestAnimationFrame(drawDrag)
})
const releaseGesture = (e: PointerEvent) => {
    const g = gesture, card = g.card
    if (e.pointerId !== g.id || !card) return
    g.id = -1
    g.card = null
    if (g.frame) cancelAnimationFrame(g.frame), (g.frame = 0)
    card.classList.remove("is-dragging")
    if (!g.dragging) {
        card.style.transition = ""
        if (e.type === "pointerup" && performance.now() - g.t0 < 500) revealMore()
        return
    }
    const first = g.samples[0]!, last = g.samples[g.samples.length - 1]!
    const dt = Math.max(1, last.t - first.t)
    const vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt
    const line = g.h * SWIPE_FRACTION * 0.8
    let a: Swipe | null = Math.abs(g.y) > line && Math.abs(g.y) > Math.abs(g.x) ? (g.y < 0 ? "knew" : "again") : null
    if (!a && Math.abs(vy) > FLICK_SPEED && Math.abs(vy) > Math.abs(vx) && Math.abs(g.y) > DRAG_START_PX * 3) a = vy < 0 ? "knew" : "again"
    if (a && e.type === "pointerup") return answer(a, { x: g.x * 0.3, y: resisted(g.y, line), vx, vy })
    // Not far enough: spring back, with a little overshoot.
    card.style.transition = "transform 420ms cubic-bezier(.3,1.4,.5,1)"
    card.style.transform = ""
    fadeTo(card, "knew", 0)
    fadeTo(card, "again", 0)
}
studyPage?.addEventListener("pointerup", releaseGesture)
studyPage?.addEventListener("pointercancel", releaseGesture)

// ── Keys and buttons ─────────────────────────────────────────────────────────

function speakTop() {
    const c = cardById($("study-top")?.dataset.id || "")
    if (c) sayWord(c.simp)
}

document.getElementById("study-page")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-study]")
    if (!b) return
    const what = b.dataset.study
    if (what === "speak") speakTop()
    else if (what === "again" || what === "knew") answer(what)
})
document.addEventListener("keydown", (e) => {
    if (!session || !session.queue.length || e.altKey || e.metaKey || e.ctrlKey) return
    if (!app.studying || e.defaultPrevented) return
    if ((e.target as HTMLElement).closest("button") && (e.key === " " || e.key === "Enter")) return
    const keys: Record<string, () => void> = {
        ArrowUp: () => answer("knew"),
        ArrowDown: () => answer("again"),
        " ": revealMore,
        Enter: revealMore,
        "1": () => answer("again"),
        "2": () => answer("knew"),
        s: () => speakTop(),
        S: () => speakTop(),
    }
    const run = keys[e.key]
    if (run) {
        e.preventDefault()
        run()
    }
})

// The Study button's badge: how many cards are waiting.
// Entry points: a collection's Study button, and Quiz all on the home page.
// ── Which queue, from a collection (the intro) ─────────────────────────────
// A collection's Study asks first, when there is a real choice: this
// collection or every collection, each with what it has due (studyOutlook,
// the badges' count). No choice (one collection, or one side with nothing
// due): the side with cards starts at once; both empty: the nothing-due
// screen. The sidebar's Study and Quiz all never ask (every collection).
let introPending = false
/** Study's address or entry said the question was showing (app.ts). */
export const setStudyIntro = (on: boolean) => {
    introPending = on
}
;(window as any).studyCollection = () => {
    const n = studyOutlook(studyPool("collection")).toStudy
    const m = studyOutlook(studyPool("all")).toStudy
    const choice = Object.keys(app.collections).length > 1 && n > 0 && m > 0
    app.studyScope = !choice && n === 0 && m > 0 ? "all" : "collection"
    introPending = choice
    ;(window as any).openStudy(false)
}
function drawIntro() {
    const stage = $("study-stage")
    if (!stage) return
    const n = studyOutlook(studyPool("collection")).toStudy
    const m = studyOutlook(studyPool("all")).toStudy
    const choice = (scope: string, name: string, due: number) =>
        `<button type="button" class="si-choice" data-study-scope="${scope}"><span class="si-name">${esc(name)}</span><span class="si-count">${due} due</span></button>`
    stage.innerHTML = `<div class="study-intro" role="group" aria-labelledby="si-title">
        <h2 id="si-title">What would you like to study?</h2>
        <div class="si-choices">${choice("collection", app.currentCollection ?? "", n)}${choice("all", "All collections", m)}</div>
    </div>`
    const count = $("study-count")
    if (count) count.textContent = ""
    requestAnimationFrame(() => stage.querySelector<HTMLElement>(".si-choice")?.focus({ preventScroll: true }))
}
/** A choice made: its queue starts in place, the question fading out and
 *  the round's first card fading in (the page and its header stay). */
function chooseScope(scope: "collection" | "all") {
    const stage = $("study-stage")
    const go = () => {
        introPending = false
        app.studyScope = scope
        ;(window as any).openStudy(false)
        if (!stage || matchMedia("(prefers-reduced-motion: reduce)").matches) return
        stage.style.opacity = "0"
        void stage.offsetWidth
        stage.style.transition = "opacity .2s ease"
        stage.style.opacity = ""
        setTimeout(() => (stage.style.transition = ""), 250)
    }
    const intro = stage?.querySelector<HTMLElement>(".study-intro")
    if (!intro || matchMedia("(prefers-reduced-motion: reduce)").matches) return go()
    intro.classList.add("is-leaving")
    setTimeout(go, 160)
}
document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("#study-stage [data-study-scope]")
    if (b && introPending) chooseScope(b.dataset.studyScope === "all" ? "all" : "collection")
})
/** Every word of every collection, shuffled (the schedule as usual): "Study all again" from Home. */
;(window as any).studyAllWords = () => {
    app.studyScope = "all"
    ;(window as any).openStudy(true)
}
;(window as any).quizAll = () => {
    app.studyScope = "all"
    setStudyMode("quiz")
    ;(window as any).openStudy(false)
}
/** What a session would hold (studyOutlook: the count every screen shows). */
const badge = (n: number) => (n ? `<span class="study-badge" aria-label="${n} to study">${n}</span>` : "")
/** Across every collection (each word once), for Quiz all. */
export const quizAllBadge = () => badge(studyOutlook(studyPool("all")).toStudy)
export const studyBadge = () => badge(studyOutlook(getMyCards()).toStudy)

const ICON_DONE = `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="study-done-icon"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>`
