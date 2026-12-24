import { expect, test } from "bun:test"

// progress.ts reaches prefs.ts, which reads what index.html sets up before
// the app loads (window.__appearance). Outside a page, a stand-in.
const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { streak } = await import("../progress.ts")

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const day = (today: Date, back: number) => key(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back))
const studied = (today: Date, ...back: number[]) => new Map(back.map((b) => [day(today, b), [0, 0, 1, 0, 0] as any]))

test("a streak counts days in a row, ending today or yesterday", () => {
    const today = new Date(2026, 2, 10, 15)
    expect(streak(studied(today, 0, 1, 2), today)).toBe(3)
    expect(streak(studied(today, 1, 2), today)).toBe(2) // not yet today: still counts
    expect(streak(studied(today, 0, 2, 3), today)).toBe(1) // a gap ends it
    expect(streak(studied(today, 2, 3), today)).toBe(0) // nothing yesterday or today
    expect(streak(studied(new Date(2026, 2, 1, 9), 0, 1, 2), new Date(2026, 2, 1, 9))).toBe(3) // across a month's end
})

test("words by strength and what to study: one rule for every place that shows them", async () => {
    const { strengthOf } = await import("../progress.ts")
    const { answerCard, studyOutlook, sessionCards, NEW_PER_SESSION } = await import("../review.ts")
    const day = (d: number) => new Date(2026, 11, d, 12)
    const fresh = { id: "a", simp: "一", pinyin: "yī" }
    // answered as the app does (progress is kept per word)
    const soon = { id: "b", simp: "二", pinyin: "èr" }
    answerCard(soon, "good", day(1)) // a first answer: due again within days
    const later = { id: "c", simp: "三", pinyin: "sān" }
    answerCard(later, "easy", day(20))
    answerCard(later, "easy", day(21)) // due weeks after the 21st
    const now = day(22)
    const o = studyOutlook([fresh, soon, later], now)
    expect(o.dueToday).toBe(1) // only 二, overdue
    expect(o.due).toBe(1)
    expect(o.fresh).toBe(1) // 一, never studied
    // toStudy is what Study brings: the badge, the home strip, Progress and a tile agree
    expect(o.toStudy).toBe(sessionCards([fresh, soon, later], false, now).length)
    const many = Array.from({ length: NEW_PER_SESSION + 5 }, (_, i) => ({ id: `n${i}`, simp: `字${i}`, pinyin: "zì" }))
    const m = studyOutlook([...many, soon], now)
    expect(m.fresh).toBe(NEW_PER_SESSION + 5) // "new" counts every never-studied word
    expect(m.toStudy).toBe(sessionCards([...many, soon], false, now).length) // the session takes NEW_PER_SESSION of them
    const s = strengthOf([fresh, soon, later], now)
    expect(s.fresh).toBe(1)
    expect(s.known + s.learning + s.struggling).toBe(2)
})

test("known means established: one answer, even right, makes a word learning, not known", async () => {
    const { strengthOf } = await import("../progress.ts")
    const { answerCard, recallNow, stabilityOf, KNOWN_STABILITY_DAYS } = await import("../review.ts")
    const now = new Date(2026, 5, 1, 12)
    const once = { id: "x", simp: "四", pinyin: "sì" }
    answerCard(once, "again", now)
    const right = { id: "y", simp: "五", pinyin: "wǔ" }
    answerCard(right, "good", now)
    const soon = new Date(now.getTime() + 60_000)
    // right after an answer recall reads high: it was what made these "known"
    expect(recallNow(right, soon)!).toBeGreaterThan(0.85)
    expect(strengthOf([once, right], soon)).toMatchObject({ known: 0, learning: 2 })
    // answered well over weeks, stability passes the mature line: known
    const old = { id: "z", simp: "六", pinyin: "liù" }
    let t = new Date(2026, 0, 1, 12)
    for (let i = 0; i < 6 && stabilityOf(old) < KNOWN_STABILITY_DAYS; i++) {
        const due = answerCard(old, "good", t)
        t = due
    }
    expect(stabilityOf(old)).toBeGreaterThanOrEqual(KNOWN_STABILITY_DAYS)
    expect(strengthOf([old], t).known).toBe(1)
})

test("the memory bar: low after a wrong answer, fuller as a word holds, full only when known", async () => {
    const { answerCard, memoryStrength, recallNow, isKnown } = await import("../review.ts")
    // Words of its own: progress is kept per word, shared by every test here.
    const t0 = new Date("2026-03-01T10:00:00Z")
    const wrong: any = { id: "w", simp: "测一", pinyin: "cè yī" }
    answerCard(wrong, "again", t0)
    const right: any = { id: "r", simp: "测二", pinyin: "cè èr" }
    answerCard(right, "good", t0)
    // Recall right after either answer is near certain: it can't tell them apart.
    expect(recallNow(wrong, t0)!).toBeGreaterThan(0.95)
    expect(memoryStrength(wrong, t0)!).toBeLessThan(0.25)
    expect(memoryStrength(right, t0)!).toBeGreaterThan(memoryStrength(wrong, t0)!)
    expect(memoryStrength(right, t0)!).toBeLessThan(1)
    // Answered right over weeks: known, and the bar full (or nearly, by recall).
    const known: any = { id: "k", simp: "测三", pinyin: "cè sān" }
    let at = t0
    for (let i = 0; i < 6; i++) {
        const due = answerCard(known, "easy", at)
        at = due
    }
    expect(isKnown(known, at)).toBe(true)
    expect(memoryStrength(known, at)!).toBeGreaterThan(0.85)
    expect(memoryStrength({ id: "n", simp: "测四", pinyin: "cè sì" }, t0)).toBeNull()
})
