import { expect, test } from "bun:test"
import { SHARDS, cleanMemory, dropHidden, keepOwn, liftReviews, mergeMemory, restoreOwn, shardOf, shards, wordKey } from "../memory.ts"
import { mergeIncoming } from "../merge.ts"
import { normalizeState } from "../storage.ts"

const col = (cards: any[]) => ({ id: "c1", cards, lastModified: 1, deleted: {} }) as any

test("progress kept on cards moves to the word; the newer copy wins", () => {
    const a = { id: "a", simp: "水", pinyin: "shuǐ", review: { reps: 1 }, reviewUpdatedAt: 100 }
    const b = { id: "b", simp: "水", pinyin: "shuǐ", review: { reps: 3 }, reviewUpdatedAt: 300 }
    const c = { id: "c", simp: "茶", pinyin: "chá", review: { reps: 2 }, updatedAt: 50 }
    const memory = cleanMemory({})
    expect(liftReviews([col([a, c]), col([b])], memory)).toBe(3)
    expect(memory["水|shuǐ"]).toEqual({ review: { reps: 3 }, at: 300 })
    expect(memory["茶|chá"]).toEqual({ review: { reps: 2 }, at: 50 }) // no review time: the card's
    for (const card of [a, b, c]) expect("review" in card || "reviewUpdatedAt" in card).toBe(false)
})

test("a word is its characters and dictionary reading, whatever the card shows", () => {
    expect(wordKey({ simp: "水", pinyin: "shuǐ", customPinyin: "shui3" } as any)).toBe("水|shuǐ")
})

test("merging: per word the later study wins; a tie is the same on both sides", () => {
    const mine = { "水|shuǐ": { review: { reps: 1 }, at: 100 }, "茶|chá": { review: { reps: 5 }, at: 900 } }
    const theirs = { "水|shuǐ": { review: { reps: 2 }, at: 200 }, "茶|chá": { review: { reps: 4 }, at: 100 }, "一|yī": { review: { reps: 1 }, at: 10 } }
    const { memory, changed } = mergeMemory(mine, theirs)
    expect(memory["水|shuǐ"]!.review).toEqual({ reps: 2 })
    expect(memory["茶|chá"]!.review).toEqual({ reps: 5 })
    expect(memory["一|yī"]!.review).toEqual({ reps: 1 })
    expect(changed).toBe(2)
    const x = { k: { review: { reps: 1 }, at: 5 } }
    const y = { k: { review: { reps: 2 }, at: 5 } }
    expect(mergeMemory(x, y).memory.k).toEqual(mergeMemory(y, x).memory.k)
    expect(mergeMemory(x, { k: { review: { reps: 1 }, at: 5 } }).changed).toBe(0) // the same: no change
})

test("parts: every word in exactly one, the same on every device", () => {
    const memory: any = {}
    for (const w of ["水|shuǐ", "茶|chá", "咖啡|kā​fēi", "一|yī", "二|èr"]) memory[w] = { review: {}, at: 1 }
    const parts = shards(memory)
    expect(parts.length).toBe(SHARDS)
    expect(parts.reduce((n, p) => n + Object.keys(p).length, 0)).toBe(5)
    for (const w of Object.keys(memory)) expect(parts[shardOf(w)]![w]).toBeDefined()
})

test("sync: incoming progress and progress still on incoming cards both merge in", () => {
    const local: any = { collections: { L: col([{ id: "x", simp: "水", pinyin: "shuǐ" }]) }, archivedCollections: {}, currentCollection: "", removedCollections: {}, memory: {} }
    const theirs = { name: "L", archived: false, col: col([{ id: "x", simp: "水", pinyin: "shuǐ", review: { reps: 7 }, reviewUpdatedAt: 400 }]) }
    const { state, report } = mergeIncoming(local, [theirs], {}, undefined, { "茶|chá": { review: { reps: 1 }, at: 10 } })
    expect(state.memory!["水|shuǐ"]).toEqual({ review: { reps: 7 }, at: 400 })
    expect(state.memory!["茶|chá"]!.review).toEqual({ reps: 1 })
    expect(report.memory).toBe(2)
    expect(state.collections.L!.cards[0].review).toBeUndefined()
})

test("loading or importing data moves card progress to the word", () => {
    const s = normalizeState({ collections: { A: { cards: [{ simp: "水", pinyin: "shuǐ", review: { reps: 2 }, reviewUpdatedAt: 9 }] } }, memory: { "茶|chá": { review: { reps: 1 }, at: 3 }, junk: 5 } })
    expect(Object.keys(s.memory!).sort()).toEqual(["水|shuǐ", "茶|chá"])
    expect(s.collections.A!.cards[0].review).toBeUndefined()
})

test("a card leaving keeps its own work with the word; adding it again brings it back", () => {
    const memory = cleanMemory({ "水|shuǐ": { review: { reps: 2 }, at: 5 } })
    const card = { id: "a", simp: "水", pinyin: "shuǐ", notes: "my note", customPinyin: "shuǐr", meaningLines: [1, "own"], ownMeanings: ["own"], hsk: 1 }
    keepOwn(memory, card)
    expect(memory["水|shuǐ"]!.review).toEqual({ reps: 2 }) // progress untouched
    expect(memory["水|shuǐ"]!.own).toEqual({ notes: "my note", customPinyin: "shuǐr", meaningLines: [1, "own"], ownMeanings: ["own"] })
    const fresh: any = { id: "b", simp: "水", pinyin: "shuǐ", meaningLines: [0], hsk: 1 }
    expect(restoreOwn(memory, fresh)).toBe(true)
    expect(fresh).toMatchObject({ notes: "my note", customPinyin: "shuǐr", meaningLines: [1, "own"], ownMeanings: ["own"], id: "b" })
    expect(memory["水|shuǐ"]!.own).toBeUndefined() // no longer kept apart
    expect(restoreOwn(memory, { simp: "茶", pinyin: "chá" })).toBe(false)
})

test("merging: progress and kept edits each on their own time; no progress never wins", () => {
    const mine = cleanMemory({ "水|shuǐ": { review: { reps: 5 }, at: 300 } })
    const theirs = cleanMemory({ "水|shuǐ": { at: 0, own: { notes: "n" }, ownAt: 200 } })
    const { memory } = mergeMemory(mine, theirs)
    expect(memory["水|shuǐ"]).toEqual({ review: { reps: 5 }, at: 300, own: { notes: "n" }, ownAt: 200 })
    // later edits there, earlier progress there: edits from there, progress from here
    const t2 = cleanMemory({ "水|shuǐ": { review: { reps: 1 }, at: 100, own: { notes: "newer" }, ownAt: 400 } })
    const m2 = mergeMemory(memory, t2).memory["水|shuǐ"]!
    expect(m2.review).toEqual({ reps: 5 })
    expect(m2.own).toEqual({ notes: "newer" })
    // the same both ways round
    expect(mergeMemory(t2, memory).memory["水|shuǐ"]).toEqual(m2)
})

test("hidden cards (older data) leave their collections, their edits kept by word", () => {
    const memory = cleanMemory({})
    const c = col([{ id: "a", simp: "水", pinyin: "shuǐ", hidden: true, notes: "kept" }, { id: "b", simp: "茶", pinyin: "chá" }])
    expect(dropHidden([c], memory)).toBe(1)
    expect(c.cards.map((x: any) => x.id)).toEqual(["b"])
    expect(memory["水|shuǐ"]!.own).toEqual({ notes: "kept" })
    expect(normalizeState({ collections: { L: { cards: [{ id: "c", simp: "一", pinyin: "yī", hidden: true }] } } } as any).collections.L!.cards).toEqual([])
})
