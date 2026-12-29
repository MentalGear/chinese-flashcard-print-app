// The page's side of the dictionary. The dictionary (CC-CEDICT, about 9 MB)
// lives in a worker (dictionary-worker.ts), which parses and searches it off
// the main thread, so taps, scrolling and swipes never wait for it. The page
// keeps only the entries it has asked for: the words of its cards, search
// results and quiz pools, each spelling's entries in one canonical list, so
// the same entry is always the same object (cards are matched against it).
import { parseMeanings } from "./meanings.ts"
import { pickEntry, spellingKey, type Entry } from "./dictionary-core.ts"
import type { Request } from "./dictionary-worker.ts"
export type { Entry }

// The worker's file: hashed by the build (scripts/build.ts defines it); the
// plain name in development (scripts/dev.ts serves it).
declare const __DICT_WORKER__: string | undefined
const WORKER_FILE = typeof __DICT_WORKER__ === "string" ? __DICT_WORKER__ : "dictionary-worker.js"
let worker: Worker | null = null
let ready: Promise<void> | null = null
let isReady = false
let seq = 0
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: unknown) => void }>()

function ask<T>(req: Request): Promise<T> {
    if (!worker) {
        // Built next to the page (scripts/build.ts; scripts/dev.ts in development).
        worker = new Worker(new URL(WORKER_FILE, document.baseURI), { type: "module" })
        worker.onmessage = (e) => {
            const w = waiting.get(e.data.seq)
            if (!w) return
            waiting.delete(e.data.seq)
            if ("error" in e.data) w.reject(new Error(e.data.error))
            else w.resolve(e.data.result)
        }
        worker.onerror = (e) => {
            console.warn("Dictionary worker failed:", e.message)
            for (const w of waiting.values()) w.reject(new Error(e.message || "dictionary worker failed"))
            waiting.clear()
            worker?.terminate()
            worker = null // a later request starts a new one (e.g. once back online)
            ready = null
        }
    }
    const n = ++seq
    return new Promise<T>((resolve, reject) => {
        waiting.set(n, { resolve, reject })
        worker!.postMessage({ seq: n, req })
    })
}

/** Starts the dictionary (in its worker). Resolves once it can answer. */
export function loadDictionary(): Promise<void> {
    ready ??= ask<boolean>({ op: "ready" }).then(
        () => void (isReady = true),
        (err) => {
            ready = null // let a later attempt try again
            throw err
        },
    )
    return ready
}
export const dictionaryReady = () => isReady

// ── The entries the page holds ──────────────────────────────────────────────
const bySpelling = new Map<string, Entry[]>()
/** One canonical list per spelling: the first answer for it is kept. */
const keep = (simp: string, pinyin: string, group: Entry[]): Entry[] => {
    const k = spellingKey(simp, pinyin)
    const have = bySpelling.get(k)
    if (have) return have
    bySpelling.set(k, group)
    return group
}

/** Every entry with these characters and reading that the page holds, in
 *  dictionary order (ensureEntriesFor fetches them). */
export const entriesFor = (simp: string, pinyin: string): Entry[] => bySpelling.get(spellingKey(simp, pinyin)) ?? []

/** Whether the page has asked for this word's entries (it may have none). */
export const entriesFetched = (w: { simp: string; pinyin: string }) => bySpelling.has(spellingKey(w.simp, w.pinyin))

/** Fetches the entries for these words, those the page doesn't hold yet. */
export async function ensureEntriesFor(words: { simp: string; pinyin: string }[]): Promise<void> {
    const missing = new Map<string, { simp: string; pinyin: string }>()
    for (const w of words) {
        const k = spellingKey(w.simp, w.pinyin)
        if (!bySpelling.has(k) && !missing.has(k)) missing.set(k, { simp: w.simp, pinyin: w.pinyin })
    }
    if (!missing.size) return
    const list = [...missing.values()]
    const groups = await ask<Entry[][]>({ op: "lookup", words: list })
    list.forEach((w, i) => keep(w.simp, w.pinyin, groups[i]!))
}

/** The dictionary entry a card was made from. A few entries share their
 *  characters and reading (药 yào: "leaf of the iris" and "medicine"); then
 *  the one whose meanings the card shows is meant. Undefined until its
 *  entries are fetched (ensureEntriesFor). */
export const dictionaryEntryFor = (card: { simp: string; pinyin: string; english?: string }): Entry | undefined =>
    pickEntry(entriesFor(card.simp, card.pinyin), parseMeanings(card.english).list)

/** Words to add for a search, best first, as the page's own entries. */
export async function searchDictionary(term: string, hsk: number | "all", limit: number): Promise<Entry[]> {
    const found = await ask<{ id: number; group: Entry[] }[]>({ op: "search", term, hsk, limit })
    return found.map(({ id, group }) => {
        const list = keep(group[0]!.simp, group[0]!.pinyin, group)
        return list.find((e) => e.id === id) ?? group.find((e) => e.id === id)!
    })
}

/** Words for a quiz's wrong answers (dictionary-core.ts pool). */
export const quizPool = (simp: string, hsk: number | undefined, n: number) => ask<Entry[]>({ op: "pool", simp, hsk, n })

/** One HSK level's words, each in its common reading (dictionary-core.ts
 *  levelWords): an example collection of that level (new-collection.ts). */
export const hskLevelWords = (level: number) => ask<Entry[]>({ op: "level", level })
