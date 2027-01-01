import { beforeEach, expect, test } from "bun:test"

// The schedule's rules (SRS design, steps 1 and 2): one rated answer per word
// per study day (R1), Easy at first sight only (R2), days not minutes, and a
// study day that begins at 04:00.
const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { app } = await import("../state.ts")
const { answerCard, applyAnswer: recordAnswer, dueAt, dueDays, dueLabel, isDue, studyDay, answeredToday: ratedToday, stabilityOf } = await import("../review.ts")

const word = { id: "w", simp: "水", pinyin: "shuǐ" }
const local = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min)
beforeEach(() => {
    app.memory = {}
})

test("03:59 and 04:01 are different study days; 23:50 and 00:10 are one", () => {
    expect(studyDay(local(2026, 3, 5, 3, 59))).toBe(studyDay(local(2026, 3, 4, 12)))
    expect(studyDay(local(2026, 3, 5, 4, 1))).toBe(studyDay(local(2026, 3, 4, 12)) + 1)
    expect(studyDay(local(2026, 3, 4, 23, 50))).toBe(studyDay(local(2026, 3, 5, 0, 10)))
})

test("a word is never due again on the day it was answered, whatever the answer", () => {
    for (const a of ["again", "hard", "good"] as const) {
        app.memory = {}
        const t = local(2026, 3, 4, 9)
        answerCard(word, a, t)
        expect(isDue(word, local(2026, 3, 4, 23, 59))).toBe(false)
        expect(studyDay(dueAt(word, t))).toBeGreaterThan(studyDay(t))
    }
})

test("R1: answers after the first of the day move nothing (the cram case)", () => {
    // a mature word: reviewed over weeks
    let t = local(2026, 1, 1, 9)
    answerCard(word, "good", t)
    for (let i = 0; i < 6; i++) {
        t = new Date(dueAt(word, t).getTime() + 3600e3)
        answerCard(word, "good", t)
    }
    const review = new Date(dueAt(word, t).getTime() + 3600e3)
    recordAnswer(word, "good", review)
    const due = dueAt(word, review).getTime(), s = stabilityOf(word)
    expect(ratedToday(word, review)).toBe(true)
    // six fast passes in the next twelve minutes
    for (let i = 1; i <= 6; i++) recordAnswer(word, "easy", new Date(review.getTime() + i * 120e3))
    expect(dueAt(word, review).getTime()).toBe(due)
    expect(stabilityOf(word)).toBe(s)
})

test("R2: Easy counts as Good on a review, and stays Easy at first sight", () => {
    const t0 = local(2026, 3, 4, 9)
    recordAnswer(word, "easy", t0)
    const firstEasy = stabilityOf(word)
    app.memory = {}
    recordAnswer(word, "good", t0)
    expect(firstEasy).toBeGreaterThan(stabilityOf(word)) // first sight: Easy kept
    const t1 = new Date(dueAt(word, t0).getTime() + 3600e3)
    const asGood = structuredClone(app.memory)
    recordAnswer(word, "easy", t1)
    const easyThen = stabilityOf(word)
    app.memory = asGood
    recordAnswer(word, "good", t1)
    expect(easyThen).toBe(stabilityOf(word)) // a review: Easy is Good
})

test("two old lapses don't keep a word struggling once its memory holds 21 days again (F9)", async () => {
    const { isStruggling, isKnown } = await import("../review.ts")
    const now = new Date()
    app.memory["水|shuǐ"] = { at: 0, review: { due: new Date(now.getTime() + 150 * 864e5).toISOString(), stability: 200, difficulty: 5, elapsed_days: 10, scheduled_days: 160, reps: 12, lapses: 2, learning_steps: 0, state: 2, last_review: new Date(now.getTime() - 10 * 864e5).toISOString() } }
    expect(isStruggling(word, now)).toBe(false)
    expect(isKnown(word, now)).toBe(true)
})

// The list's Memory column (render.ts pickCells): one formatter for when a
// word is due, never negative.
test("dueLabel: due today (0 and overdue), due tomorrow, due in N days, not studied", () => {
    expect(dueLabel(0)).toBe("due today")
    expect(dueLabel(-3)).toBe("due today")
    expect(dueLabel(1)).toBe("due tomorrow")
    expect(dueLabel(2)).toBe("due in 2 days")
    expect(dueLabel(30)).toBe("due in 30 days")
    expect(dueLabel(null)).toBe("not studied")
})
test("dueDays counts calendar days, whatever the hour", () => {
    expect(dueDays(local(2026, 3, 6, 0, 5), local(2026, 3, 5, 23, 50))).toBe(1)
    expect(dueDays(local(2026, 3, 5, 8), local(2026, 3, 5, 23))).toBe(0)
    expect(dueDays(local(2026, 3, 2, 8), local(2026, 3, 5, 9))).toBe(-3)
    expect(dueDays(local(2026, 4, 4, 8), local(2026, 3, 5, 9))).toBe(30)
})
