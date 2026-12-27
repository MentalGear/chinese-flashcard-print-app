// ── What you remember belongs to the word ──────────────────────────────────
// Study progress (the FSRS review state) is kept per word, not per card:
// memory[wordKey] = { review, at }. A word is its characters and dictionary
// reading (水|shuǐ): the dictionary has no stable ids, and that pair is what
// tells one entry from another. So deleting a card keeps the progress,
// adding the word again picks it up, and a word in several collections has
// one progress everywhere.
//
// It is stored and synced in SHARDS parts, by word, so an answer rewrites
// (and republishes) one small part, not everything.
//
// Merging: per word, the side that studied it last wins (`at`, a change time
// stamped by changes.ts); a tie is decided by the content, the same way on
// every device.
//
// What you made of the word goes with it too (own, ownAt): a card leaving
// its collection (deleted, removed while searching, its collection deleted)
// leaves its edits here (keepOwn): pinyin, note, which meanings show and in
// what order, the person's own meanings. Adding the word again puts them
// back (restoreOwn). Study and edits merge each on their own time, so
// studying a word on one device never undoes an edit kept on another.
//
// Older data kept progress on each card (card.review, card.reviewUpdatedAt).
// liftReviews moves it here wherever data comes in (loading, a backup, sync),
// the newer copy winning, so devices that haven't updated yet still count.
import type { Collection } from "./storage.ts"
import { stable } from "./merge.ts"

export type MemoryEntry = { review?: any; at: number; own?: Record<string, any>; ownAt?: number }
/** A card's fields that are the person's own work (editor.ts applyEdits). */
export const OWN_FIELDS = ["customPinyin", "notes", "selectedDefs", "definitionOverrides", "ownMeanings", "meaningLines", "offDefs", "english", "customEnglish"] as const
export type Memory = Record<string, MemoryEntry>

export const wordKey = (c: { simp: string; pinyin?: string }) => `${c.simp}|${c.pinyin ?? ""}`

export const SHARDS = 16
export function shardOf(key: string): number {
    let h = 0
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
    return h % SHARDS
}
export const shardId = (i: number) => `memory-${i.toString(16)}`
export const isShardId = (id: string) => /^memory-[0-9a-f]$/.test(id)

/** The memory split into its parts (index = shard). */
export function shards(memory: Memory): Memory[] {
    const out: Memory[] = Array.from({ length: SHARDS }, () => ({}))
    for (const [k, v] of Object.entries(memory)) out[shardOf(k)]![k] = v
    return out
}

const isTime = (v: any) => typeof v === "number" && isFinite(v) && v >= 0
/** Only entries in the shape this app writes. */
export function cleanMemory(raw: any): Memory {
    const out: Memory = Object.create(null)
    if (!raw || typeof raw !== "object") return out
    for (const [k, v] of Object.entries(raw as Record<string, any>)) {
        if (typeof k !== "string" || !k.includes("|")) continue
        if (!v || typeof v !== "object" || !isTime(v.at)) continue
        const review = v.review && typeof v.review === "object" ? v.review : undefined
        const own = v.own && typeof v.own === "object" && isTime(v.ownAt) ? v.own : undefined
        if (!review && !own) continue
        // one key order everywhere (review, at, own, ownAt): copies compare equal
        const e: MemoryEntry = review ? { review, at: v.at } : { at: v.at }
        if (own) Object.assign(e, { own, ownAt: v.ownAt })
        out[k] = e
    }
    return out
}

/** Moves progress kept on cards (older data) into `memory`; the newer wins.
 *  Returns how many cards carried progress. */
export function liftReviews(collections: Collection[], memory: Memory): number {
    let lifted = 0
    for (const col of collections)
        for (const c of col.cards as any[]) {
            if (c.review == null) continue
            if (typeof c.review === "object") {
                const at = isTime(c.reviewUpdatedAt) ? c.reviewUpdatedAt : isTime(c.updatedAt) ? c.updatedAt : 0
                const k = wordKey(c)
                const had = memory[k]
                if (!had || at > had.at || (at === had.at && stable(c.review) > stable(had.review))) memory[k] = { review: c.review, at }
            }
            delete c.review
            delete c.reviewUpdatedAt
            lifted++
        }
    return lifted
}

/** Cards hidden in older data leave their collections; what was theirs
 *  stays with their words, so adding a word again brings it back (Hide is
 *  gone: Delete does what it did). Returns how many left. */
export function dropHidden(collections: Collection[], memory: Memory): number {
    let dropped = 0
    for (const col of collections) {
        const kept = (col.cards as any[]).filter((c) => {
            if (!c.hidden) return true
            keepOwn(memory, c)
            dropped++
            return false
        })
        if (kept.length !== col.cards.length) {
            col.cards = kept
            col.lastModified = Date.now()
        }
    }
    return dropped
}

/** Both sides' memory, per word: the progress studied last, and the edits
 *  kept last, each on its own time. */
export function mergeMemory(mine: Memory = {}, theirs: Memory = {}): { memory: Memory; changed: number } {
    const memory: Memory = Object.assign(Object.create(null), mine)
    let changed = 0
    for (const [k, t] of Object.entries(theirs)) {
        const m = memory[k]
        if (!m) {
            memory[k] = t
            changed++
            continue
        }
        // a side with no progress never wins the progress
        const study = t.review === undefined ? m : m.review === undefined ? t : t.at > m.at || (t.at === m.at && stable(t.review) > stable(m.review)) ? t : m
        const tOwn = t.ownAt ?? -1, mOwn = m.ownAt ?? -1
        const edits = tOwn > mOwn || (tOwn === mOwn && stable(t.own) > stable(m.own)) ? t : m
        const next: MemoryEntry = study.review !== undefined ? { review: study.review, at: study.at } : { at: study.at }
        if (edits.ownAt !== undefined) Object.assign(next, edits.own ? { own: edits.own, ownAt: edits.ownAt } : { ownAt: edits.ownAt })
        if (stable(next) === stable(m)) continue
        memory[k] = next
        changed++
    }
    return { memory, changed }
}

/** A card leaving its collection: its own work stays with the word. */
export function keepOwn(memory: Memory, card: any) {
    const own: Record<string, any> = {}
    for (const f of OWN_FIELDS) if (card[f] !== undefined) own[f] = card[f]
    const k = wordKey(card)
    memory[k] = { ...(memory[k] ?? { at: 0 }), own, ownAt: memory[k]?.ownAt ?? 0 } // ownAt: stamped by changes.ts
}
/** A word becoming a card again: the edits it left, back on it (and no
 *  longer kept apart). Returns whether there were any. */
export function restoreOwn(memory: Memory, card: any): boolean {
    const k = wordKey(card)
    const e = memory[k]
    if (!e?.own) return false
    for (const f of OWN_FIELDS) {
        if (e.own[f] !== undefined) card[f] = e.own[f]
    }
    const { own, ...rest } = e
    memory[k] = rest // ownAt stays: stamped as the change that took them back
    return true
}
