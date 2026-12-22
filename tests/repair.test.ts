import { expect, test } from "bun:test"
import { findCopiedEdits, restoreFromDictionary } from "../repair.ts"

const DICT: Record<string, string[]> = {
    水: ["water", "river", "liquid", "beverage"],
    茶: ["tea", "tea plant", "CL:杯[bēi]"],
    咖啡: ["coffee (loanword)", "CL:杯[bēi]"],
}
const defsOf = (c: any) => DICT[c.simp]
const shui = () => ({ simp: "水", pinyin: "shuǐ", english: "water; river; liquid; beverage", customPinyin: "", definitionOverrides: {} })

test("finds a card that got another card's pinyin and meanings, and restores it", () => {
    const water = shui()
    // What the bug saved on 茶: 水's pinyin, and 水's meanings over 茶's three.
    const tea = { simp: "茶", pinyin: "chá", customPinyin: "shuǐ", definitionOverrides: { 0: "water", 1: "river", 2: "liquid" }, selectedDefs: [0, 1, 2], english: "water; river; liquid", notes: "" }
    const found = findCopiedEdits([water, tea], defsOf)
    expect(found.map((f) => [f.card.simp, f.from.simp])).toEqual([["茶", "水"]])
    restoreFromDictionary(tea, water, defsOf(tea))
    expect(tea).toMatchObject({ customPinyin: "", definitionOverrides: {}, english: "tea; tea plant; CL:杯[bēi]" })
    expect("selectedDefs" in tea).toBe(false)
})

test("leaves a person's own edits alone", () => {
    const water = shui()
    // Own pinyin spelling, not another card's.
    const tea1 = { simp: "茶", pinyin: "chá", customPinyin: "chá (tea)", definitionOverrides: { 0: "water" } }
    // Another card's pinyin, but meanings that aren't that card's.
    const tea2 = { simp: "茶", pinyin: "chá", customPinyin: "shuǐ", definitionOverrides: { 0: "black tea" } }
    // Only the meaning matches; the pinyin is the card's own.
    const tea3 = { simp: "茶", pinyin: "chá", customPinyin: "", definitionOverrides: { 0: "water" } }
    expect(findCopiedEdits([water, tea1, tea2, tea3], defsOf)).toEqual([])
})

test("a note is cleared only when it is the other card's note", () => {
    const water = { ...shui(), notes: "水 note" }
    const a = { simp: "茶", pinyin: "chá", customPinyin: "shuǐ", definitionOverrides: { 0: "water" }, notes: "水 note" }
    const b = { simp: "咖啡", pinyin: "kā​fēi", customPinyin: "shuǐ", definitionOverrides: { 0: "water" }, notes: "my own note" }
    for (const { card, from } of findCopiedEdits([water, a, b], defsOf)) restoreFromDictionary(card, from, defsOf(card))
    expect(a.notes).toBe("")
    expect(b.notes).toBe("my own note")
})
