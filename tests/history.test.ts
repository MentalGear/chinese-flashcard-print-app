import { beforeEach, expect, test } from "bun:test"

// The schedule rebuilt from the history (SRS design step 10, F7): two
// devices' answers to one word both count, whichever arrives first.
const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { app } = await import("../state.ts")
const { replay, historyByWord } = await import("../history.ts")
const { mergePart, unionEntries, cleanPart } = await import("../reviewlog.ts")
const { stabilityOf, lapsesOf } = await import("../review.ts")

const W = "水|shuǐ"
const sec = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
beforeEach(() => {
    app.memory = {}
})

test("parts merge by union: the same answer once, both devices' answers kept, in time order", () => {
    const phone = cleanPart({ device: "phone1", month: "2026-03", days: {}, ans: [[sec("2026-03-10T09:00:00"), W, 0, 0]] }, "log-phone1-2026-03")!
    const again = cleanPart({ device: "phone1", month: "2026-03", days: {}, ans: [[sec("2026-03-10T09:00:00"), W, 0, 0], [sec("2026-03-12T09:00:00"), W, 2, 0]] }, "log-phone1-2026-03")!
    expect(mergePart(phone, again).ans!.length).toBe(2)
    expect(mergePart(again, phone)).toEqual(mergePart(phone, again))
    expect(unionEntries(phone.ans, phone.ans).length).toBe(1)
})

test("a lapse on one device and a pass on the other: both count, in either order (F7)", () => {
    // learned over weeks, then: phone (offline) forgets it at 09:00, laptop gets it right at 09:05 the next day
    const learn: [number, string, number, 0 | 1][] = [[sec("2026-01-01T09:00:00"), W, 2, 1], [sec("2026-01-04T09:00:00"), W, 2, 0], [sec("2026-01-15T09:00:00"), W, 2, 0], [sec("2026-02-20T09:00:00"), W, 2, 0]]
    const phone = { device: "phone1", month: "2026-05", days: {}, ans: [[sec("2026-05-01T09:00:00"), W, 0, 0]] as any }
    const laptop = { device: "lap001", month: "2026-05", days: {}, ans: [[sec("2026-05-02T09:05:00"), W, 2, 0]] as any }
    const base = { device: "phone1", month: "2026-01", days: {}, ans: learn as any }
    const a = historyByWord({ x: base, y: phone, z: laptop } as any).get(W)!
    const b = historyByWord({ z: laptop, y: phone, x: base } as any).get(W)!
    const ra = replay(a), rb = replay(b)
    expect(ra).toEqual(rb)
    app.memory[W] = { review: ra, at: 0 }
    expect(lapsesOf({ simp: "水", pinyin: "shuǐ" })).toBe(1)
    expect(stabilityOf({ simp: "水", pinyin: "shuǐ" })).toBeLessThan(30)
})

test("a word studied before the history began is left as it is", () => {
    expect(replay([[sec("2026-05-01T09:00:00"), W, 2, 0]])).toBeNull()
})
