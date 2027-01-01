// Spaced repetition for study mode: when each card is next due, by FSRS
// (ts-fsrs). Pure functions over cards; no DOM.
//
// Adapted from MentalGear/chinese-learning-app (src/lib/srs/engine.ts and
// src/lib/components/speech.ts), keeping its two hard-won rules:
//  - three answers, where "Got it" is FSRS Good, not Easy: with only three
//    choices it is the ordinary success, and Easy would inflate every interval;
//  - a review stamped in the future (a wrong device clock) is moved to now,
//    never clamped, or the card would freeze and silently never come back.
//
// Review state belongs to the word, not the card (memory.ts): every card of
// a word reads and writes the same progress, kept in app.memory.
import { currentLog, logAnswer } from "./reviewlog.ts"
import { createEmptyCard, FSRS, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs"
import { inUse } from "./pending-delete.ts"
import { wordKey } from "./memory.ts"
export { wordKey }
import { app, getMyCards } from "./state.ts"
import { saveState } from "./persist.ts"

export type Answer = "again" | "hard" | "good" | "easy"
const RATING: Record<Answer, Grade> = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy }

/** Thinking longer than this before the first tap (or the answer) counts as hard. */
export const HARD_AFTER_MS = 10000
/** Answering this fast without revealing anything counts as easy. */
export const EASY_WITHIN_MS = 4000

/**
 * The grade for "I knew it", read from how the card was answered rather than
 * asked for: `thinkMs` is the time from the card appearing to the first tap
 * that revealed something, or to the answer if nothing was revealed.
 */
export function gradeKnown(thinkMs: number, revealed: boolean): Answer {
    // (recordAnswer keeps Easy for a word's first sight only: R2)
    if (thinkMs >= HARD_AFTER_MS) return "hard"
    if (!revealed && thinkMs < EASY_WITHIN_MS) return "easy"
    return "good"
}

// Days, not minutes (SRS design F2, step 2): no learning steps of minutes,
// which a session that ends could never honour; the shortest interval is a
// day, and a word is due by study day (studyDay), not by the minute.
const fsrs = new FSRS(generatorParameters({ enable_fuzz: true, enable_short_term: false }))

/** The hour a study day begins: a late session (23:50 to 00:10) is one day,
 *  and a day's answers end when most people are asleep (as Anki does). */
export const DAY_STARTS_AT = 4
/** A study day's number: the local date of the moment DAY_STARTS_AT hours
 *  earlier, counted in days. Equal numbers, one study day. */
export function studyDay(d: Date): number {
    const shifted = new Date(d.getTime() - DAY_STARTS_AT * 3600e3)
    return Math.round(Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate()) / 864e5)
}

/** (Before the daily goal: how many new words one session brought in.) */
export const NEW_PER_SESSION = 15

// ── The daily goal (SRS design 3.2, D1–D3) ─────────────────────────────────
// One number, G words a day (default 20). At the study day's first look the
// day's set is fixed: the words due (each word once, across every
// collection), then new words for what is left, at most G/2. It never rises
// during the day. A word counts toward it once, at its first rated answer of
// the day, whichever mode and collection (the history in the review log, so
// another device's answers count too). New words come from this one budget
// wherever Study is opened, so five collections can't bring five times as many.
export const GOALS = [10, 20, 40, 60] as const
const GOAL_PREF = "cc-daily-goal"
const DAY_PREF = "cc-goal-day"
export function dailyGoal(): number {
    const v = Number(typeof localStorage !== "undefined" ? localStorage.getItem(GOAL_PREF) : 0)
    return (GOALS as readonly number[]).includes(v) ? v : 20
}
/** A new goal takes effect from the next study day (D2): today's set stays. */
export function setDailyGoal(g: number) {
    if (!(GOALS as readonly number[]).includes(g)) return
    try { localStorage.setItem(GOAL_PREF, String(g)) } catch (err) { console.warn("Daily goal not saved:", err) }
}
type DaySet = { day: number; target: number; newAllow: number; g: number }
/** The words rated today, across devices, and how many of them were new. */
export function ratedToday(now = new Date()): { words: Set<string>; fresh: Set<string> } {
    const today = studyDay(now), words = new Set<string>(), fresh = new Set<string>()
    for (const part of Object.values(currentLog())) for (const [sec, key, , f] of part.ans ?? []) {
        if (studyDay(new Date(sec * 1000)) !== today) continue
        const k = key.split("#")[0]! // a word, whichever direction
        words.add(k)
        if (f) fresh.add(k)
    }
    return { words, fresh }
}
/** Today's set: fixed at the day's first look, from the words due then. */
export function todaysSet(now = new Date()): DaySet {
    const day = studyDay(now)
    try {
        const v = JSON.parse(localStorage.getItem(DAY_PREF) || "null")
        // kept for the day; a rest day (nothing then) is looked at again while
        // nothing has been studied today: words added since can still be learned
        if (v && v.day === day && Number.isFinite(v.target) && Number.isFinite(v.newAllow) && (v.target > 0 || ratedToday(now).words.size)) return v
    } catch (err) { console.warn("Today's set unreadable, made again:", err) }
    const g = dailyGoal()
    const words = oneCardPerWord(allCards(), now)
    // before the cards are loaded there is nothing to fix the day on
    if (!words.length) return { day, g, newAllow: 0, target: 0 }
    const rated = ratedToday(now)
    // due as the day began: due now, or rated already today (it was due, or new, then)
    // each word once: due in a direction open to it (or answered today, not as a new word), else new
    const { due: dueItems, opened } = dirItems(words, now)
    const dueWords = new Set([...dueItems, ...opened].map((c) => wordKey(c)))
    for (const k of rated.words) if (!rated.fresh.has(k)) dueWords.add(k)
    const due = dueWords.size
    const fresh = words.filter((c) => isNew(c) || rated.fresh.has(wordKey(c))).length
    const newAllow = Math.min(Math.floor(g / 2), Math.max(0, g - due), fresh)
    const set = { day, g, newAllow, target: Math.min(g, due + newAllow) }
    try {
        localStorage.setItem(DAY_PREF, JSON.stringify(set))
        const past = JSON.parse(localStorage.getItem("cc-goal-days") || "{}")
        past[day] = set.target
        localStorage.setItem("cc-goal-days", JSON.stringify(past))
    } catch (err) { console.warn("Today's set not kept:", err) }
    return set
}
/** How the day stands: words counted, the set, whether it is done. */
export function goalToday(now = new Date()) {
    const set = todaysSet(now)
    const counted = Math.min(set.target, ratedToday(now).words.size)
    return { ...set, counted, done: set.target > 0 && counted >= set.target, rest: set.target === 0 }
}
/** New words still to be introduced today (the one budget, every collection). */
export function newLeft(now = new Date()): number {
    return Math.max(0, todaysSet(now).newAllow + extraNew(now) - ratedToday(now).fresh.size)
}
// Custom Study's "Learn more new words": today's budget raised, for today only.
const EXTRA_PREF = "cc-extra-new"
function extraNew(now: Date): number {
    try {
        const v = JSON.parse(localStorage.getItem(EXTRA_PREF) || "null")
        return v && v.day === studyDay(now) ? Number(v.n) || 0 : 0
    } catch { return 0 }
}
export function addExtraNew(n: number, now = new Date()) {
    try { localStorage.setItem(EXTRA_PREF, JSON.stringify({ day: studyDay(now), n: extraNew(now) + n })) } catch (err) { console.warn("Extra new words not kept:", err) }
}

// Stored form: the FSRS card with dates as ISO strings.
type StoredReview = Omit<Card, "due" | "last_review"> & { due: string; last_review?: string }

function toCard(stored: StoredReview | undefined, now: Date): Card {
    if (!stored || typeof stored !== "object" || !stored.due) return createEmptyCard(now)
    const card: Card = {
        ...stored,
        due: new Date(stored.due),
        last_review: stored.last_review ? new Date(stored.last_review) : undefined,
    } as Card
    if (isNaN(card.due.getTime())) return createEmptyCard(now)
    // Stamped ahead of now: keep what is known (stability, difficulty, reps),
    // move the anchor to now.
    const stamped = card.last_review ?? card.due
    if (stamped.getTime() > now.getTime()) return { ...card, last_review: now, due: now }
    return card
}
function toStored(card: Card): StoredReview {
    return {
        ...card,
        due: card.due.toISOString(),
        ...(card.last_review ? { last_review: card.last_review.toISOString() } : { last_review: undefined }),
    }
}

// ── Directions (SRS design 3.4, D5) ────────────────────────────────────────
// Reading (characters → sound and meaning), listening (sound → characters)
// and speaking (meaning → characters) are three memories, each with its own
// schedule: memory[word], memory[word#listen], memory[word#speak]. A study
// item is a card with its direction (`_dir`; none is reading). A direction
// opens once the one before it holds 21 days, in that order; which ones are
// practised is the learner's choice (Settings: what to practise).
export type Dir = "read" | "listen" | "speak"
export const dirOf = (c: any): Dir => (c?._dir === "listen" || c?._dir === "speak" ? c._dir : "read")
/** The memory key of the card's word in the card's direction. */
export const memKey = (c: any) => wordKey(c) + (dirOf(c) === "read" ? "" : `#${dirOf(c)}`)
export type Practise = "read" | "read-listen" | "all"
const PRACTISE_PREF = "cc-practise"
export function practise(): Practise {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(PRACTISE_PREF) : null
    return v === "read" || v === "all" ? v : "read-listen"
}
export function setPractise(v: Practise) {
    try { localStorage.setItem(PRACTISE_PREF, v) } catch (err) { console.warn("Practice setting not saved:", err) }
}
/** The directions open for a word: reading always; the next one once the
 *  one before holds KNOWN_STABILITY_DAYS, if it is practised. */
export function openDirs(c: any): Dir[] {
    const out: Dir[] = ["read"]
    const p = practise()
    const held = (d: Dir) => (Number(app.memory[wordKey(c) + (d === "read" ? "" : `#${d}`)]?.review?.stability) || 0) >= 21
    if (p !== "read" && held("read")) out.push("listen")
    if (p === "all" && out.includes("listen") && held("listen")) out.push("speak")
    return out
}
export const asDir = (c: any, d: Dir) => {
    if (d === "read") {
        if (!c?._dir) return c
        const { _dir, ...rest } = c
        return rest
    }
    return { ...c, _dir: d }
}

/** The progress of the card's word, in its direction (undefined: never studied). */
const progress = (c: any): StoredReview | undefined => app.memory[memKey(c)]?.review
export const isNew = (c: any) => !progress(c) || toCard(progress(c), new Date()).state === State.New
export function dueAt(c: any, now = new Date()): Date {
    return toCard(progress(c), now).due
}
/** Due: studied, and its due date's study day has come (any hour of it). */
export const isDue = (c: any, now = new Date()) => !isNew(c) && studyDay(dueAt(c, now)) <= studyDay(now)
/** Already given its one rated answer this study day (R1). */
export function answeredToday(c: any, now = new Date()): boolean {
    const last = progress(c)?.last_review
    return !!last && studyDay(new Date(last)) === studyDay(now)
}

/** Records an answer for the card's word; returns when it is due next.
 *  The change time (`at`) is stamped when saved (changes.ts). */
export function answerCard(c: any, answer: Answer, now = new Date()): Date {
    const k = memKey(c)
    const { card } = fsrs.next(toCard(progress(c), now), now, RATING[answer])
    app.memory[k] = { ...app.memory[k], review: toStored(card), at: app.memory[k]?.at ?? 0 }
    return card.due
}

// ── One memory per word ─────────────────────────────────────────────────────
// A word can be in several collections; its progress is one (memory.ts).
// Studying across collections asks each word once (studyPool).
/** Every card of every active (not archived) collection. */
export function allCards(): any[] {
    return Object.values(app.collections).flatMap((col: any) => col.cards)
}
/** One card per word (the one due soonest): a word's progress is shared by
 *  all its cards, so it is counted once. */
export function oneCardPerWord(cards: any[], now = new Date()): any[] {
    const best = new Map<string, any>()
    const rank = (c: any) => (isNew(c) ? Infinity : dueAt(c, now).getTime())
    for (const c of cards.filter(inUse)) {
        const k = wordKey(c)
        const had = best.get(k)
        if (!had || rank(c) < rank(had)) best.set(k, c)
    }
    return [...best.values()]
}
/** The cards Study and Quiz draw from, for app.studyScope. */
export function studyPool(scope = app.studyScope): any[] {
    return scope === "all" ? oneCardPerWord(allCards()) : getMyCards()
}
/** A card by id; "id#listen" is that card in the listening direction (a study item). */
export const findCard = (id: string) => {
    const [base, d] = String(id).split("#")
    // an archived collection, read and studied on its page, has its cards too
    const c = allCards().find((x) => x.id === base) ?? getMyCards().find((x) => x.id === base)
    return c && (d === "listen" || d === "speak") ? asDir(c, d) : c
}
/** A study item's id: the card's, with its direction. */
export const itemId = (c: any) => (dirOf(c) === "read" ? c.id : `${c.id}#${dirOf(c)}`)
/** An answer: the word's progress (every card of it shares it), saved. */
/**
 * Two rules keep practice from bending the schedule (SRS design F4, F5):
 *  R1: only a word's first answer of the study day moves its schedule; a
 *      retry, a second pass or "study all again" is practice, counted in the
 *      day's answers but not in the word's memory;
 *  R2: Easy only at first sight; a review answered fast is Good (a word just
 *      seen is fast because it was just seen).
 */
/** The rules alone, on the word's memory (no saving): returns whether the
 *  schedule moved, and the answer as counted. */
export function applyAnswer(card: any, answer: Answer, now = new Date()): { moved: boolean; answer: Answer } {
    if (answer === "easy" && !isNew(card)) answer = "good"
    if (answeredToday(card, now)) return { moved: false, answer }
    answerCard(card, answer, now)
    return { moved: true, answer }
}
/** Custom Study's "Practise freely": answers count in the day, not in the schedule. */
/** What a session's answers did (the end screens, end-screen.ts): each
 *  word answered, its memory (FSRS stability) before its first answer of
 *  the session and after its last; from these, the words learned better
 *  (it grew: they come back later), those to work on (it shrank) and those
 *  unchanged; and those that became known. Practice changes no schedule,
 *  so adds none. Each session or quiz round starts it afresh (resetGains). */
const gained = { from: new Map<string, number>(), to: new Map<string, number>(), known: new Set<string>() }
export const resetGains = () => (gained.from.clear(), gained.to.clear(), gained.known.clear())
export function gains() {
    let up = 0, down = 0, same = 0
    for (const [k, was] of gained.from) {
        const now = gained.to.get(k) ?? was
        if (now > was) up++
        else if (now < was) down++
        else same++
    }
    return { up, down, same, known: gained.known.size }
}
let practising = false
export const setPractising = (on: boolean) => (practising = on)
export const practisingNow = () => practising
// Custom Study's chosen words, taken by the next session (study or quiz).
let nextSession: any[] | null = null
export const setNextSession = (cards: any[] | null) => (nextSession = cards)
export function recordAnswer(card: any, answer: Answer, now = new Date()) {
    // to the second, as the history keeps it, so a replay gives the same progress
    now = new Date(Math.floor(now.getTime() / 1000) * 1000)
    // a new word is one never studied in any direction: opening listening isn't one
    const fresh = isNew(asDir(card, "read")) && dirOf(card) === "read"
    // practice: in the day's answers, never as a new word, never in the schedule
    if (practising) return void logAnswer(answer === "easy" && !isNew(card) ? "good" : answer, false, now)
    const before = { stability: stabilityOf(card), known: isKnown(card, now) }
    const r = applyAnswer(card, answer, now)
    // what the answer did for the word, for the session's end (gains)
    const k = card.simp + "|" + (card.pinyin ?? "")
    if (!gained.from.has(k)) gained.from.set(k, before.stability)
    gained.to.set(k, stabilityOf(card))
    if (!before.known && isKnown(card, now)) gained.known.add(k)
    if (r.moved) saveState()
    // the day's counts, and for a rated answer the history (reviewlog.ts)
    void logAnswer(r.answer, fresh, now, r.moved ? memKey(card) : undefined)
}

/**
 * The cards for one session: those due (most overdue first), then up to
 * NEW_PER_SESSION new ones in the collection's order. `all` ignores the
 * schedule and takes every card, shuffled.
 */
export function sessionCards(cards: any[], all = false, now = new Date()): any[] {
    if (nextSession) {
        const chosen = nextSession
        nextSession = null
        return chosen.filter(inUse)
    }
    const visible = cards.filter(inUse)
    if (all) return shuffle([...visible])
    const { due, opened } = dirItems(visible, now)
    const fresh = visible.filter(isNew).slice(0, newLeft(now))
    return [...due, ...opened, ...fresh]
}
/** Each word's item for today, in the directions open to it: one a day per
 *  word (a word answered today in one direction waits for tomorrow in the
 *  others). Due ones, most overdue first; then directions just opened. */
export function dirItems(cards: any[], now = new Date()): { due: any[]; opened: any[] } {
    const due: any[] = [], opened: any[] = []
    const seen = new Set<string>()
    for (const c of cards) {
        if (isNew(c) || seen.has(wordKey(c))) continue
        seen.add(wordKey(c))
        const dirs = openDirs(c).map((d) => asDir(c, d))
        if (dirs.some((x) => answeredToday(x, now))) continue
        const dueOnes = dirs.filter((x) => !isNew(x) && isDue(x, now)).sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
        if (dueOnes.length) due.push(dueOnes[0])
        else {
            const fresh = dirs.find((x) => dirOf(x) !== "read" && isNew(x))
            if (fresh) opened.push(fresh)
        }
    }
    due.sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
    return { due, opened }
}
/**
 * What there is to study in `cards`, the one count every screen shows:
 *  - toStudy: what a session would hold now (due, then new ones up to
 *    NEW_PER_SESSION), so the Study badge, the home strip, Progress and a
 *    collection's tile all say the number Study then brings;
 *  - due: of those, the words already studied (reviews);
 *  - dueToday: the same as due, now that a word is due by study day
 *    (kept for the screens that read it);
 *  - fresh: words never studied, however many (a session takes some).
 * Counting it twice, a different way on each screen, showed "3 due today"
 * on the home strip beside a Study badge of 8.
 */
export function studyOutlook(cards: any[], now = new Date()) {
    const visible = cards.filter(inUse)
    const items = dirItems(visible, now)
    const due = items.due.length + items.opened.length
    let fresh = 0
    for (const c of visible) if (isNew(c)) fresh++
    // by study day, all that is due today is due now: nothing "later today"
    const dueToday = due
    const freshInSession = Math.min(newLeft(now), fresh)
    return { toStudy: due + freshInSession, due, freshInSession, dueToday, fresh }
}
// ── How well a word is known ────────────────────────────────────────────────
/** How likely the word is recalled now (0 to 1); null if never studied. */
export function recallNow(c: any, now = new Date()): number | null {
    if (isNew(c)) return null
    return fsrs.get_retrievability(toCard(progress(c), now), now, false)
}
/** Days until recall drops to 90% (FSRS stability). */
export const stabilityOf = (c: any): number => Number(progress(c)?.stability) || 0
/** At this stability (days) a word counts as known: FSRS's (and Anki's)
 *  "mature". Recall right after any answer is near 100%, so recall alone
 *  called a word known after a single, even wrong, exposure. */
export const KNOWN_STABILITY_DAYS = 21
/** Known: studied, not struggling, and established (KNOWN_STABILITY_DAYS). */
export const isKnown = (c: any, now = new Date()): boolean => !isNew(c) && !isStruggling(c, now) && stabilityOf(c) >= KNOWN_STABILITY_DAYS
/** How established a word is, 0 to 1 (null: never studied): its stability
 *  on a log scale, full at KNOWN_STABILITY_DAYS, times the chance of recall
 *  now. Recall alone is about 1 right after any answer, so a bar of it was
 *  full after a word was got wrong; stability after a wrong answer is
 *  hours, after a first right one days. The recall factor drains a word
 *  left too long. */
export function memoryStrength(c: any, now = new Date()): number | null {
    const r = recallNow(c, now)
    if (r === null) return null
    const held = Math.min(1, Math.log1p(stabilityOf(c)) / Math.log1p(KNOWN_STABILITY_DAYS))
    return held * r
}
/** When the next studied word comes due after `now` (null: none). */
export function nextDueAfter(cards: any[], now = new Date()): Date | null {
    const times = cards.filter((c) => inUse(c) && !isNew(c)).map((c) => dueAt(c, now).getTime()).filter((t) => t > now.getTime())
    return times.length ? new Date(Math.min(...times)) : null
}
/** Times the word was forgotten after it had been learned. */
export const lapsesOf = (c: any): number => Number(progress(c)?.lapses) || 0
/** Below this chance of recall, a studied word counts as struggling. */
export const STRUGGLING_RECALL = 0.6
/** Struggling: studied, and forgotten twice or more while still weak, or likely forgotten now. */
export function isStruggling(c: any, now = new Date()): boolean {
    const r = recallNow(c, now)
    // two lapses mark a word only while it is still weak: once its memory
    // holds 21 days again, they are history (SRS design F9)
    return r !== null && ((lapsesOf(c) >= 2 && stabilityOf(c) < KNOWN_STABILITY_DAYS) || r < STRUGGLING_RECALL)
}
/** Words due now, by the end of tomorrow, and within the next 7 days. */
export function dueForecast(cards: any[], now = new Date()) {
    let dueNow = 0
    let tomorrow = 0
    let week = 0
    const today = studyDay(now)
    for (const c of cards.filter((x) => inUse(x) && !isNew(x))) {
        const d = studyDay(dueAt(c, now))
        if (d <= today) dueNow++
        else {
            if (d <= today + 1) tomorrow++
            if (d <= today + 7) week++
        }
    }
    return { dueNow, tomorrow, week }
}

/** The earliest time any card in the list is due, for "next review" text. */
export function nextDue(cards: any[], now = new Date()): Date | null {
    const times = cards.filter((c) => inUse(c) && !isNew(c)).map((c) => dueAt(c, now).getTime())
    return times.length ? new Date(Math.min(...times)) : null
}

function shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
}

// Speech lives in voice.ts.
export { chineseVoice, speak } from "./voice.ts"

/** Whole calendar days from today to `due` (0 today, negative overdue). */
export function dueDays(due: Date, now = new Date()): number {
    const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    return Math.round((startOfDay(due) - startOfDay(now)) / 86400000)
}
/** A word's next review as a list's Memory column says it, the one
 *  formatter for it: "due today" (today or overdue, never negative), "due
 *  tomorrow", "due in N days"; a word never studied, `null`: "not studied". */
export function dueLabel(days: number | null): string {
    if (days === null) return "not studied"
    return days <= 0 ? "due today" : days === 1 ? "due tomorrow" : `due in ${days} days`
}

/** When a review comes due, in words ("in 3 minutes", "tomorrow at 9:00"). */
export function whenText(d: Date): string {
    const now = new Date()
    const mins = Math.round((d.getTime() - now.getTime()) / 60000)
    if (mins <= 1) return "now"
    if (mins < 60) return `in ${mins} minutes`
    const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const days = Math.round((startOfDay(d) - startOfDay(now)) / 86400000)
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    if (days === 0) return `today at ${time}`
    if (days === 1) return "tomorrow"
    if (days < 7) return `on ${d.toLocaleDateString([], { weekday: "long" })}`
    return `on ${d.toLocaleDateString([], { day: "numeric", month: "short" })}`
}

/** Custom Study's choices, over `cards` (one per word): what each would bring. */
export function customChoices(cards: any[], now = new Date()) {
    const visible = oneCardPerWord(cards, now)
    const today = studyDay(now)
    const overdue = visible.filter((c) => !isNew(c) && studyDay(dueAt(c, now)) < today).sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
    const ahead = visible.filter((c) => !isNew(c) && !answeredToday(c, now) && studyDay(dueAt(c, now)) === today + 1)
    const fresh = visible.filter(isNew)
    return { more: fresh.slice(0, 5), overdue, ahead, free: shuffle([...visible]) }
}

/** A past study day's target, as it was fixed (undefined: not known here). */
export function targetOf(day: number): number | undefined {
    try {
        const v = JSON.parse(localStorage.getItem("cc-goal-days") || "{}")[day]
        return Number.isFinite(v) ? v : undefined
    } catch { return undefined }
}
