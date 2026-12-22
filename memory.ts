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
// Older data kept progress on each card (card.review, card.reviewUpdatedAt).
// liftReviews moves it here wherever data comes in (loading, a backup, sync),
// the newer copy winning, so devices that haven't updated yet still count.
import type { Collection } from "./storage.ts"
import { stable } from "./merge.ts"

export type MemoryEntry = { review: any; at: number }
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
        if (!v || typeof v !== "object" || !v.review || typeof v.review !== "object" || !isTime(v.at)) continue
        out[k] = { review: v.review, at: v.at }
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

/** Both sides' memory, per word the one studied last. */
export function mergeMemory(mine: Memory = {}, theirs: Memory = {}): { memory: Memory; changed: number } {
    const memory: Memory = Object.assign(Object.create(null), mine)
    let changed = 0
    for (const [k, t] of Object.entries(theirs)) {
        const m = memory[k]
        if (!m || t.at > m.at || (t.at === m.at && stable(t.review) > stable(m.review))) {
            if (m && stable(m) === stable(t)) continue
            memory[k] = t
            changed++
        }
    }
    return { memory, changed }
}
