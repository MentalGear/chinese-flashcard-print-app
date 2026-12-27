import { describe, expect, test } from "bun:test"
import table from "../kokoro-zh-v1.json"
import { phonemesFor, tone3 } from "../kokoro-pinyin.ts"

const t = table as Record<string, string>

describe("kokoro: pinyin to phonemes", () => {
    test("tone marks become the table's keys", () => {
        expect(tone3("shuǐ")).toBe("shui3")
        expect(tone3("nǚ")).toBe("nv3")
        expect(tone3("lǜ")).toBe("lv4")
        expect(tone3("de")).toBe("de5")
        expect(tone3("Zhōng")).toBe("zhong1")
    })
    test("syllables separated by U+200B or spaces", () => {
        expect(phonemesFor("shuǐ", t)).toBe(t.shui3!)
        expect(phonemesFor("nǐ\u200bhǎo", t)).toBe(t.ni3! + t.hao3!)
        expect(phonemesFor("nǐ hǎo", t)).toBe(t.ni3! + t.hao3!)
    })
    test("unspaced pinyin is split, backing off where needed", () => {
        expect(phonemesFor("nǐhǎo", t)).toBe(t.ni3! + t.hao3!)
        // xi'an: the apostrophe splits; xian alone is one syllable
        expect(phonemesFor("xī'ān", t)).toBe(t.xi1! + t.an1!)
        expect(phonemesFor("xiān", t)).toBe(t.xian1!)
        // jìniàn (纪念): "jìn" leaves "iàn", which isn't a syllable, so ji + nian
        expect(phonemesFor("jìniàn", t)).toBe(t.ji4! + t.nian4!)
        // fāngàn is read as fāng + àn (方案), as pinyin's own rule has it
        expect(phonemesFor("fāngàn", t)).toBe(t.fang1! + t.an4!)
    })
    test("not pinyin: null, so nothing wrong is said", () => {
        expect(phonemesFor("hello", t)).toBeNull()
        expect(phonemesFor("", t)).toBeNull()
    })
})
