// ── Which meanings a card shows ─────────────────────────────────────────────
// A dictionary entry can list a dozen meanings, the main ones first and
// notes about the word itself (a dialect use, a variant, a radical, another
// reading) among them. A card on screen shows the main ones, at most
// MAX_SHOWN, in their order; the rest are behind a "…" chip, and editing the
// card shows them all. That is the rule for a card whose meanings were never
// chosen (cardFace); once they are, the card shows exactly the chosen ones.
export const MAX_SHOWN = 4

// A meaning that is a note about the word rather than what it means.
const MINOR = [
    // A label for a register or region first: (Beijing dialect) …, (old) …,
    // (slang) …. A subject label is a real meaning: (computing) to suspend.
    // "(Taiwan pr. […]) able to bear" is a meaning with a reading note: shown.
    /^\((?![^)]*\bpr\.)(?:[^)]*\b)?(dialect|cantonese|tw|taiwan|old|archaic|classical|literary|slang|obsolete|vulgar|derog|euphemism|loanword)\b[^)]*\)/i,
    /^also (pr\.|pronounced|written|called)\b/i,
    /^(old |archaic |japanese |ancient |erroneous )?variant of\b/i,
    /^surname\b/i,
    /^abbr\. (for|of)\b/i,
    /^see (also )?[\u3400-\u9fff]/i, // a cross-reference (see 一下), not "see you again"
    /^used in\b/i,
    /^cl:/i,
    /^classifier for\b/i,
    /^(component|phonetic) in\b/i,
    /radical in chinese characters|kangxi radical|radical (number )?\d+/i,
]
export const isMinorMeaning = (m: string) => MINOR.some((re) => re.test(m.trim()))

/** Positions (in `all`) of the meanings to show, in order. The card and
 *  its editor both use this, so they show the same ones. */
export function shownIndices(all: string[]): number[] {
    const main = all.map((m, i) => i).filter((i) => !isMinorMeaning(all[i]!))
    // Only notes (a surname, say): show the first of them rather than nothing.
    return (main.length ? main : all.map((_, i) => i)).slice(0, MAX_SHOWN)
}
/** The meanings to show, in their order, and how many are left out. */
export function shownMeanings(all: string[]): { shown: string[]; hidden: number } {
    const shown = shownIndices(all).map((i) => all[i]!)
    return { shown, hidden: all.length - shown.length }
}

// ── A card's meanings ────────────────────────────────────────────────────────
// The one reading of a card's meanings, for everything that shows or uses
// them (cards, list, study, quiz, print, topics): the card's own edit, else
// the meanings picked from the dictionary, separated by "; ", with " (...)"
// at the end when some were left out when it was added.
const MORE = " (...)"
export function parseMeanings(text: string | undefined): { list: string[]; more: boolean } {
    let t = String(text ?? "").trim()
    const more = t.endsWith(MORE.trim())
    if (more) t = t.slice(0, -MORE.trim().length)
    return { list: t.split("; ").map((m) => m.trim()).filter(Boolean), more }
}
type HasMeanings = { customEnglish?: string; english?: string }
export const meaningsText = (c: HasMeanings) => c.customEnglish || c.english || ""
/** Every meaning on the card, in order. */
export const cardMeanings = (c: HasMeanings) => parseMeanings(meaningsText(c)).list
/** The meanings a person sees first: the card's face (cardFace). A prompt,
 *  a study card, an answer or a printed card uses these, never the chip's. */
export const cardMainMeanings = (c: HasMeanings) => cardFace(c).face

// ── The meanings a person chose, in their order ─────────────────────────────
// A card's meanings are one ordered list of lines: a dictionary meaning (its
// index in the entry) or one of the person's own (its text), interleaved as
// the person left them. `meaningLines` stores that list; `english` is its
// text, followed by every other meaning of the dictionary's, in its order,
// which wait behind the card's "…" chip: the minor ones (a measure word, a
// dialect use) and those past a new card's first few, but not those the
// person switched off, which the card no longer carries (`offDefs` names
// them; switched on again, they leave it). (Once only the minor ones were kept, so the chip held fewer than the
// editor showed as hidden: completedMeanings mends such cards.) The older
// fields (`selectedDefs`, `ownMeanings`) are written alongside, for versions
// that read only those.
export type Line = number | string
type CardLike = HasMeanings & { meaningLines?: unknown; selectedDefs?: unknown; ownMeanings?: unknown; definitionOverrides?: Record<string, string> }
const ownOf = (c: CardLike): string[] => (Array.isArray(c.ownMeanings) ? c.ownMeanings.filter((m): m is string => typeof m === "string") : [])
const sameMembers = <T>(a: T[], b: T[]) => a.length === b.length && JSON.stringify([...a].map(String).sort()) === JSON.stringify([...b].map(String).sort())

/** The card's chosen lines, when it has them and they still agree with the
 *  fields an older version writes (one that edited the card since would
 *  have changed those and left these behind: then they are not used). */
export function chosenLines(c: CardLike): Line[] | null {
    const lines = c.meaningLines
    if (!Array.isArray(lines) || !lines.length) return null
    if (!lines.every((l) => (Number.isInteger(l) && l >= 0) || (typeof l === "string" && l.trim()))) return null
    const nums = lines.filter((l): l is number => typeof l === "number")
    const own = lines.filter((l): l is string => typeof l === "string")
    if (Array.isArray(c.selectedDefs) ? !sameMembers(nums, c.selectedDefs) : nums.length > 0) return null
    if (!sameMembers(own, ownOf(c))) return null
    if (cardMeanings(c).length < lines.length) return null
    return lines as Line[]
}

// ── The dictionary's notation, for reading ─────────────────────────────────
// CC-CEDICT writes a word as traditional|simplified[pinyin] (间 as 間|间[jiān])
// and a measure word as "CL:" followed by such words. A person reads the
// simplified form and its pinyin in brackets; a measure word is not a
// meaning at all but a fact about the noun, shown on its own line.
const isMeasure = (m: string) => /^cl:/i.test(m.trim())
const CJK = "[\u3400-\u9fff\uf900-\ufaff]+"
const WORD = new RegExp(`(?:${CJK}\\|)?(${CJK})(?:\\[([^\\]]+)\\])?`, "g")
/** One meaning in plain words: 為|为 → 为, 盤|盘[pán] → 盘 (pán). */
export const readableMeaning = (m: string) => m.replace(WORD, (_, simp: string, py?: string) => (py ? `${simp} (${py})` : simp))
/** A word's measure words, from its meanings ("CL:杯[bēi],壺|壶[hú]"). */
export function measureWords(c: HasMeanings): { word: string; pinyin: string }[] {
    const out: { word: string; pinyin: string }[] = []
    for (const m of cardMeanings(c).filter(isMeasure))
        for (const x of m.replace(/^cl:\s*/i, "").matchAll(WORD)) if (!out.some((o) => o.word === x[1])) out.push({ word: x[1]!, pinyin: x[2] ?? "" })
    return out
}
/** A list of meanings as shown: measure words out, notation made plain. */
export const shownList = (list: string[]) => list.filter((m) => !isMeasure(m)).map(readableMeaning)

/** What a card shows: `face`, its meanings in order, and `rest`, those
 *  behind its "…" chip. Chosen lines are the face, whole and in their
 *  order; the chip holds the meanings stored after them. A card
 *  that never chose (added before choosing was kept, or from a topic list)
 *  shows its own meanings and its main dictionary ones, at most MAX_SHOWN. */
export function cardFace(c: CardLike): { face: string[]; rest: string[] } {
    const { face, rest } = cardFaceRaw(c)
    // measure words have their own line (measureWords); the notation is made plain
    return { face: shownList(face), rest: shownList(rest) }
}
function cardFaceRaw(c: CardLike): { face: string[]; rest: string[] } {
    const list = cardMeanings(c)
    const lines = chosenLines(c)
    if (lines) return { face: list.slice(0, lines.length), rest: list.slice(lines.length) }
    // A word not in the dictionary: every meaning is the person's own.
    if (c.customEnglish) return { face: list, rest: [] }
    const own = new Set(ownOf(c))
    const dict = list.map((_, i) => i).filter((i) => !own.has(list[i]!))
    const keep = new Set(shownIndices(dict.map((i) => list[i]!)).map((k) => dict[k]!))
    const onFace = (m: string, i: number) => own.has(m) || keep.has(i)
    return { face: list.filter(onFace), rest: list.filter((m, i) => !onFace(m, i)) }
}

/** A card's meanings as written from its lines: the fields to store.
 *  `off`: the dictionary meanings the person switched off (kept off the
 *  chip too). */
export function composeMeanings(defs: string[], overrides: Record<number, string>, lines: Line[], off: Iterable<number> = []) {
    const text = (l: Line) => (typeof l === "number" ? overrides[l] || defs[l] || "" : l)
    const on = new Set(lines.filter((l): l is number => typeof l === "number"))
    const switchedOff = [...new Set(off)].filter((i) => !on.has(i) && i < defs.length).sort((a, b) => a - b)
    const gone = new Set(switchedOff)
    // Every other dictionary meaning left off the face: behind the chip.
    const extras = defs.map((_, i) => i).filter((i) => !on.has(i) && !gone.has(i))
    let english = [...lines.map(text), ...extras.map(text)].join("; ")
    if (on.size + extras.length < defs.length) english += " (...)"
    return {
        english,
        meaningLines: [...lines],
        selectedDefs: [...on],
        ownMeanings: lines.filter((l): l is string => typeof l === "string"),
        ...(switchedOff.length ? { offDefs: switchedOff } : {}),
    }
}

/** A new card's meanings from its dictionary entry: the first main ones on
 *  its face, the rest behind its chip. */
export const newCardMeanings = (defs: string[]) => composeMeanings(defs, {}, shownIndices(defs))

/** The editor's lines for a card: `on`, the face in its order (a dictionary
 *  index or an own text), and `off`, the dictionary's other meanings, in the
 *  dictionary's order. A card that never chose: its face, matched to the
 *  dictionary by text (an unmatched one is the person's own). */
export function editorLines(c: CardLike, defs: string[]): { on: Line[]; off: number[] } {
    const overrides = c.definitionOverrides ?? {}
    let on: Line[]
    const lines = chosenLines(c)
    if (lines) on = lines.filter((l) => typeof l === "string" || l < defs.length)
    else {
        const own = ownOf(c)
        const used = new Set<number>()
        // the stored text, not the readable one: it is matched to the dictionary's
        on = cardFaceRaw(c).face.map((m) => {
            const k = own.indexOf(m)
            if (k !== -1) {
                own.splice(k, 1)
                return m
            }
            const i = defs.findIndex((d, i) => !used.has(i) && (overrides[i] || d).trim() === m.trim())
            if (i === -1) return m
            used.add(i)
            return i
        })
    }
    const onSet = new Set(on.filter((l): l is number => typeof l === "number"))
    return { on, off: defs.map((_, i) => i).filter((i) => !onSet.has(i)) }
}

/** A card stored when only the dictionary's minor meanings went behind its
 *  chip ("(...)" at the end: some were left out): its meanings composed
 *  again from its own lines, so the chip holds every one the editor shows
 *  as hidden. Its face stays as it was. Null when there is nothing to mend
 *  (a card of the person's own words, or one already whole). */
export function completedMeanings(c: CardLike, defs: string[]): ReturnType<typeof composeMeanings> | null {
    if (c.customEnglish || !defs.length || !parseMeanings(c.english).more) return null
    const lines = editorLines(c, defs).on
    if (!lines.length) return null
    const off = Array.isArray((c as any).offDefs) ? ((c as any).offDefs as number[]) : []
    const fields = composeMeanings(defs, c.definitionOverrides ?? {}, lines, off)
    return fields.english === c.english ? null : fields
}
