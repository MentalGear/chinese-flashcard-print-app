import { describe, expect, test } from "bun:test"
import { markTone, readable, sameReading, splitTone, syllables, toneVariants, withPinyinStyle } from "../pinyin.ts"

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
    test("pinyin is shown a syllable at a time, however it was written", () => {
        expect(readable("zǎo\u200bshang\u200bhǎo")).toBe("zǎo shang hǎo")
        expect(readable("zǎoshanghǎo")).toBe("zǎo shang hǎo")
        expect(readable("nǐhǎo")).toBe("nǐ hǎo")
        expect(readable("Zhōngguó")).toBe("Zhōng guó")
        expect(readable("zhuàngkuàng")).toBe("zhuàng kuàng")
        expect(readable("lǜsè")).toBe("lǜ sè")
    })
    test("splitting backs off, and a syllable has one tone mark at most", () => {
        expect(syllables("jìniàn")).toEqual(["jì", "niàn"]) // "jìn" would leave "iàn"
        expect(syllables("xīān")).toEqual(["xī", "ān"]) // not one syllable with two marks
        expect(syllables("xī'ān")).toEqual(["xī", "ān"])
        expect(syllables("xiān")).toEqual(["xiān"])
        expect(syllables("fāngàn")).toEqual(["fāng", "àn"]) // pinyin's own rule
    })
    test("what isn't pinyin stays as it is, punctuation kept", () => {
        expect(readable("kǎlā OK")).toBe("kǎ lā OK")
        expect(readable("yī bǎi, èr shí")).toBe("yī bǎi, èr shí")
        expect(readable("huār")).toBe("huār")
    })
    test("the same reading, spaced or not", () => {
        expect(sameReading("zǎoshanghǎo", "zǎo\u200bshang\u200bhǎo")).toBe(true)
        expect(sameReading("nǐhǎo", "nǐhào")).toBe(false)
    })
    test("By word (Settings): pinyin as the dictionary writes it, still the same reading", () => {
        expect(withPinyinStyle("words", () => readable("zǎo\u200bshang\u200bhǎo"))).toBe("zǎoshanghǎo")
        expect(withPinyinStyle("words", () => readable("nǐ hǎo"))).toBe("nǐ hǎo") // typed spaces stay
        expect(withPinyinStyle("words", () => sameReading("zǎoshanghǎo", "zǎo shang hǎo"))).toBe(true)
        expect(readable("zǎo\u200bshang\u200bhǎo")).toBe("zǎo shang hǎo") // and back
    })
})
