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
import { logAnswer } from "./reviewlog.ts"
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

/** How many never-studied cards one session brings in, besides those due. */
export const NEW_PER_SESSION = 15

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

/** The word's progress (undefined: never studied). */
const progress = (c: any): StoredReview | undefined => app.memory[wordKey(c)]?.review
export const isNew = (c: any) => !progress(c) || toCard(progress(c), new Date()).state === State.New
export function dueAt(c: any, now = new Date()): Date {
    return toCard(progress(c), now).due
}
/** Due: studied, and its due date's study day has come (any hour of it). */
export const isDue = (c: any, now = new Date()) => !isNew(c) && studyDay(dueAt(c, now)) <= studyDay(now)
/** Already given its one rated answer this study day (R1). */
export function ratedToday(c: any, now = new Date()): boolean {
    const last = progress(c)?.last_review
    return !!last && studyDay(new Date(last)) === studyDay(now)
}

/** Records an answer for the card's word; returns when it is due next.
 *  The change time (`at`) is stamped when saved (changes.ts). */
export function answerCard(c: any, answer: Answer, now = new Date()): Date {
    const k = wordKey(c)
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
export const findCard = (id: string) => allCards().find((c) => c.id === id)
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
    if (ratedToday(card, now)) return { moved: false, answer }
    answerCard(card, answer, now)
    return { moved: true, answer }
}
/** Custom Study's "Practise freely": answers count in the day, not in the schedule. */
let practising = false
export const setPractising = (on: boolean) => (practising = on)
// Custom Study's chosen words, taken by the next session (study or quiz).
let nextSession: any[] | null = null
export const setNextSession = (cards: any[] | null) => (nextSession = cards)
export function recordAnswer(card: any, answer: Answer, now = new Date()) {
    const fresh = isNew(card)
    if (practising) return void logAnswer(answer === "easy" && !fresh ? "good" : answer, fresh, now)
    const r = applyAnswer(card, answer, now)
    if (r.moved) saveState()
    void logAnswer(r.answer, fresh, now) // the day's counts (reviewlog.ts)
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
    const due = visible.filter((c) => isDue(c, now)).sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
    const fresh = visible.filter(isNew).slice(0, NEW_PER_SESSION)
    return [...due, ...fresh]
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
    let due = 0
    let fresh = 0
    for (const c of visible) {
        if (isNew(c)) {
            fresh++
            continue
        }
        if (isDue(c, now)) due++
    }
    // by study day, all that is due today is due now: nothing "later today"
    const dueToday = due
    const freshInSession = Math.min(NEW_PER_SESSION, fresh)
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
/** Struggling: studied, and forgotten twice or more, or likely forgotten now. */
export function isStruggling(c: any, now = new Date()): boolean {
    const r = recallNow(c, now)
    return r !== null && (lapsesOf(c) >= 2 || r < STRUGGLING_RECALL)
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
    const ahead = visible.filter((c) => !isNew(c) && studyDay(dueAt(c, now)) === today + 1)
    const fresh = visible.filter(isNew)
    return { more: fresh.slice(0, 5), overdue, ahead, free: shuffle([...visible]) }
}
