import { expect, test } from "bun:test"
import { TOPICS } from "../topics.ts"

// topics.ts is generated from the dictionary (scripts/make-topics.ts); this
// checks what it gives the app.
test("every topic has its words, each once, with text and a level", () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length)
    for (const t of TOPICS) {
        expect(t.cards.length).toBeGreaterThanOrEqual(12)
        expect(new Set(t.cards.map((c) => c.simp + "|" + c.pinyin)).size).toBe(t.cards.length)
        for (const c of t.cards) {
            expect(c.english.length).toBeGreaterThan(0)
            expect(c.pinyin.length).toBeGreaterThan(0)
            expect(c.hsk).toBeGreaterThan(0)
            if (c.selectedDefs) expect(c.selectedDefs.length).toBeGreaterThan(0)
        }
    }
})
test("words with several readings have the one the scene needs", () => {
    const word = (simp: string) => TOPICS.flatMap((t) => t.cards).find((c) => c.simp === simp)!
    expect(word("药").english.startsWith("medicine")).toBe(true)
    expect(word("家").english.startsWith("home")).toBe(true)
    expect(word("听").pinyin).toBe("tīng")
    expect(word("便宜").english.startsWith("cheap")).toBe(true)
    expect(word("等").english.startsWith("to wait")).toBe(true)
    expect(word("累").english.startsWith("tired")).toBe(true)
})
