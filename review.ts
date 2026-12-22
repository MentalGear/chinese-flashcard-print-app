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
// A card's review state lives on the card itself (card.review), so backups,
// other windows and later sync carry it with the card.
import { createEmptyCard, FSRS, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs"
import { inUse, isPendingDelete } from "./pending-delete.ts"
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
    if (thinkMs >= HARD_AFTER_MS) return "hard"
    if (!revealed && thinkMs < EASY_WITHIN_MS) return "easy"
    return "good"
}

const fsrs = new FSRS(generatorParameters({ enable_fuzz: true }))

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

export const isNew = (c: any) => !c.review || toCard(c.review, new Date()).state === State.New
export function dueAt(c: any, now = new Date()): Date {
    return toCard(c.review, now).due
}
export const isDue = (c: any, now = new Date()) => !isNew(c) && dueAt(c, now).getTime() <= now.getTime()

/** Records an answer on the card; returns when it is due next. */
export function answerCard(c: any, answer: Answer, now = new Date()): Date {
    const { card } = fsrs.next(toCard(c.review, now), now, RATING[answer])
    c.review = toStored(card)
    return card.due
}

// ── One memory per word ─────────────────────────────────────────────────────
// A word can be in several collections. What you remember is the word, not
// the copy: an answer updates every copy (recordAnswer), and studying across
// collections asks each word once, by its most due copy (studyPool).
export const wordKey = (c: any) => `${c.simp}|${c.pinyin}`
/** Every card of every active (not archived) collection. */
export function allCards(): any[] {
    return Object.values(app.collections).flatMap((col: any) => col.cards)
}
function oneCardPerWord(cards: any[], now = new Date()): any[] {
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
/** An answer, saved on every copy of the word. */
export function recordAnswer(card: any, answer: Answer, now = new Date()) {
    const key = wordKey(card)
    for (const [, col] of Object.entries(app.collections) as [string, any][]) {
        let touched = false
        for (const c of col.cards) {
            if (c === card || (wordKey(c) === key && !isPendingDelete(c.id))) {
                answerCard(c, answer, now)
                touched = true
            }
        }
        if (touched) col.lastModified = Date.now()
    }
    saveState()
}

/**
 * The cards for one session: those due (most overdue first), then up to
 * NEW_PER_SESSION new ones in the collection's order. `all` ignores the
 * schedule and takes every card, shuffled.
 */
export function sessionCards(cards: any[], all = false, now = new Date()): any[] {
    const visible = cards.filter(inUse)
    if (all) return shuffle([...visible])
    const due = visible.filter((c) => isDue(c, now)).sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
    const fresh = visible.filter(isNew).slice(0, NEW_PER_SESSION)
    return [...due, ...fresh]
}
export function countDue(cards: any[], now = new Date()) {
    const visible = cards.filter(inUse)
    return {
        due: visible.filter((c) => isDue(c, now)).length,
        fresh: Math.min(NEW_PER_SESSION, visible.filter(isNew).length),
    }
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
