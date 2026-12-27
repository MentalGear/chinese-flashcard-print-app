// Merging two copies of the cards (a backup being imported, another device's
// data arriving by sync). Pure: no storage, no DOM, so it is tested directly.
//
// Rules, card by card:
// - Collections are matched by id; a collection with no id (an older backup)
//   is matched by name.
// - A card on both sides: its text (pinyin, meanings, note, hidden) comes
//   from the side that changed it last (ties: local), and its study progress
//   separately from the side that studied it last. Studying a card on one
//   device never undoes an edit made to it on another.
// - A card on one side, and deleted on the other: the later of the two wins.
// - A collection's name and archived state: the side that changed them last;
//   on a tie, the same choice on every device (the smaller name).
// - A collection removed on one side stays removed unless the other side
//   changed it after the removal.
// - Two different collections with the same name: the incoming one gets
//   " (2)" (" (3)", ...) added.
// Card order: local order, then incoming cards in their own order.
import type { AppState, Collection } from "./storage.ts"
import { dropHidden, liftReviews, mergeMemory, type Memory } from "./memory.ts"

export interface MergeReport {
    /** Collections that were not here before. */
    added: number
    /** Collections that existed on both sides and gained or changed cards. */
    updated: number
    /** Collections removed because the other side removed them. */
    removed: number
    /** Words whose study progress came from the other side. */
    memory: number
}

export interface Entry {
    name: string
    archived: boolean
    col: Collection
}

function entries(state: AppState): Entry[] {
    const out: Entry[] = []
    for (const [name, col] of Object.entries(state.collections)) out.push({ name, archived: false, col })
    for (const [name, col] of Object.entries(state.archivedCollections)) out.push({ name, archived: true, col })
    return out
}

// Whether the incoming name and archived state replace the local ones: the
// later change wins; a tie is decided by the values themselves, so that both
// devices make the same choice.
export function metaWins(theirs: Entry, mine: Entry): boolean {
    const t = theirs.col.metaUpdatedAt ?? 0
    const m = mine.col.metaUpdatedAt ?? 0
    if (t !== m) return t > m
    if (theirs.name !== mine.name) return theirs.name < mine.name
    return theirs.archived && !mine.archived
}

const lastChange = (col: Collection) =>
    Math.max(col.metaUpdatedAt ?? 0, ...col.cards.map((c) => c.updatedAt ?? 0))

function mergeMarkers(a: Record<string, number> = {}, b: Record<string, number> = {}) {
    const out: Record<string, number> = { ...a }
    for (const [id, t] of Object.entries(b)) out[id] = Math.max(out[id] ?? 0, t)
    return out
}

const earliest = (a?: number, b?: number) => (a && b ? Math.min(a, b) : a || b)

/** JSON with keys in order: the same text for the same content. */
export function stable(v: any): string {
    if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`
    if (v && typeof v === "object")
        return `{${Object.keys(v)
            .filter((k) => v[k] !== undefined)
            .sort()
            .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
            .join(",")}}`
    return JSON.stringify(v) ?? "null"
}

// The side whose `time` is later; on a tie, the one whose `part` comes first
// as text: every device picks the same, whichever copy is its own (if each
// kept its own, both would republish forever).
function later(mine: any, theirs: any, time: string, part: (c: any) => unknown): any {
    const t = theirs[time] ?? 0
    const m = mine[time] ?? 0
    if (t !== m) return t > m ? theirs : mine
    return stable(part(theirs)) < stable(part(mine)) ? theirs : mine
}
const textOf = ({ updatedAt, review, reviewUpdatedAt, ...rest }: any) => rest

/** Text from the side edited last, study progress from the side studied last. */
export function mergeCard(mine: any, theirs: any): any {
    const text = later(mine, theirs, "updatedAt", textOf)
    const study = later(mine, theirs, "reviewUpdatedAt", (c) => c.review ?? null)
    if (text === study) return text
    const out = { ...text }
    delete out.review
    delete out.reviewUpdatedAt
    if (study.review !== undefined) out.review = study.review
    if (study.reviewUpdatedAt !== undefined) out.reviewUpdatedAt = study.reviewUpdatedAt
    return out
}

/**
 * Merges the cards of two copies of one collection. With `restoreAt` (a
 * backup being restored) nothing is deleted: cards deleted here come back,
 * stamped with that time so other devices take them back too.
 */
export function mergeCollection(local: Collection, incoming: Collection, restoreAt?: number): { col: Collection; changed: boolean } {
    const deleted = restoreAt ? { ...local.deleted } : mergeMarkers(local.deleted, incoming.deleted)
    const theirs = new Map(incoming.cards.map((c) => [c.id, c]))
    const mine = new Set(local.cards.map((c) => c.id))
    const blocked = (c: any) => deleted[c.id] != null && deleted[c.id]! >= (c.updatedAt ?? 0)
    const cards: any[] = []
    for (const c of local.cards) {
        const t = theirs.get(c.id)
        const pick = t ? mergeCard(c, t) : c
        if (blocked(pick)) continue
        cards.push(pick)
    }
    for (const c of incoming.cards) {
        if (mine.has(c.id)) continue
        if (blocked(c)) {
            if (!restoreAt) continue
            cards.push({ ...c, updatedAt: restoreAt })
        } else cards.push(c)
    }
    // A card that is back is no longer deleted.
    for (const c of cards) delete deleted[c.id]
    const col: Collection = {
        ...local,
        id: local.id ?? incoming.id,
        cards,
        deleted,
        lastModified: Math.max(local.lastModified || 0, incoming.lastModified || 0),
        createdAt: earliest(local.createdAt, incoming.createdAt),
        metaUpdatedAt: Math.max(local.metaUpdatedAt ?? 0, incoming.metaUpdatedAt ?? 0) || undefined,
    }
    // Anything at all that differs counts (a deletion marker too): sync
    // republishes whatever differs, so a change not kept here would bounce.
    return { col, changed: JSON.stringify(col) !== JSON.stringify(local) }
}

/**
 * Merges `incoming` into a copy of `local` and returns it. `local` is not
 * changed; the caller swaps the result in and saves.
 *
 * `restoreAt` is for restoring a backup: nothing here is removed, and
 * collections and cards deleted here since come back (see mergeCollection).
 */
export function mergeStates(local: AppState, incoming: AppState, restoreAt?: number): { state: AppState; report: MergeReport } {
    return mergeIncoming(local, entries(incoming), incoming.removedCollections ?? {}, restoreAt, incoming.memory)
}

/**
 * The same, for collections that arrive as a list (sync): they are matched
 * by id, so two incoming collections may share a name without either being
 * renamed on arrival.
 */
export function mergeIncoming(
    local: AppState,
    incomingEntries: Entry[],
    incomingRemoved: Record<string, number>,
    restoreAt?: number,
    incomingMemory?: Memory,
): { state: AppState; report: MergeReport } {
    const report: MergeReport = { added: 0, updated: 0, removed: 0, memory: 0 }
    // Progress the other side still keeps on cards (an older version) counts too.
    const theirMemory: Memory = Object.assign(Object.create(null), incomingMemory ?? {})
    liftReviews(incomingEntries.map((e) => e.col), theirMemory)
    dropHidden(incomingEntries.map((e) => e.col), theirMemory) // hidden there: gone here, edits kept
    const mem = mergeMemory(local.memory, theirMemory)
    report.memory = mem.changed
    const removedCollections = restoreAt ? { ...local.removedCollections } : mergeMarkers(local.removedCollections, incomingRemoved)
    const result: Entry[] = []
    const mine = entries(local)
    const byId = new Map<string, Entry>()
    const byName = new Map<string, Entry>()
    for (const e of mine) {
        if (e.col.id) byId.set(e.col.id, e)
        byName.set(e.name, e)
    }
    const used = new Set<Entry>()

    const merged = new Map<Entry, Entry>() // local entry -> merged entry
    const fresh: Entry[] = []
    for (const e of incomingEntries) {
        const match = (e.col.id && byId.get(e.col.id)) || (!e.col.id ? byName.get(e.name) : undefined)
        if (match && !used.has(match)) {
            used.add(match)
            const { col, changed } = mergeCollection(match.col, e.col, restoreAt)
            const theirMeta = metaWins(e, match)
            merged.set(match, {
                name: theirMeta ? e.name : match.name,
                archived: theirMeta ? e.archived : match.archived,
                col,
            })
            if (changed) report.updated++
            continue
        }
        const removedAt = e.col.id ? removedCollections[e.col.id] : undefined
        if (removedAt != null && removedAt >= lastChange(e.col)) {
            if (!restoreAt) continue
            fresh.push({ ...e, col: { ...e.col, metaUpdatedAt: restoreAt } })
        } else fresh.push(e)
    }
    for (const e of mine) {
        const m = merged.get(e)
        if (m) {
            result.push(m)
            continue
        }
        const removedAt = e.col.id && !restoreAt ? incomingRemoved[e.col.id] : undefined
        if (removedAt != null && removedAt >= lastChange(e.col)) {
            report.removed++
            continue
        }
        result.push(e)
    }

    const state: AppState = {
        collections: Object.create(null),
        archivedCollections: Object.create(null),
        currentCollection: local.currentCollection,
        removedCollections,
        memory: mem.memory,
    }
    const taken = (name: string) => Object.hasOwn(state.collections, name) || Object.hasOwn(state.archivedCollections, name)
    const put = (e: Entry, name: string) => ((e.archived ? state.archivedCollections : state.collections)[name] = e.col)
    // Two collections with one name: the one with the smaller id keeps it,
    // the other gets " (2)". Decided by ids alone, so every device that
    // merges the same collections picks the same names (else each would
    // republish its own choice, forever).
    const all = [...result, ...fresh]
    const idOrder = (a: Entry, b: Entry) => ((a.col.id ?? "") < (b.col.id ?? "") ? -1 : (a.col.id ?? "") > (b.col.id ?? "") ? 1 : 0)
    const winners = new Map<string, Entry>()
    for (const e of [...all].sort(idOrder)) if (!winners.has(e.name)) winners.set(e.name, e)
    const names = new Map<Entry, string>()
    for (const [name, e] of winners) {
        put(e, name)
        names.set(e, name)
    }
    for (const e of [...all].sort(idOrder)) {
        if (names.has(e)) continue
        let name = e.name
        for (let n = 2; taken(name); n++) name = `${e.name} (${n})`
        put(e, name)
        names.set(e, name)
    }
    // The open collection is followed through a rename.
    const open = mine.find((m) => m.name === local.currentCollection)
    if (open) {
        const now = merged.get(open) ?? (result.includes(open) ? open : undefined)
        state.currentCollection = now ? names.get(now)! : ""
    }
    report.added = fresh.length
    // Ids stay attached to the collection they were given to.
    for (const id of Object.keys(removedCollections)) {
        if (entries(state).some((e) => e.col.id === id)) delete removedCollections[id]
    }
    return { state, report }
}
