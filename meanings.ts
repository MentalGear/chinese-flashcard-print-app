// ── Which meanings a card shows ─────────────────────────────────────────────
// A dictionary entry can list a dozen meanings, the main ones first and
// notes about the word itself (a dialect use, a variant, a radical, another
// reading) among them. A card on screen shows the main ones, at most
// MAX_SHOWN, in their order; the rest are behind a "…" chip, and editing the
// card shows them all. Printing keeps every meaning (print-fit.ts fits them).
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
/** The meanings a person sees first: the main ones, at most MAX_SHOWN. A
 *  prompt, a study card or an answer uses these, never the notes. */
export const cardMainMeanings = (c: HasMeanings) => shownMeanings(cardMeanings(c)).shown
