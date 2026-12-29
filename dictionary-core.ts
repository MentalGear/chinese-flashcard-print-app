// The dictionary itself: indexing, search, lookup and quiz pools. Runs in
// the dictionary worker (dictionary-worker.ts), so the 9 MB dictionary is
// parsed and searched off the page's main thread; the unit tests run it
// directly. Nothing here touches the DOM.
import { officialHsk } from "./hsk.ts"
import { HSK_LEVELS } from "./hsk-words.ts"
import { isMinorMeaning } from "./meanings.ts"

/** An entry as the app uses it. `id` is the entry's place in this build of
 *  the dictionary: good for telling entries apart during a session, never
 *  stored (it changes when the dictionary does). */
export type Entry = { id: number; simp: string; trad: string; pinyin: string; definitions: string[]; hsk?: number }
type Raw = { simp: string; trad: string; pinyin: string; definitions: string[]; searchablePinyin?: string; pinyinTones?: string; [k: string]: any }
type Stats = { hskLevel?: number; movieWordCount?: number; pinyinFrequency?: number } | undefined

export const spellingKey = (simp: string, pinyin: string) => `${simp}|${pinyin}`

export interface Dict {
    raw: Raw[]
    stats: Stats[]
    bySpelling: Map<string, number[]>
    bySimp?: Map<string, number[]> // made the first time a level is asked for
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

/** The official level (hsk.ts): the dictionary's own is a guess for words
 *  not on the lists. */
const levelOf = (d: Dict, i: number) => officialHsk(d.raw[i]!.simp)
export const entryOf = (d: Dict, i: number): Entry => {
    const e = d.raw[i]!
    const hsk = levelOf(d, i)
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

// A form that points at another word: an erhua or other variant, or a
// cross-reference. The word it points at is the one to learn first.
const VARIANT = /^(erhua |old |archaic |japanese |ancient |erroneous )?variant of\b|^see (also )?[\u3400-\u9fff]|^abbr\. (for|of)\b/i
const isVariant = (e: Raw) => e.definitions.length > 0 && e.definitions.every((d) => VARIANT.test(d.trim()))

/** Words to add: matches in characters, pinyin or meanings, the everyday
 *  word first. Words written in HSK characters (levels 1–6) are searched;
 *  `hsk` narrows to words on that official list (hsk.ts), the same rule the
 *  cards' badges follow. Ranking: how well the term matches, then whether
 *  the word is on the official lists (lower levels first) and how common it
 *  is in speech (SUBTLEX-CH film subtitles), shorter words first; a variant
 *  (小菜儿, erhua of 小菜) or a cross-reference comes after the word itself.
 *  The word pattern is compiled once per search, not per entry. */
/** A reading as one comparable string: no spaces (typed or the U+200B
 *  between syllables), lower case. Tone marks and numbers are kept, so a
 *  query is matched against the entry's form with the same kind of tones. */
const flat = (s: string | undefined) => (s ?? "").replace(/[\s\u200b]+/g, "").toLowerCase()
const hasMarks = (s: string) => /[\u0300-\u036f]/.test(s.normalize("NFD"))

export function search(d: Dict, term: string, hsk: number | "all", limit: number): Entry[] {
    term = term.trim().toLowerCase().replace(/\s+/g, " ")
    if (!term) return []
    const whole = new RegExp(`\\b${escapeRe(term)}\\b`, "i")
    const has = (s: string | undefined) => !!s && s.toLowerCase().includes(term)
    const isWhole = (s: string | undefined) => !!s && whole.test(s)
    // Pinyin as typed: "dian cai", "diancai", "dian3 cai4", "diǎn cài" all
    // read 点菜. Matched against the entry's reading in the same kind of
    // tones (none, numbers or marks), spaces ignored.
    const py = flat(term)
    const pyOf = (e: Raw) => (hasMarks(py) ? flat(e.pinyin) : /\d/.test(py) ? flat(e.pinyinTones) : flat(e.searchablePinyin))
    // English of several words: each a whole word in one meaning ("order
    // dishes" finds "to order dishes (in a restaurant)"), not only as a phrase.
    const words = term.split(" ").filter((w) => /[a-z]/.test(w))
    const wordRes = words.length > 1 ? words.map((w) => new RegExp(`\\b${escapeRe(w)}`, "i")) : []
    const allWords = (def: string) => wordRes.length > 0 && wordRes.every((r) => r.test(def))
    const scored: { i: number; score: number }[] = []
    d.raw.forEach((e, i) => {
        const chars = d.stats[i]?.hskLevel // its hardest character's level
        const official = levelOf(d, i)
        if (hsk !== "all" ? official !== hsk : !official && (!chars || chars > 6)) return
        if (/[a-zA-Z]/.test(e.simp)) return
        const reading = pyOf(e)
        const byReading = !!py && reading.includes(py)
        if (!(e.definitions.some(has) || e.definitions.some(allWords) || has(e.simp) || has(e.trad) || byReading)) return
        // How well it matches, in tiers: the term is the word, its reading or
        // one of its meanings (3); a whole word in a meaning, or every word
        // of the term in one (2); part of one (1). Within a tier, the
        // everyday word first.
        let tier = 0
        let place = 0 // the earlier the meaning it matches, the more it is what the word means
        if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term) tier = 4
        else if (isWhole(e.simp) || isWhole(e.trad) || (!!py && reading === py)) tier = 3
        e.definitions.forEach((def, k) => {
            // "how much?" is "how much": CEDICT marks a question word with "?".
            const low = def.toLowerCase().trim()
            const t = low.replace(/[?!.]+$/, "") === term ? 3 : isWhole(def) || allWords(def) ? 2 : low.includes(term) ? 1 : 0
            if (t > tier) [tier, place] = [t, 0]
            if (t === tier && t) place = Math.max(place, 120 / (k + 1) + (t === 3 && low.endsWith("?") ? 25 : 0))
        })
        if (!tier) tier = 1 // pinyin or characters in part
        const listed = official ? 100 + (7 - official) * 10 : 0
        const common = Math.log10((d.stats[i]?.movieWordCount || 0) + 1) * 15
        const variant = isVariant(e) ? 150 : 0
        scored.push({ i, score: tier * 1000 + place + listed + common - variant - e.simp.length * 15 })
    })
    return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ i }) => entryOf(d, i))
}

/** Words for a quiz's wrong answers: the same length as `simp`, on an
 *  official HSK list (that level, or any), in random order, up to `n`. */
export function pool(d: Dict, simp: string, hsk: number | undefined, n: number): Entry[] {
    const out: number[] = []
    d.raw.forEach((e, i) => {
        if (e.simp.length !== simp.length || e.simp === simp) return
        const level = levelOf(d, i) // official words only, as distractors
        if (!level || (hsk && level !== hsk)) return
        out.push(i)
    })
    for (let k = out.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1))
        ;[out[k], out[j]] = [out[j]!, out[k]!]
    }
    return out.slice(0, n).map((i) => entryOf(d, i))
}

/** One HSK level's words (the official list, hsk-words.ts), in its order,
 *  each as its common reading: as the topic lists choose (scripts/
 *  make-topics.ts pick), a word before a name (lowercase pinyin), a real
 *  meaning before a note ("variant of …"), the lowest level, and then the
 *  reading heard most. (A few phrases on the lists, 打篮球, aren't entries.) */
export function levelWords(d: Dict, level: number): Entry[] {
    if (!d.bySimp) {
        d.bySimp = new Map()
        d.raw.forEach((e, i) => {
            const list = d.bySimp!.get(e.simp)
            if (list) list.push(i)
            else d.bySimp!.set(e.simp, [i])
        })
    }
    const words = (HSK_LEVELS[level - 1] ?? "").split(" ").filter(Boolean)
    return words.flatMap((w) => {
        const best = [...(d.bySimp!.get(w) ?? [])].sort(
            (a, b) =>
                Number(/^[A-Z]/.test(d.raw[a]!.pinyin)) - Number(/^[A-Z]/.test(d.raw[b]!.pinyin)) ||
                Number(isMinorMeaning(d.raw[a]!.definitions[0] ?? "")) - Number(isMinorMeaning(d.raw[b]!.definitions[0] ?? "")) ||
                (d.stats[a]?.hskLevel ?? 99) - (d.stats[b]?.hskLevel ?? 99) ||
                // then the reading used more (要 yào before yāo; a word's own
                // counts are the same for each of its readings)
                (d.stats[b]?.pinyinFrequency ?? 0) - (d.stats[a]?.pinyinFrequency ?? 0),
        )[0]
        return best === undefined ? [] : [entryOf(d, best)]
    })
}
