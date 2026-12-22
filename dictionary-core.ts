// The dictionary itself: indexing, search, lookup and quiz pools. Runs in
// the dictionary worker (dictionary-worker.ts), so the 9 MB dictionary is
// parsed and searched off the page's main thread; the unit tests run it
// directly. Nothing here touches the DOM.

/** An entry as the app uses it. `id` is the entry's place in this build of
 *  the dictionary: good for telling entries apart during a session, never
 *  stored (it changes when the dictionary does). */
export type Entry = { id: number; simp: string; trad: string; pinyin: string; definitions: string[]; hsk?: number }
type Raw = { simp: string; trad: string; pinyin: string; definitions: string[]; searchablePinyin?: string; pinyinTones?: string; [k: string]: any }
type Stats = { hskLevel?: number; movieWordCount?: number } | undefined

export const spellingKey = (simp: string, pinyin: string) => `${simp}|${pinyin}`

export interface Dict {
    raw: Raw[]
    stats: Stats[]
    bySpelling: Map<string, number[]>
}

export function makeDict(raw: Raw[], statsOf: (e: Raw) => Stats): Dict {
    const bySpelling = new Map<string, number[]>()
    raw.forEach((e, i) => {
        const k = spellingKey(e.simp, e.pinyin)
        const list = bySpelling.get(k)
        if (list) list.push(i)
        else bySpelling.set(k, [i])
    })
    return { raw, stats: raw.map(statsOf), bySpelling }
}

export const entryOf = (d: Dict, i: number): Entry => {
    const e = d.raw[i]!
    const hsk = d.stats[i]?.hskLevel
    return { id: i, simp: e.simp, trad: e.trad, pinyin: e.pinyin, definitions: e.definitions, ...(hsk ? { hsk } : {}) }
}

/** Every entry with these characters and reading, in dictionary order. */
export const lookup = (d: Dict, simp: string, pinyin: string): Entry[] => (d.bySpelling.get(spellingKey(simp, pinyin)) ?? []).map((i) => entryOf(d, i))

/** Of the entries sharing a card's characters and reading (药 yào: "leaf of
 *  the iris" and "medicine"), the one whose meanings the card shows. */
export function pickEntry<E extends { definitions: string[] }>(same: E[], shownMeanings: string[]): E | undefined {
    if (same.length < 2) return same[0]
    const shown = new Set(shownMeanings)
    const score = (e: E) => e.definitions.filter((d) => shown.has(d.trim())).length
    return same.reduce((best, e) => (score(e) > score(best) ? e : best), same[0]!)
}

const escapeRe = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")

/** Words to add: matches in characters, pinyin or meanings, best first.
 *  Only HSK words (levels 1–6), written in characters; `hsk` narrows to one
 *  level. The word pattern is compiled once per search, not per entry. */
export function search(d: Dict, term: string, hsk: number | "all", limit: number): Entry[] {
    term = term.trim().toLowerCase()
    if (!term) return []
    const whole = new RegExp(`\\b${escapeRe(term)}\\b`, "i")
    const has = (s: string | undefined) => !!s && s.toLowerCase().includes(term)
    const isWhole = (s: string | undefined) => !!s && whole.test(s)
    const scored: { i: number; score: number }[] = []
    d.raw.forEach((e, i) => {
        const level = d.stats[i]?.hskLevel
        if (!level || level > 6 || (hsk !== "all" && level !== hsk)) return
        if (/[a-zA-Z]/.test(e.simp)) return
        if (!(e.definitions.some(has) || has(e.simp) || has(e.trad) || has(e.searchablePinyin) || has(e.pinyinTones) || has(e.pinyin))) return
        let relevance = 0
        if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term) relevance += 500
        if (isWhole(e.simp) || isWhole(e.trad)) relevance += 200
        if (isWhole(e.searchablePinyin) || isWhole(e.pinyinTones)) relevance += 100
        e.definitions.forEach((def, k) => {
            const low = def.toLowerCase()
            if (low === term) relevance += 300 / (k + 1)
            else if (isWhole(def)) relevance += 50 / (k + 1)
            else if (low.includes(term)) relevance += 10 / (k + 1)
        })
        // Common words first, and shorter ones.
        const commonality = (7 - level) * 10 + Math.log10((d.stats[i]?.movieWordCount || 0) + 1) * 5
        scored.push({ i, score: relevance + commonality - e.simp.length * 15 })
    })
    return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ i }) => entryOf(d, i))
}

/** Words for a quiz's wrong answers: the same length as `simp`, at an HSK
 *  level (any HSK word when none), in random order, up to `n`. */
export function pool(d: Dict, simp: string, hsk: number | undefined, n: number): Entry[] {
    const out: number[] = []
    d.raw.forEach((e, i) => {
        if (e.simp.length !== simp.length || e.simp === simp) return
        const level = d.stats[i]?.hskLevel
        if (!level || level > 6 || (hsk && level !== hsk)) return
        out.push(i)
    })
    for (let k = out.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1))
        ;[out[k], out[j]] = [out[j]!, out[k]!]
    }
    return out.slice(0, n).map((i) => entryOf(d, i))
}
