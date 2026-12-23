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
