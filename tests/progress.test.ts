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
