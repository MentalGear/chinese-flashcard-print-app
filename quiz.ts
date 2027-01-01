// Quiz: multiple choice inside the Study dialog (Study → Quiz).
//
// A round is up to QUIZ_LENGTH questions about the cards that are due (or
// all of them). Each question asks one of four kinds, chosen among those
// switched on in Options (meaning and tones by default):
//   meaning  the characters → which meaning
//   hanzi    a meaning → which characters
//   tones    the characters → which pinyin (same syllables, other tones)
//   listen   the word spoken → which characters (needs a Chinese voice)
// Wrong answers come from the same collection first, then from dictionary
// words of the same HSK level and length; anything sharing a meaning with
// the answer is left out.
//
// Answers count toward the review schedule: right is "good" (never easy:
// picking from four is easier than recalling), wrong is "again", and a
// missed card is asked once more at the end of the round.
//
// Keys: 1–4 choose, Enter or Space goes on, S says the word.
import { sayAttrs, scopeAttrs } from "./say-target.ts"
import { cardFace } from "./meanings.ts"
import { recordedWords, recordingsOn, sayWord } from "./audio.ts"
import { cardMainMeanings } from "./meanings.ts"
import { officialHsk } from "./hsk.ts"
import { playCue } from "./sounds.ts"
import { app, getMyCards } from "./state.ts"
import { esc } from "./ui.ts"
import { saveState } from "./persist.ts"
import { chineseVoice, dirOf, findCard, itemId, practisingNow, recordAnswer, resetGains, sessionCards, setNextSession, setPractising, speak, studyPool } from "./review.ts"
import { quizCounter } from "./quiz-counter.ts"
import { countWord, endActs, endRing, gainsChips, keepRound, weekSentence } from "./end-screen.ts"
import { quizPool, type Entry } from "./dictionary.ts"
import { QUIZ_KINDS, quizKinds, sayOnPinyin, type QuizKind } from "./study-prefs.ts"
import { readable, syllables, toneVariants } from "./pinyin.ts"
import { inUse } from "./pending-delete.ts"

export const QUIZ_LENGTH = 10
const OPTIONS = 4

interface Question {
    card: any
    kind: QuizKind
    options: string[]
    answer: number
    retry?: boolean
}
interface Quiz {
    collection: string
    questions: Question[]
    first: number // the round's own questions; retries are added after them (quiz-counter.ts)
    at: number
    chosen: number | null // the option picked for the current question
    right: number
    asked: number
    missed: Map<string, any>
    all: boolean
    marks: boolean[] // each first answer, right or not, in order ("5 in a row at the end")
    practice: boolean // practice: no schedule change, so not kept as a round to compare
    result?: string // the end, drawn once (its ring closes once; a redraw keeps it)
}
let quiz: Quiz | null = null
let hasVoice = false // a Chinese voice on this device
let recorded = new Set<string>() // words with a recording (audio.ts), when recordings are on
/** Whether this word can be said: its recording, or the device's voice. */
const sayable = (c: any) => hasVoice || recorded.has(c.simp)
let advanceTimer: ReturnType<typeof setTimeout> | null = null

const $ = (id: string) => document.getElementById(id)
// The main meanings (meanings.ts): a prompt or an answer never shows a note
// like "also pr. yāo" or "Kangxi radical 1".
const meaningsOf = (c: any): string[] => cardMainMeanings(c)
const pinyinOf = (c: any): string => String(c.customPinyin || c.pinyin || "")
const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
}

// ── Building questions ──────────────────────────────────────────────────────

const overlaps = (a: string[], b: string[]) => {
    const set = new Set(a.map((m) => m.toLowerCase()))
    return b.some((m) => set.has(m.toLowerCase()))
}

// Wrong answers from the dictionary, per card: fetched from the dictionary
// worker when the quiz starts (words of the same length and HSK level).
let pools = new Map<string, any[]>()
const dictionaryPool = (card: any): any[] => pools.get(card.id) ?? []
const asCard = (e: Entry) => ({ simp: e.simp, pinyin: e.pinyin, english: e.definitions.join("; ") })

function distractors(card: any, kind: QuizKind, cards: any[]): string[] {
    if (kind === "tones") return toneVariants(pinyinOf(card))
    const mine = meaningsOf(card)
    const others = [...shuffle(cards.filter((c) => c.id !== card.id && c.simp !== card.simp)), ...dictionaryPool(card)]
    const out: string[] = []
    for (const c of others) {
        if (out.length >= OPTIONS - 1) break
        if (overlaps(mine, meaningsOf(c))) continue
        const text = kind === "meaning" ? meaningsOf(c)[0] : c.simp
        if (!text || out.includes(text) || text === (kind === "meaning" ? mine[0] : card.simp)) continue
        out.push(text)
    }
    return out
}

function question(card: any, kinds: QuizKind[], cards: any[]): Question | null {
    for (const kind of shuffle([...kinds])) {
        if (kind === "listen" && !sayable(card)) continue
        const right = kind === "meaning" ? meaningsOf(card)[0] : kind === "tones" ? readable(pinyinOf(card)) : card.simp
        if (!right) continue
        const wrong = distractors(card, kind, cards)
        if (wrong.length < 1) continue
        const options = shuffle([right, ...wrong])
        return { card, kind, options, answer: options.indexOf(right) }
    }
    return null
}

// ── Running a round ─────────────────────────────────────────────────────────

/** Starts a round in the Study dialog's stage. */
// Each start (and each stop) is a new round: a round still getting ready
// when another starts, or the quiz is left, draws nothing.
let round = 0
export async function startQuiz(all = false) {
    const stage = $("study-stage")
    if (!stage) return
    stopQuiz()
    $("study-page")?.classList.remove("keys-done")
    const mine = ++round
    stage.innerHTML = `<p class="quiz-loading">Getting the questions ready…</p>`
    const cards = studyPool().filter(inUse)
    const pick = sessionCards(studyPool(), all).slice(0, QUIZ_LENGTH)
    const [voice, words, fetched] = await Promise.all([
        chineseVoice(),
        recordingsOn() ? recordedWords() : Promise.resolve(new Set<string>()),
        Promise.all(pick.map((c) => quizPool(c.simp, officialHsk(c.simp), 60).then((list) => [c.id, list.map(asCard)] as const))).catch((err) => {
            console.warn("Quiz: dictionary not loaded", err) // the collection's own words still make wrong answers
            return []
        }),
    ])
    if (mine !== round) return // left, or started again, meanwhile
    hasVoice = !!voice
    recorded = words
    pools = new Map(fetched)
    const kinds = quizKinds()
    // a direction asks its own way: listening from the sound, speaking from the meaning
    const kindsFor = (c: any): QuizKind[] => (dirOf(c) === "listen" ? ["listen"] : dirOf(c) === "speak" ? ["hanzi"] : kinds)
    const questions = pick.map((c) => question(c, kindsFor(c), cards)).filter((q): q is Question => !!q)
    resetGains() // what this round moves up, for its end
    quiz = { collection: app.currentCollection, questions, first: questions.length, at: 0, chosen: null, right: 0, asked: 0, missed: new Map(), all, marks: [], practice: practisingNow() }
    draw()
}

export function stopQuiz() {
    round++
    if (advanceTimer) clearTimeout(advanceTimer)
    advanceTimer = null
    if (leaveTimer) clearTimeout(leaveTimer)
    leaveTimer = null
    quiz = null
    setFoot("")
}
/** New question kinds: a round with nothing answered yet starts again with
 *  them (true); a round under way keeps its questions (false). */
export function restartUnansweredQuiz(): boolean {
    if (!quiz || quiz.asked > 0 || quiz.chosen !== null) return false
    startQuiz(quiz.all)
    return true
}

function progress() {
    const q = quiz!
    const total = q.questions.length
    const c = quizCounter(q.at, q.first, total, q.chosen !== null)
    const bar = $("study-progress")?.firstElementChild as HTMLElement | null
    if (bar) bar.style.setProperty("--p", String(c.p))
    const count = $("study-count")
    if (count) count.textContent = c.text
    $("study-progress")?.classList.toggle("is-empty", !total)
}

const PROMPTS: Record<QuizKind, string> = {
    meaning: "What does it mean?",
    hanzi: "Which characters?",
    tones: "Which pinyin?",
    listen: "Which word did you hear?",
}

function draw() {
    const stage = $("study-stage")
    const q = quiz
    if (!stage || !q) return
    progress()
    if (!q.questions.length) return void ((stage.innerHTML = emptyHtml()), setEndFoot(emptyFootHtml()))
    if (q.at >= q.questions.length) return void ((stage.innerHTML = resultsHtml()), setEndFoot(resultsFootHtml()))
    const item = q.questions[q.at]!
    const c = item.card
    const answered = q.chosen !== null
    const big = item.kind === "hanzi" ? "" : item.kind === "listen" ? "" : `<div lang="zh-Hans" class="quiz-hanzi" ${sayable(c) ? sayAttrs(c.simp) : ""}>${esc(c.simp)}</div>`
    const prompt =
        item.kind === "hanzi"
            ? `<div class="quiz-meaning-prompt">${esc(meaningsOf(c).join("; "))}</div>`
            : item.kind === "listen"
              ? `<button type="button" class="quiz-listen" ${scopeAttrs(c.simp)} data-quiz="speak" aria-label="Hear it again">${speakerIcon}<span>Hear it again</span></button>`
              : big
    const hear =
        sayable(c) && item.kind !== "listen"
            ? `<button type="button" class="sc-speak quiz-hear" ${scopeAttrs(c.simp)} data-quiz="speak" title="Hear it (S)">${speakerIcon}<span>Hear it</span></button>`
            : ""
    const optionHtml = item.options
        .map((o, i) => {
            const cls = item.kind === "hanzi" || item.kind === "listen" ? " is-hanzi" : ""
            // characters, or pinyin with tones, are marked as such (screen
            // readers, glyph forms); a meaning is English
            const lang = cls ? ' lang="zh-Hans"' : item.kind === "tones" ? ' lang="zh-Latn-pinyin"' : ""
            return `<button type="button" class="quiz-option${cls}${answered ? optionState(i) + (goesOn(i) ? " goes-on" : "") : ""}" data-quiz="pick" data-i="${i}" ${answered ? answeredAttrs(i) : ""}><span class="quiz-key" aria-hidden="true">${i + 1}</span><span class="quiz-text"${lang}>${esc(o)}</span></button>`
        })
        .join("")
    stage.innerHTML = `<div class="quiz${answered ? " is-answered" : ""}">
        <div class="quiz-card" ${scopeAttrs(c.simp)}>
            ${hear}
            <p class="quiz-ask">${PROMPTS[item.kind]}</p>
            ${prompt}
            <div class="quiz-slot">
                <p class="quiz-solution${answered ? " is-shown" : ""}">${answered ? solutionHtml() : "&nbsp;"}</p>
                <p class="quiz-hint" aria-hidden="true">${item.kind === "listen" ? "Pick what you heard" : "Pick the answer below"}</p>
            </div>
        </div>
        <div class="quiz-options${item.kind === "hanzi" || item.kind === "listen" ? " is-hanzi" : ""}" role="group" aria-label="Answers">${optionHtml}</div>
        <p class="quiz-live" aria-live="polite">${answered ? esc(liveText()) : ""}</p>
    </div>`
    setFoot(NEXT_HTML, answered && nextShown())
    if (!answered && item.kind === "listen") sayWord(c.simp)
    if (answered) focusNext()
    requestAnimationFrame(markOverflow)
}
// When the question and its answers are taller than the stage (a very short
// window), the stage scrolls; overlay scrollbars (macOS, Firefox) don't show
// that, so the stage's foot fades out (a mask: nothing is drawn over the
// answers) while there is more below, and not once scrolled to the end.
function markOverflow() {
    const st = $("study-stage")
    if (!st) return
    st.classList.toggle("is-overflowing", st.scrollHeight - st.clientHeight - st.scrollTop > 2 && !!st.querySelector(".quiz"))
}
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("scroll", (e) => (e.target as HTMLElement)?.id === "study-stage" && markOverflow(), true)
    window.addEventListener("resize", () => requestAnimationFrame(markOverflow))
}

// ── The sheet's footer (#quiz-foot) ─────────────────────────────────────────
// The quiz's buttons sit in the study sheet's footer, where Cards has Again
// and Knew it: on a phone a thumb bar, always on screen (below the options
// they fell below the fold at the end of a round). During a question it
// holds Next, hidden until a wrong answer, so its height is there from the
// first question and the stage never resizes; Next fades in and out.
const NEXT_HTML = `<button type="button" class="btn btn-primary btn-cta quiz-next-btn" data-quiz="next" tabindex="-1">Next</button>`
const foot = () => $("quiz-foot")
function setFoot(html: string, next = false) {
    const f = foot()
    if (!f) return
    $("study-page")?.classList.remove("has-end") // an end's buttons only by setEndFoot
    if (f.innerHTML !== html) f.innerHTML = html
    showNext(next)
}
/** An end screen's buttons in the foot (a phone shows them there, the page
 *  on a wider screen: index.html END SCREENS), or none. Flashcards' end
 *  uses it too. */
export function setEndFoot(html: string) {
    setFoot(html)
    $("study-page")?.classList.toggle("has-end", !!html)
}
function showNext(on: boolean) {
    const f = foot()
    f?.classList.toggle("has-next", on)
    f?.querySelector(".quiz-next-btn")?.setAttribute("tabindex", on ? "0" : "-1")
    f?.querySelector(".quiz-next-btn")?.setAttribute("aria-hidden", String(!on))
}
function focusNext() {
    const f = foot()
    if (f?.classList.contains("has-next")) f.querySelector<HTMLElement>(".quiz-next-btn")?.focus({ preventScroll: true })
}

// ── The answered state, drawn into the question already on screen ───────────
// Choosing changes the elements in place (not a redraw), so the colours,
// marks, solution and Next button can transition from how they were.
const current = () => quiz!.questions[quiz!.at]!
function optionState(i: number): string {
    const item = current()
    if (i === item.answer) return " is-right"
    if (i === quiz!.chosen) return " is-wrong"
    return " is-other"
}
function solutionHtml(): string {
    const c = current().card
    const kind = current().kind
    return `${kind !== "meaning" && kind !== "tones" ? `<span lang="zh-Hans" class="quiz-sol-hanzi">${esc(c.simp)}</span> ` : ""}<span lang="zh-Latn-pinyin" class="quiz-sol-pinyin">${esc(readable(pinyinOf(c)))}</span> · ${esc(meaningsOf(c).slice(0, 2).join("; "))}`
}
/** Next shows after a wrong answer; a right one moves on by itself. */
const nextShown = () => quiz!.chosen !== current().answer
/** After a wrong answer the right one, now shown, is a way on too, as Next
 *  is: the answer you'd look at is where you'd tap. The others are done. */
const goesOn = (i: number) => nextShown() && i === current().answer
const answeredAttrs = (i: number) => (goesOn(i) ? `title="Next" aria-description="Goes on to the next question"` : `aria-disabled="true"`)

// Plain text: escaped where it goes into HTML, set as text in reveal().
const liveText = () => (quiz!.chosen === current().answer ? "Right." : `Not quite: ${current().options[current().answer]!}.`)
function reveal() {
    const root = $("study-stage")?.querySelector<HTMLElement>(".quiz")
    if (!root || root.classList.contains("is-answered")) return draw()
    root.classList.add("is-answered")
    progress() // the bar counts the answered question
    root.querySelectorAll<HTMLElement>(".quiz-option").forEach((b, i) => {
        b.classList.add(optionState(i).trim())
        if (goesOn(i)) {
            b.classList.add("goes-on")
            b.title = "Next"
            b.setAttribute("aria-description", "Goes on to the next question")
        } else b.setAttribute("aria-disabled", "true")
    })
    const sol = root.querySelector<HTMLElement>(".quiz-solution")
    if (sol) {
        sol.innerHTML = solutionHtml()
        sol.removeAttribute("aria-hidden")
        void sol.offsetWidth // start the transition from hidden
        sol.classList.add("is-shown")
    }
    showNext(nextShown())
    const live = root.querySelector<HTMLElement>(".quiz-live")
    if (live) live.textContent = liveText()
    if (nextShown()) focusNext()
}

function choose(i: number) {
    const q = quiz
    if (!q || q.chosen !== null || q.at >= q.questions.length) return
    const item = q.questions[q.at]!
    if (i < 0 || i >= item.options.length) return
    q.chosen = i
    // the keys line has been read by now: it fades out once the game is under way
    $("study-page")?.classList.add("keys-done")
    const right = i === item.answer
    if (!item.retry) {
        q.asked++
        if (right) q.right++
        q.marks.push(right)
        // Counts toward the schedule; a retry doesn't count twice.
        const card = findCard(itemId(item.card)) // in its direction
        if (card) recordAnswer(card, right ? "good" : "again")
    }
    if (!right) {
        q.missed.set(item.card.id, item.card)
        if (!item.retry) {
            const again = question(item.card, [item.kind], studyPool().filter(inUse))
            if (again) q.questions.push({ ...again, retry: true })
        }
    }
    playCue(right ? "known" : "again")
    // The pinyin shows now: say the word, if that's switched on.
    if (sayOnPinyin() && sayable(item.card) && item.kind !== "listen") sayWord(item.card.simp)
    reveal()
    // Right: on by itself, after time to take in the answer and its pinyin
    // (and hear it). Wrong: Next, or a tap, when ready.
    if (right) advanceTimer = setTimeout(next, QUIZ_NEXT_MS)
}

function next() {
    if (advanceTimer) clearTimeout(advanceTimer)
    advanceTimer = null
    const q = quiz
    if (!q || q.chosen === null) return
    q.at++
    q.chosen = null
    showNext(false) // fades out as the question slides out
    // The answered question slides out, then the next one slides in (.quiz's
    // entrance animation in index.html).
    const old = $("study-stage")?.querySelector<HTMLElement>(".quiz")
    if (!old || matchMedia("(prefers-reduced-motion: reduce)").matches) return draw()
    old.classList.add("is-leaving")
    leaveTimer = setTimeout(() => {
        leaveTimer = null
        if (quiz === q) draw()
    }, QUIZ_LEAVE_MS)
}
const QUIZ_LEAVE_MS = 160 // matches .quiz.is-leaving in index.html
const QUIZ_NEXT_MS = 2000 // after a right answer
let leaveTimer: ReturnType<typeof setTimeout> | null = null

function emptyHtml(): string {
    const visible = studyPool().filter(inUse).length
    return `<div class="study-end">
        <h3>${visible < 2 ? "A quiz needs at least two cards" : "Nothing due for a quiz"}</h3>
        <p>${visible < 2 ? "Add a few more cards to this collection." : "You've reviewed everything due today."}</p>
        ${endActs(emptyFootHtml())}
    </div>`
}
function emptyFootHtml(): string {
    const visible = studyPool().filter(inUse).length
    return `<button type="button" class="btn btn-secondary" onclick="window.closeStudy()">Done</button>
            ${visible >= 2 && !quiz?.all ? `<button type="button" class="btn btn-primary btn-cta" data-quiz="all">Quiz every word anyway</button>` : ""}`
}

/** A finished round (the approved "Quiz round finished" screen): the score
 *  as a ring that closes, the heading (the best round this week, when it
 *  is), how it compares with the round before (only when there is one),
 *  the right answers in a row it ended on, and the missed words as small
 *  cards to see again. Drawn once per round: a redraw shows the same. */
function resultsHtml(): string {
    const q = quiz!
    if (q.result) return q.result
    const missed = [...q.missed.values()]
    const cmp = q.practice ? { before: null, bestThisWeek: false } : keepRound(q.right, q.asked)
    let run = 0
    for (let i = q.marks.length - 1; i >= 0 && q.marks[i]; i--) run++
    const head = cmp.bestThisWeek ? "Your best round this week" : q.right === q.asked ? "Every one right" : `${q.right} of ${q.asked} right`
    const b = cmp.before
    const vs = !b ? "" : b.asked === q.asked
        ? q.right > b.right ? `, up from ${b.right} last time` : q.right < b.right ? `, down from ${b.right} last time` : ", the same as last time"
        : (() => { const now = Math.round((q.right / q.asked) * 100), was = Math.round((b.right / b.asked) * 100); return now > was ? `, up from ${was}% last time` : now < was ? `, down from ${was}% last time` : ", the same as last time" })()
    // the score is said once: in the heading, or first here when the heading says something else
    const tail = run >= 3 && run < q.asked ? ` <b>${run} in a row</b> at the end.` : ""
    const generic = head === `${q.right} of ${q.asked} right`
    const sub = generic ? (vs ? vs.slice(2, 3).toUpperCase() + vs.slice(3) + "." : "") + tail : `${q.right} of ${q.asked} right${vs}.${tail}`
    const n = missed.length
    const week = q.practice ? "" : weekSentence() // today's goal reached: this week's place in it, as Flashcards says
    q.result = `<div class="study-end is-quiz-end">
        ${endRing(q.asked ? q.right / q.asked : 0, `${q.right} of ${q.asked} right`, { n: q.right, of: `of ${q.asked}` })}
        <div class="end-head"><h3>${head}</h3>${sub.trim() ? `<p class="end-sub">${sub.trim()}</p>` : ""}${week ? `<p class="end-week-line">${week}</p>` : ""}</div>
        ${n ? `<section class="end-again" aria-labelledby="end-again-h">
            <h4 id="end-again-h">${countWord(n)} to see again</h4>
            <ul class="qe-words">${missed.map(missedRow).join("")}</ul>
            ${q.practice ? "" : `<p class="end-note">Next time, these will show up again.</p>`}
        </section>` : gainsChips(null)}
        ${endActs(resultsFootHtml())}
    </div>`
    return q.result
}
/** A missed word, as a small card: its characters, its pinyin over its meanings. */
const missedRow = (c: any) => `<li class="qe-word">
        <span class="qe-hanzi" lang="zh-Hans">${esc(c.simp)}</span>
        <span class="qe-text"><b lang="zh-Latn-pinyin">${esc(readable(c.customPinyin || c.pinyin || ""))}</b><span>${esc(cardFace(c).face.join("; ") || c.customEnglish || "")}</span></span>
    </li>`
/** After a round: practise the missed words now (practice, no schedule
 *  change), a new round, Done. */
const resultsFootHtml = () => {
    const n = quiz?.missed.size ?? 0
    return `${n ? `<button type="button" class="btn btn-secondary" data-quiz="missed">Practise ${n === 1 ? "this one" : `these ${n}`}</button>` : ""}
            <button type="button" class="btn btn-secondary" data-quiz="again">New round</button>
            <button type="button" class="btn btn-primary btn-cta" onclick="window.closeStudy()">Done</button>`
}

const speakerIcon = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>`

// ── Input ───────────────────────────────────────────────────────────────────

document.getElementById("study-page")?.addEventListener("click", (e) => {
    if (!quiz) return
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-quiz]")
    if (!b) return
    const what = b.dataset.quiz
    if (what === "pick") {
        const i = Number(b.dataset.i)
        // the right answer, shown after a wrong one: Next
        if (quiz.chosen !== null && quiz.at < quiz.questions.length && goesOn(i)) next()
        else choose(i)
    }
    else if (what === "next") next()
    else if (what === "speak") {
        const item = quiz.questions[quiz.at]
        if (item) sayWord(item.card.simp)
    } else if (what === "again") startQuiz(quiz.all)
    else if (what === "missed") {
        const cards = [...quiz.missed.values()]
        setPractising(true)
        setNextSession(cards)
        startQuiz(quiz.all)
    }
    else if (what === "all") startQuiz(true)
})

document.addEventListener("keydown", (e) => {
    if (!quiz || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return
    if (!app.studying) return
    // The first-time setup sheet is over the question: its keys are its own.
    if ($("quiz-setup")?.classList.contains("is-open")) return
    const item = quiz.questions[quiz.at]
    if (!item) return
    if (/^[1-9]$/.test(e.key)) {
        e.preventDefault()
        choose(Number(e.key) - 1)
    } else if ((e.key === "Enter" || e.key === " ") && quiz.chosen !== null && !(e.target as HTMLElement).closest("button")) {
        e.preventDefault()
        next()
    } else if (e.key === "s" || e.key === "S") {
        e.preventDefault()
        sayWord(item.card.simp)
    }
})

export { QUIZ_KINDS }
