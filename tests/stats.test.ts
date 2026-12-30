import { beforeEach, expect, test } from "bun:test"

// review.ts reaches prefs.ts, which reads what index.html sets up before the
// app loads (window.__appearance). Outside a page, a stand-in.
const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { app } = await import("../state.ts")
const { answerCard, dueForecast, isStruggling, lapsesOf, recallNow } = await import("../review.ts")

const water = { id: "w", simp: "水", pinyin: "shuǐ" }
const tea = { id: "t", simp: "茶", pinyin: "chá" }
const at = (days: number) => new Date(Date.UTC(2026, 0, 1) + days * 864e5)
beforeEach(() => {
    app.memory = {}
})

test("a new word has no recall and isn't struggling", () => {
    expect(recallNow(water, at(0))).toBeNull()
    expect(isStruggling(water, at(0))).toBe(false)
})

test("just studied: recall near certain; long unseen: likely forgotten, so struggling", () => {
    answerCard(water, "good", at(0))
    expect(recallNow(water, at(0.001))!).toBeGreaterThan(0.95)
    expect(isStruggling(water, at(0.001))).toBe(false)
    expect(recallNow(water, at(400))!).toBeLessThan(0.6)
    expect(isStruggling(water, at(400))).toBe(true)
})

test("forgotten twice after learning: struggling, even right after a review", () => {
    let t = 0
    for (let i = 0; i < 4; i++) answerCard(water, "good", at((t += 3)))
    answerCard(water, "again", at((t += 20)))
    answerCard(water, "good", at((t += 0.01)))
    answerCard(water, "again", at((t += 5)))
    answerCard(water, "good", at((t += 0.01)))
    expect(lapsesOf(water)).toBeGreaterThanOrEqual(2)
    expect(isStruggling(water, at(t + 0.001))).toBe(true)
})

test("the forecast counts studied words due now, by tomorrow and within a week; new words are left out", () => {
    answerCard(water, "again", at(0)) // due again tomorrow (no steps of minutes)
    const teaDue = answerCard(tea, "easy", at(0)).getTime() // straight to review, days away
    const fresh = { id: "n", simp: "新", pinyin: "xīn" }
    // Three days before tea is due: water is due now, tea within the week.
    const f = dueForecast([water, tea, fresh], new Date(teaDue - 3 * 864e5))
    expect(f).toEqual({ dueNow: 1, tomorrow: 0, week: 1 })
    // A day before: tea is due by tomorrow too (by study day, not the hour).
    expect(dueForecast([water, tea, fresh], new Date(teaDue - 24 * 36e5))).toEqual({ dueNow: 1, tomorrow: 1, week: 1 })
})
