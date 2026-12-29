// The dictionary worker: loads the dictionary (CC-CEDICT, about 9 MB) and
// answers the page's questions about it, so parsing and searching it never
// block the page (dictionary.ts is the page's side). Built as its own file,
// dictionary-worker.js (scripts/build.ts).
import raw from "chinese-lexicon/dictionary"
import { getStatistics } from "chinese-lexicon/statistics"
import { levelWords, lookup, makeDict, pool, search } from "./dictionary-core.ts"

export type Request =
    | { op: "ready" }
    | { op: "lookup"; words: { simp: string; pinyin: string }[] }
    | { op: "search"; term: string; hsk: number | "all"; limit: number }
    | { op: "pool"; simp: string; hsk?: number; n: number }
    | { op: "level"; level: number }

const dict = makeDict(raw as any[], (e) => getStatistics(e) as any)

const answer = (r: Request) => {
    switch (r.op) {
        case "ready":
            return true
        case "lookup":
            return r.words.map((w) => lookup(dict, w.simp, w.pinyin))
        case "search":
            // each result's entry, with every entry of its spelling (药 yào is
            // two), so the page can tell them apart
            return search(dict, r.term, r.hsk, r.limit).map((e) => ({ id: e.id, group: lookup(dict, e.simp, e.pinyin) }))
        case "pool":
            return pool(dict, r.simp, r.hsk, r.n)
        case "level":
            return levelWords(dict, r.level)
    }
}

self.onmessage = (e: MessageEvent<{ seq: number; req: Request }>) => {
    const { seq, req } = e.data
    try {
        ;(self as any).postMessage({ seq, result: answer(req) })
    } catch (err) {
        ;(self as any).postMessage({ seq, error: String(err) })
    }
}
