// The dictionary (CC-CEDICT, about 9 MB) and its word statistics load only
// when they are first needed: when search or the card editor opens. The
// rest of the app starts without them.
export type Entry = { simp: string; trad?: string; pinyin: string; definitions: string[]; [key: string]: any }
export type Stats = { hskLevel: number; [key: string]: any } | undefined

export let entries: Entry[] = []
export let getStatistics: (e: Entry) => Stats = () => undefined

let loading: Promise<void> | null = null
export function loadDictionary(): Promise<void> {
    loading ??= Promise.all([import("chinese-lexicon/dictionary"), import("chinese-lexicon/statistics")])
        .then(([dict, stats]) => {
            entries = dict.default
            getStatistics = stats.getStatistics
        })
        .catch((err) => {
            loading = null // let a later attempt try again (e.g. once back online)
            throw err
        })
    return loading
}
export const dictionaryReady = () => entries.length > 0

/** The dictionary entry a card was made from. A few entries share their
 *  characters and reading (药 yào: "leaf of the iris" and "medicine"); then
 *  the one whose meanings the card shows is meant. */
// Entries by characters and reading, built once the dictionary is in.
let bySpelling: Map<string, Entry[]> | null = null
let indexedFrom: Entry[] | null = null
/** Every entry with these characters and reading, in dictionary order. */
export function entriesFor(simp: string, pinyin: string): Entry[] {
    if (indexedFrom !== entries) {
        bySpelling = new Map()
        for (const e of entries) {
            const k = `${e.simp}|${e.pinyin}`
            const list = bySpelling.get(k)
            if (list) list.push(e)
            else bySpelling.set(k, [e])
        }
        indexedFrom = entries
    }
    return bySpelling!.get(`${simp}|${pinyin}`) ?? []
}
export function dictionaryEntryFor(card: { simp: string; pinyin: string; english?: string }): Entry | undefined {
    const same = entriesFor(card.simp, card.pinyin)
    if (same.length < 2) return same[0]
    const shown = new Set(String(card.english ?? "").replace(/ \(\.\.\.\)$/, "").split("; ").map((m) => m.trim()).filter(Boolean))
    const score = (e: Entry) => e.definitions.filter((d) => shown.has(d.trim())).length
    return same.reduce((best, e) => (score(e) > score(best) ? e : best), same[0]!)
}
