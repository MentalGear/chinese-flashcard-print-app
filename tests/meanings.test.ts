import { describe, expect, test } from "bun:test"
import { MAX_SHOWN, isMinorMeaning, shownMeanings, completedMeanings, measureWords } from "../meanings.ts"

describe("which meanings a card shows", () => {
    test("一: the main four, in order; notes about the word are left out", () => {
        const all = ["one", "1", "single", "a (article)", "as soon as", "entire", "whole", "all", "throughout", '"one" radical in Chinese characters (Kangxi radical 1)', "also pr. [yao1] for greater clarity when spelling out numbers digit by digit"]
        const { shown, hidden } = shownMeanings(all)
        expect(shown).toEqual(["one", "1", "single", "a (article)"])
        expect(hidden).toBe(7)
    })
    test("二: a dialect use is a note, even with room to spare", () => {
        expect(shownMeanings(["two", "2", "(Beijing dialect) stupid"])).toEqual({ shown: ["two", "2"], hidden: 1 })
    })
    test("a short entry shows whole", () => {
        expect(shownMeanings(["three", "3"])).toEqual({ shown: ["three", "3"], hidden: 0 })
    })
    test("only notes: the first ones show rather than nothing", () => {
        expect(shownMeanings(["surname Zhao"]).shown).toEqual(["surname Zhao"])
    })
    test("a meaning that merely contains a label word is not a note", () => {
        for (const m of ["radical (politics)", "a (article)", "to see", "variant", "see you again", "see you tomorrow", "(computing) to suspend (a process)", "(production) target", "(of sound) linger on faintly", "(Taiwan pr. [shēng]) able to bear", "(onom.) click"]) expect(isMinorMeaning(m)).toBe(false)
        for (const m of ["(Beijing dialect) stupid", "(slang) (Tw) to bullshit", "(Cantonese) to eat", "(old) to go", "variant of 為|为", "old variant of 才", "CL:個|个", "see 一下", "also written 一"]) expect(isMinorMeaning(m)).toBe(true)
    })
    test("never more than MAX_SHOWN", () => {
        const all = Array.from({ length: 12 }, (_, i) => `m${i}`)
        expect(shownMeanings(all).shown.length).toBe(MAX_SHOWN)
    })
})

test("a card's meanings are read one way, and prompts show only the main ones", async () => {
    const { parseMeanings, cardMainMeanings } = await import("../meanings.ts")
    expect(parseMeanings("to eat; food (...)")).toEqual({ list: ["to eat", "food"], more: true })
    expect(parseMeanings("")).toEqual({ list: [], more: false })
    // 一, as the quiz asked it: notes about the word stay out of the prompt
    const yi = { english: 'one; 1; single; a (article); as soon as; entire; whole; all; throughout; "one" radical in Chinese characters (Kangxi radical 1); also pr. [yāo] for greater clarity when spelling out numbers digit by digit' }
    const main = cardMainMeanings(yi)
    expect(main).toEqual(["one", "1", "single", "a (article)"])
    expect(main.some((m) => /radical|also pr\./.test(m))).toBe(false)
    // a card's own text wins over the dictionary's
    expect(cardMainMeanings({ english: "one", customEnglish: "uno; eins" })).toEqual(["uno", "eins"])
})

describe("the meanings a person chose, in their order", async () => {
    const { cardFace, composeMeanings, editorLines, newCardMeanings, chosenLines } = await import("../meanings.ts")
    const SHUI = ["water", "river", "liquid", "beverage", "additional charges or income", "(of clothes) classifier for number of washes"]
    const CAI = ["dish (type of food)", "vegetable", "cuisine", "CL:盤|盘[pán],道[dào]", "(coll.) (one's) type", "(of one's skills etc) weak", "poor"]
    test("水 added before choosing was kept: switching river off brings nothing else onto the face, and the own meaning shows", () => {
        // as search used to add it: the first five, the fifth behind the chip
        const legacy = { english: "water; river; liquid; beverage; additional charges or income (...)" }
        expect(cardFace(legacy).face).toEqual(["water", "river", "liquid", "beverage"])
        const { on, off } = editorLines(legacy, SHUI)
        expect(on).toEqual([0, 1, 2, 3])
        expect(off).toEqual([4, 5])
        // river off, beverage reworded, an own meaning added after it
        const card = { ...legacy, ...composeMeanings(SHUI, { 3: "a drink" }, [0, 2, 3, "tea/water at a restaurant"], [1]) }
        expect(cardFace(card).face).toEqual(["water", "liquid", "a drink", "tea/water at a restaurant"])
        // river, switched off, leaves the card; the others wait behind the chip
        expect(cardFace(card).rest).toEqual([SHUI[4]!, SHUI[5]!])
        expect(card.offDefs).toEqual([1])
    })
    test("own meanings share one order with the dictionary's, and it is kept", () => {
        const card = composeMeanings(SHUI, {}, ["my own first", 2, 0])
        expect(cardFace(card).face).toEqual(["my own first", "liquid", "water"])
        expect(editorLines(card, SHUI).on).toEqual(["my own first", 2, 0])
        expect(card.selectedDefs).toEqual([2, 0])
        expect(card.ownMeanings).toEqual(["my own first"])
    })
    test("the chip holds every meaning the face leaves out, in the dictionary's order", () => {
        const card = newCardMeanings(CAI)
        expect(cardFace(card).face).toEqual(["dish (type of food)", "vegetable", "cuisine", "(coll.) (one's) type"])
        const off = CAI.filter((_, i) => !card.meaningLines.includes(i))
        expect(cardFace(card).rest).toEqual(off.filter((m) => !m.startsWith("CL:"))) // (measure words: their own line)
        expect(cardFace(card).rest.some((m) => /CL:/.test(m))).toBe(false) // measure words have their own line
        expect(measureWords(card)).toEqual([{ word: "盘", pinyin: "pán" }, { word: "道", pinyin: "dào" }])
        // a ticked measure word still is not a meaning: the face is the same,
        // the chip leaves it out, and it stays on its own "Measure word" line
        const ticked = composeMeanings(CAI, {}, [...card.meaningLines, 3])
        expect(cardFace(ticked).face).toEqual(cardFace(card).face)
        expect(cardFace(ticked).rest).toEqual(off.filter((m) => !m.startsWith("CL:")))
        expect(measureWords(ticked)).toEqual(measureWords(card))
        // the editor still finds the stored line, notation and all
        expect(editorLines(ticked, CAI).on).toEqual([...card.meaningLines, 3])
    })
    test("a card stored with meanings left out gets them all behind its chip, its face as it was (一)", () => {
        const YI = ["one", "1", "single", "a (article)", "as soon as", "entire", "whole", "all", "throughout", '"one" radical in Chinese characters (Kangxi radical 1)', "also pr. [yāo] for greater clarity when spelling out numbers digit by digit"]
        // as stored before: the face, then only the minor ones, and "(...)"
        const old = { english: "one; 1; single; a (article); \"one\" radical in Chinese characters (Kangxi radical 1); also pr. [yāo] for greater clarity when spelling out numbers digit by digit (...)", meaningLines: [0, 1, 2, 3], selectedDefs: [0, 1, 2, 3], ownMeanings: [] }
        const fixed = { ...old, ...completedMeanings(old, YI)! }
        expect(cardFace(fixed).face).toEqual(["one", "1", "single", "a (article)"])
        expect(cardFace(fixed).rest).toEqual(YI.slice(4))
        expect(completedMeanings(fixed, YI)).toBeNull() // whole now: nothing more to mend
    })
    test("lines an older version left behind are not used", () => {
        const card = { ...composeMeanings(SHUI, {}, [2, 0]), selectedDefs: [0, 1] }
        expect(chosenLines(card)).toBeNull()
    })
})
