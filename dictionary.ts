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
