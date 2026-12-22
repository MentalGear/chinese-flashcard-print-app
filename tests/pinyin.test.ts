import { describe, expect, test } from "bun:test"
import { markTone, readable, splitTone, toneVariants } from "../pinyin.ts"

describe("pinyin tones", () => {
    test("reads and places tone marks", () => {
        expect(splitTone("hǎo")).toEqual({ base: "hao", tone: 3 })
        expect(splitTone("xie")).toEqual({ base: "xie", tone: 5 })
        expect(splitTone("lǜ")).toEqual({ base: "lü", tone: 4 })
        expect(markTone("hao", 3)).toBe("hǎo")
        expect(markTone("gou", 3)).toBe("gǒu") // o of "ou"
        expect(markTone("xie", 4)).toBe("xiè") // e
        expect(markTone("dui", 4)).toBe("duì") // last vowel
        expect(markTone("lü", 4)).toBe("lǜ")
        expect(markTone("Zhong", 1)).toBe("Zhōng")
    })

    test("wrong answers keep the syllables and change the tones", () => {
        const answer = "nǐ\u200Bhǎo"
        const v = toneVariants(answer)
        expect(v).toHaveLength(3)
        expect(new Set(v).size).toBe(3)
        for (const x of v) {
            expect(x).not.toBe(readable(answer))
            expect(x.split(" ").map((s) => splitTone(s).base)).toEqual(["ni", "hao"])
        }
    })

    test("a single syllable gets its other tones", () => {
        const v = toneVariants("mā")
        expect(v.every((x) => splitTone(x).base === "ma" && splitTone(x).tone !== 1)).toBe(true)
    })
})
