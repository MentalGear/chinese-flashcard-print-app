import { expect, test } from "bun:test"
import raw from "chinese-lexicon/dictionary"
import { getStatistics } from "chinese-lexicon/statistics"
import { lookup, makeDict, pickEntry, pool, search } from "../dictionary-core.ts"
import { parseMeanings } from "../meanings.ts"

// The dictionary as its worker builds it (dictionary-worker.ts).
const dict = makeDict(raw as any[], (e) => getStatistics(e) as any)

test("entries sharing characters and reading are all found, in order", () => {
    const yao = lookup(dict, "药", "yào")
    expect(yao.length).toBe(2)
    expect(yao.some((e) => e.definitions[0] === "medicine")).toBe(true)
    expect(lookup(dict, "水", "shuǐ")[0]!.simp).toBe("水")
    expect(lookup(dict, "不是一个词", "bù")).toEqual([])
}, 60000)

test("search: HSK words in characters, best first, one level when asked", () => {
    const water = search(dict, "water", "all", 60)
    expect(water[0]!.simp).toBe("水")
    expect(water.every((e) => (!e.hsk || e.hsk <= 6) && !/[a-z]/i.test(e.simp))).toBe(true)
    expect(search(dict, "water", 1, 60).every((e) => e.hsk === 1)).toBe(true)
    expect(search(dict, "  ", "all", 60)).toEqual([])
    // special characters are matched as text
    expect(() => search(dict, "(a", "all", 10)).not.toThrow()
}, 60000)

test("quiz pool: same length, same level, never the word itself", () => {
    const p = pool(dict, "朋友", 1, 30)
    expect(p.length).toBeGreaterThan(0)
    expect(p.every((e) => e.simp.length === 2 && e.simp !== "朋友" && e.hsk === 1)).toBe(true)
}, 60000)

test("a card's own entry, among those sharing its spelling", () => {
    const card = (simp: string, pinyin: string, english: string) => pickEntry(lookup(dict, simp, pinyin), parseMeanings(english).list)
    expect(card("药", "yào", "medicine; drug; substance used for a specific purpose (e.g. poisoning, explosion, fermenting); CL:種|种[zhǒng],服[fù],味[wèi]; to poison")!.definitions[0]).toBe("medicine")
    expect(card("家", "jiā", "home; family; (polite) my (sister, uncle etc); classifier for families or businesses; refers to the philosophical schools of pre-Han China (...)")!.definitions[0]).toBe("home")
    // one entry: that one, whatever the card shows
    expect(card("水", "shuǐ", "anything")!.simp).toBe("水")
}, 60000)

test("HSK levels are the official word lists, not a word's hardest character", () => {
    const level = (w: string) => search(dict, w, "all", 5).find((e) => e.simp === w)?.hsk
    for (const w of ["生菜", "小菜儿", "小二", "茶会"]) expect(level(w)).toBeUndefined()
    expect(level("菜")).toBe(1)
    expect(level("服务员")).toBe(2)
    // the filter follows the same rule
    expect(search(dict, "lettuce", 1, 60).some((e) => e.simp === "生菜")).toBe(false)
}, 60000)

test("search ranks the everyday word first; variants after the word", () => {
    const first = (q: string) => search(dict, q, "all", 10).map((e) => e.simp)
    expect(first("delicious")[0]).toBe("好吃")
    expect(first("how much")[0]).toBe("多少")
    expect(first("waiter")[0]).toBe("服务员")
    expect(first("cai")[0]).toBe("菜")
    const small = first("xiaocai")
    if (small.includes("小菜儿")) expect(small.indexOf("小菜")).toBeLessThan(small.indexOf("小菜儿"))
}, 60000)

test("search: pinyin however it is typed; English words one by one", () => {
    for (const q of ["dian cai", "diancai", "dian3 cai4", "diǎn cài", "Dian Cai"]) expect(search(dict, q, "all", 5)[0]?.simp).toBe("点菜")
    expect(search(dict, "nǐ hǎo", "all", 5)[0]?.simp).toBe("你好")
    // Every word in one meaning, not only as a phrase.
    expect(search(dict, "order dishes", "all", 5)[0]?.simp).toBe("点菜")
    expect(search(dict, "order food", "all", 5).map((e) => e.simp)).toContain("点")
    // One word as before.
    expect(search(dict, "water", "all", 5)[0]?.simp).toBe("水")
}, 60000)
