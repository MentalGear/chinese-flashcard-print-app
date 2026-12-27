import { describe, expect, test } from "bun:test"
import table from "../kokoro-zh-v11.json"
import { phonemesFor, sandhi, tone3 } from "../kokoro-pinyin.ts"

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
        expect(phonemesFor("shuǐ guǒ".replace(" ", "\u200b"), t)).toBe(t.shui2! + t.guo3!)
        expect(phonemesFor("xiè xie", t)).toBe(t.xie4! + t.xie5!)
    })
    test("unspaced pinyin is split, backing off where needed", () => {
        expect(phonemesFor("xièxie", t)).toBe(t.xie4! + t.xie5!)
        // xi'an: the apostrophe splits; xian alone is one syllable
        expect(phonemesFor("xī'ān", t)).toBe(t.xi1! + t.an1!)
        expect(phonemesFor("xiān", t)).toBe(t.xian1!)
        // jìniàn (纪念): "jìn" leaves "iàn", which isn't a syllable, so ji + nian
        expect(phonemesFor("jìniàn", t)).toBe(t.ji4! + t.nian4!)
        // fāngàn is read as fāng + àn (方案), as pinyin's own rule has it
        expect(phonemesFor("fāngàn", t)).toBe(t.fang1! + t.an4!)
    })
    test("tones change as spoken, as Kokoro v1.1-zh learned them (misaki's sandhi)", () => {
        expect(sandhi(["ni3", "hao3"], "你好")).toEqual(["ni2", "hao3"])
        expect(sandhi(["zhan3", "lan3", "guan3"], "展览馆")).toEqual(["zhan2", "lan2", "guan3"])
        expect(sandhi(["bu4", "ke4", "qi5"], "不客气")).toEqual(["bu2", "ke4", "qi5"])
        expect(sandhi(["bu4", "hao3"], "不好")).toEqual(["bu4", "hao3"])
        expect(sandhi(["dui4", "bu5", "qi3"], "对不起")).toEqual(["dui4", "bu5", "qi3"])
        expect(sandhi(["yi1", "ge4"], "一个")).toEqual(["yi2", "ge4"])
        expect(sandhi(["yi1", "tian1"], "一天")).toEqual(["yi4", "tian1"])
        expect(sandhi(["di4", "yi1"], "第一")).toEqual(["di4", "yi1"])
        expect(sandhi(["kan4", "yi1", "kan4"], "看一看")).toEqual(["kan4", "yi5", "kan4"])
        expect(sandhi(["yi1"], "一")).toEqual(["yi1"])
        // another bu or yi isn't 不 or 一
        expect(sandhi(["yi1", "fu5"], "衣服")).toEqual(["yi1", "fu5"])
        // characters and syllables that don't line up: only the third tones
        expect(sandhi(["yi1", "ge4", "ren2"], "一人")).toEqual(["yi1", "ge4", "ren2"])
    })
    test("not pinyin: null, so nothing wrong is said", () => {
        expect(phonemesFor("hello", t)).toBeNull()
        expect(phonemesFor("", t)).toBeNull()
    })
})
