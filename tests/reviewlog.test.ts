import { expect, test } from "bun:test"
import { cleanPart, dayOf, isLogId, logId, mergePart } from "../reviewlog.ts"

test("a part merges by the larger count of each day and kind, in any order", () => {
    const a = { device: "dev1", month: "2026-12", days: { "01": [1, 0, 3, 0, 1], "02": [0, 0, 1, 0, 0] } } as any
    const b = { device: "dev1", month: "2026-12", days: { "01": [2, 0, 1, 0, 1], "03": [0, 1, 0, 0, 0] } } as any
    const ab = mergePart(a, b), ba = mergePart(b, a)
    expect(ab.days).toEqual({ "01": [2, 0, 3, 0, 1], "02": [0, 0, 1, 0, 0], "03": [0, 1, 0, 0, 0] })
    expect(ba.days).toEqual(ab.days)
    expect(mergePart(ab, ab).days).toEqual(ab.days) // merging again adds nothing
})

test("only parts in the app's own shape are taken, under their own id", () => {
    const ok = { device: "dev1", month: "2026-12", days: { "05": [1, 2, 3, 4, 5], x: [9], "06": "no" } }
    expect(cleanPart(ok, "log-dev1-2026-12")!.days).toEqual({ "05": [1, 2, 3, 4, 5] })
    expect(cleanPart(ok, "log-other-2026-12")).toBeNull() // id and content disagree
    expect(cleanPart({ device: "../x", month: "2026-12", days: {} })).toBeNull()
    expect(cleanPart({ device: "dev1", month: "2026-12", days: { "01": [-3, 1.7, "a"] } })!.days["01"]).toEqual([0, 1, 0, 0, 0])
})

test("ids and days", () => {
    expect(isLogId(logId("abc123", "2026-12"))).toBe(true)
    expect(isLogId("memory-a")).toBe(false)
    expect(dayOf(new Date(2026, 0, 9, 23, 30))).toEqual({ month: "2026-01", day: "09" })
})
