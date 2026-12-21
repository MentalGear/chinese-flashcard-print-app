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

/**
 * The cards for one session: those due (most overdue first), then up to
 * NEW_PER_SESSION new ones in the collection's order. `all` ignores the
 * schedule and takes every card, shuffled.
 */
export function sessionCards(cards: any[], all = false, now = new Date()): any[] {
    const visible = cards.filter((c) => !c.hidden)
    if (all) return shuffle([...visible])
    const due = visible.filter((c) => isDue(c, now)).sort((a, b) => dueAt(a, now).getTime() - dueAt(b, now).getTime())
    const fresh = visible.filter(isNew).slice(0, NEW_PER_SESSION)
    return [...due, ...fresh]
}
export function countDue(cards: any[], now = new Date()) {
    const visible = cards.filter((c) => !c.hidden)
    return {
        due: visible.filter((c) => isDue(c, now)).length,
        fresh: Math.min(NEW_PER_SESSION, visible.filter(isNew).length),
    }
}
/** The earliest time any card in the list is due, for "next review" text. */
export function nextDue(cards: any[], now = new Date()): Date | null {
    const times = cards.filter((c) => !c.hidden && !isNew(c)).map((c) => dueAt(c, now).getTime())
    return times.length ? new Date(Math.min(...times)) : null
}

function shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
}

// ── Voice ───────────────────────────────────────────────────────────────────
// A voice that can really speak Chinese, or null. The speech API exists in
// every modern browser, but the installed voices are the device's: without a
// Chinese one it says nothing or reads hanzi in the wrong language.
let voicePending: Promise<SpeechSynthesisVoice | null> | null = null
const pickVoice = () => speechSynthesis.getVoices().find((v) => /^(zh|cmn)\b/i.test(v.lang)) ?? null
export function chineseVoice(): Promise<SpeechSynthesisVoice | null> {
    if (!("speechSynthesis" in window)) return Promise.resolve(null)
    if (voicePending) return voicePending
    const now = pickVoice()
    if (now || speechSynthesis.getVoices().length > 0) return (voicePending = Promise.resolve(now))
    // An empty list means "not loaded yet", not "none installed".
    const loading = new Promise<SpeechSynthesisVoice | null>((resolve) => {
        const done = (v: SpeechSynthesisVoice | null) => {
            clearTimeout(timer)
            speechSynthesis.removeEventListener("voiceschanged", onChange)
            resolve(v)
        }
        const onChange = () => done(pickVoice())
        const timer = setTimeout(() => done(null), 1500)
        speechSynthesis.addEventListener("voiceschanged", onChange)
    }).then((v) => {
        if (!v) voicePending = null // a slow list is no proof that none exists
        return v
    })
    voicePending = loading
    return loading
}
export async function speak(text: string) {
    const voice = await chineseVoice()
    if (!voice) return false
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = 0.85
    speechSynthesis.speak(u)
    return true
}
