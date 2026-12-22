// Merging and change stamping, without a browser: bun test tests/
import { describe, expect, test } from "bun:test"
import { mergeCard, mergeIncoming, mergeStates } from "../merge.ts"
import { clock, observeTime, rememberSaved, stampChanges, MARKER_DAYS } from "../changes.ts"
import type { AppState, Collection } from "../storage.ts"

const DAY = 86400000
const card = (id: string, updatedAt: number, extra: object = {}) => ({ id, simp: id, updatedAt, ...extra })
const col = (id: string, cards: any[], extra: Partial<Collection> = {}): Collection => ({
    id,
    cards,
    lastModified: 1,
    metaUpdatedAt: 1,
    deleted: {},
    ...extra,
})
function state(active: Record<string, Collection>, archived: Record<string, Collection> = {}, removed: Record<string, number> = {}): AppState {
    return {
        collections: Object.assign(Object.create(null), active),
        archivedCollections: Object.assign(Object.create(null), archived),
        currentCollection: "",
        removedCollections: removed,
    }
}
const ids = (c: Collection | undefined) => c?.cards.map((x) => x.id)

describe("mergeStates", () => {
    test("the card changed last wins, on either side", () => {
        const a = state({ L: col("c1", [card("x", 10, { notes: "mine" }), card("y", 30, { notes: "mine" })]) })
        const b = state({ L: col("c1", [card("x", 20, { notes: "theirs" }), card("y", 25, { notes: "theirs" })]) })
        const { state: m, report } = mergeStates(a, b)
        expect(m.collections.L!.cards.map((c) => c.notes)).toEqual(["theirs", "mine"])
        expect(report).toEqual({ added: 0, updated: 1, removed: 0, memory: 0 })
    })

    test("both sides' new cards are kept: local order, then theirs", () => {
        const a = state({ L: col("c1", [card("a", 1), card("b", 1)]) })
        const b = state({ L: col("c1", [card("c", 1), card("a", 1)]) })
        expect(ids(mergeStates(a, b).state.collections.L)).toEqual(["a", "b", "c"])
    })

    test("a deletion beats an older card and loses to a newer one", () => {
        const a = state({ L: col("c1", [card("old", 5), card("new", 50)]) })
        const b = state({ L: col("c1", [], { deleted: { old: 10, new: 10 } }) })
        const m = mergeStates(a, b).state.collections.L!
        expect(ids(m)).toEqual(["new"])
        expect(m.deleted).toEqual({ old: 10 })
    })

    test("a card deleted here does not come back from the other side", () => {
        const a = state({ L: col("c1", [], { deleted: { x: 10 } }) })
        const b = state({ L: col("c1", [card("x", 5)]) })
        expect(ids(mergeStates(a, b).state.collections.L)).toEqual([])
    })

    test("merging is symmetric in content", () => {
        const a = state({ L: col("c1", [card("x", 10), card("y", 3)], { deleted: { z: 9 } }) })
        const b = state({ L: col("c1", [card("y", 4), card("z", 8), card("w", 1)], { deleted: { x: 5 } }) })
        const ab = mergeStates(a, b).state.collections.L!
        const ba = mergeStates(b, a).state.collections.L!
        const sorted = (c: Collection) => [...c.cards].sort((p, q) => p.id.localeCompare(q.id))
        expect(sorted(ab)).toEqual(sorted(ba))
        expect(ab.deleted).toEqual(ba.deleted)
    })

    test("a rename follows whichever side renamed last, and the open collection follows it", () => {
        const a = { ...state({ Old: col("c1", [], { metaUpdatedAt: 1 }) }), currentCollection: "Old" }
        const b = state({ New: col("c1", [], { metaUpdatedAt: 5 }) })
        const m = mergeStates(a, b).state
        expect(Object.keys(m.collections)).toEqual(["New"])
        expect(m.currentCollection).toBe("New")
    })

    test("archiving travels like a rename", () => {
        const a = state({ L: col("c1", [], { metaUpdatedAt: 1 }) })
        const b = state({}, { L: col("c1", [], { metaUpdatedAt: 2 }) })
        const m = mergeStates(a, b).state
        expect(Object.keys(m.collections)).toEqual([])
        expect(Object.keys(m.archivedCollections)).toEqual(["L"])
    })

    test("two different collections with one name both stay", () => {
        const a = state({ Verbs: col("c1", [card("a", 1)]) })
        const b = state({ Verbs: col("c2", [card("b", 1)]) })
        const { state: m, report } = mergeStates(a, b)
        expect(ids(m.collections.Verbs)).toEqual(["a"]) // c1 < c2: keeps the name
        expect(ids(m.collections["Verbs (2)"])).toEqual(["b"])
        expect(report.added).toBe(1)
    })

    test("a name clash resolves the same way on both devices", () => {
        const a = state({ Verbs: col("c2", [card("a", 1)]) })
        const b = state({ Verbs: col("c1", [card("b", 1)]) })
        const names = (s: AppState) => Object.fromEntries(Object.entries(s.collections).map(([n, c]) => [n, c.id]))
        expect(names(mergeStates(a, b).state)).toEqual({ Verbs: "c1", "Verbs (2)": "c2" })
        expect(names(mergeStates(b, a).state)).toEqual({ Verbs: "c1", "Verbs (2)": "c2" })
    })

    test("a collection removed on one side goes, unless changed after", () => {
        const a = state({ Gone: col("c1", [card("a", 1)]), Kept: col("c2", [card("b", 50)]) })
        const b = state({}, {}, { c1: 10, c2: 10 })
        const { state: m, report } = mergeStates(a, b)
        expect(Object.keys(m.collections)).toEqual(["Kept"])
        expect(report.removed).toBe(1)
        expect(m.removedCollections).toEqual({ c1: 10 })
    })

    test("a collection removed here is not brought back", () => {
        const a = state({}, {}, { c1: 10 })
        const b = state({ Gone: col("c1", [card("a", 1)]) })
        expect(Object.keys(mergeStates(a, b).state.collections)).toEqual([])
    })

    test("collections without ids (old backups) match by name", () => {
        const a = state({ L: col("c1", [card("a", 1)]) })
        const { id, ...noId } = col("x", [card("a", 1), card("b", 1)])
        const m = mergeStates(a, state({ L: noId as Collection })).state
        expect(Object.keys(m.collections)).toEqual(["L"])
        expect(m.collections.L!.id).toBe("c1")
        expect(ids(m.collections.L)).toEqual(["a", "b"])
    })

    test("restoring a backup brings back what was deleted since, stamped now", () => {
        const a = state({ L: col("c1", [], { deleted: { a: 10 } }) }, {}, { c2: 10 })
        const b = state({ L: col("c1", [card("a", 1)]), M: col("c2", [card("m", 1)]) })
        const m = mergeStates(a, b, 1000).state
        expect(m.collections.L!.cards).toEqual([card("a", 1000)])
        expect(m.collections.L!.deleted).toEqual({})
        expect(ids(m.collections.M)).toEqual(["m"])
        expect(m.collections.M!.metaUpdatedAt).toBe(1000)
        expect(m.removedCollections).toEqual({})
    })

    test("restoring never removes anything here", () => {
        const a = state({ L: col("c1", [card("a", 50)]) })
        const b = state({ L: col("c1", [], { deleted: { a: 99 } }) }, {}, { c1: 99 })
        expect(ids(mergeStates(a, b, 1000).state.collections.L)).toEqual(["a"])
    })

    test("importing the same data again changes nothing", () => {
        const a = state({ L: col("c1", [card("a", 1), card("b", 2)]) })
        const { state: m, report } = mergeStates(a, structuredClone(a), 1000)
        expect(report).toEqual({ added: 0, updated: 0, removed: 0, memory: 0 })
        expect(m.collections.L!.cards).toEqual(a.collections.L!.cards)
    })

    test("names like __proto__ are ordinary", () => {
        const a = state({ __proto__x: col("c1", []) })
        const b = state(Object.fromEntries([["__proto__", col("c2", [card("p", 1)])]]))
        const m = mergeStates(a, b).state
        expect(Object.hasOwn(m.collections, "__proto__")).toBe(true)
        expect(ids(m.collections["__proto__"])).toEqual(["p"])
    })
})

describe("stampChanges", () => {
    test("old data gains ids and change times once", () => {
        const s = state({ L: { cards: [{ id: "a", simp: "a" }], lastModified: 7 } as Collection })
        rememberSaved(state({}))
        const { changed } = stampChanges(s, 100)
        const L = s.collections.L!
        expect(L.id).toBeString()
        expect(L.cards[0].updatedAt).toBe(7)
        expect(L.metaUpdatedAt).toBe(100)
        expect(changed).toEqual(new Set([L.id!]))
        expect(stampChanges(s, 200).changed.size).toBe(0)
    })

    test("an edit, a rename and a deletion are stamped with the time of the save", () => {
        const s = state({ L: col("c1", [card("a", 1), card("b", 1)]) })
        rememberSaved(s)
        s.collections.L!.cards[0].notes = "edited"
        s.collections.L!.cards.splice(1, 1)
        s.collections.R = s.collections.L!
        delete s.collections.L
        const { changed } = stampChanges(s, 500)
        expect(s.collections.R!.cards[0].updatedAt).toBe(500)
        expect(s.collections.R!.deleted).toEqual({ b: 500 })
        expect(s.collections.R!.metaUpdatedAt).toBe(500)
        expect(changed).toEqual(new Set(["c1"]))
    })

    test("times that came with merged data are kept", () => {
        const s = state({ L: col("c1", [card("a", 1)]) })
        rememberSaved(s)
        s.collections.L!.cards[0] = card("a", 40, { notes: "from another device" })
        stampChanges(s, 500)
        expect(s.collections.L!.cards[0].updatedAt).toBe(40)
    })

    test("a removed collection is recorded; old markers expire", () => {
        const now = 1000 * DAY
        const s = state({ A: col("c1", [], { deleted: { old: now - (MARKER_DAYS + 1) * DAY, recent: now - DAY } }), B: col("c2", []) })
        rememberSaved(s)
        delete s.collections.B
        const { removed } = stampChanges(s, now)
        expect(removed).toEqual(new Set(["c2"]))
        expect(s.removedCollections).toEqual({ c2: now })
        expect(Object.keys(s.collections.A!.deleted!)).toEqual(["recent"])
    })

    test("a card added back after being deleted is no longer marked deleted", () => {
        const s = state({ L: col("c1", [], { deleted: { a: 10 } }) })
        rememberSaved(s)
        s.collections.L!.cards.push({ id: "a", simp: "a" })
        stampChanges(s, 500)
        expect(s.collections.L!.cards[0].updatedAt).toBe(500)
        expect(s.collections.L!.deleted).toEqual({})
    })
})

describe("review fixes", () => {
    test("studying a card on one device doesn't undo an edit on another", () => {
        const laptop = card("k", 200, { notes: "typed on laptop", review: { reps: 1 }, reviewUpdatedAt: 100 })
        const phone = card("k", 100, { notes: "", review: { reps: 2 }, reviewUpdatedAt: 300 })
        const m = mergeCard(laptop, phone)
        expect(m.notes).toBe("typed on laptop")
        expect(m.review).toEqual({ reps: 2 })
        expect(mergeCard(phone, laptop)).toEqual(m)
    })

    test("a tie between two different copies of a card resolves the same on both devices", () => {
        const a = card("k", 1, { addedAt: 111 })
        const b = card("k", 1, { addedAt: 222 })
        expect(mergeCard(a, b)).toEqual(mergeCard(b, a))
    })

    test("equal rename times pick the same name on both devices", () => {
        const a = state({ Alpha: col("c1", [], { metaUpdatedAt: 5 }) })
        const b = state({ Beta: col("c1", [], { metaUpdatedAt: 5 }) })
        expect(Object.keys(mergeStates(a, b).state.collections)).toEqual(["Alpha"])
        expect(Object.keys(mergeStates(b, a).state.collections)).toEqual(["Alpha"])
    })

    test("incoming collections that share a name are not renamed on arrival", () => {
        const local = state({})
        const list = [
            { name: "Vocab", archived: false, col: col("z", [card("a", 1)]) },
            { name: "Vocab", archived: false, col: col("a", [card("b", 1)]) },
        ]
        const m = mergeIncoming(local, list, {}).state
        expect(m.collections.Vocab!.id).toBe("a")
        expect(m.collections["Vocab (2)"]!.id).toBe("z")
    })

    test("studying stamps the study time, not the text time", () => {
        const s = state({ L: col("c1", [card("a", 10)]) })
        rememberSaved(s)
        s.collections.L!.cards[0].review = { reps: 1 }
        stampChanges(s, 500)
        expect(s.collections.L!.cards[0].updatedAt).toBe(10)
        expect(s.collections.L!.cards[0].reviewUpdatedAt).toBe(500)
    })

    test("deleted starter cards stay deleted for good", () => {
        const now = 2000 * DAY
        const s = state({ G: col("starter-1", [], { deleted: { "starter-1-2": now - 900 * DAY, other: now - 900 * DAY } }) })
        rememberSaved(s)
        stampChanges(s, now)
        expect(Object.keys(s.collections.G!.deleted!)).toEqual(["starter-1-2"])
    })

    test("the change clock never runs behind times seen from other devices", () => {
        const ahead = Date.now() + 60000
        observeTime(ahead)
        expect(clock()).toBeGreaterThan(ahead)
    })
})
