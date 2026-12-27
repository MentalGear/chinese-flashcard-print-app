// The card's pinyin as Kokoro v1.1-zh's phonemes (see kokoro.ts).
// Kept apart so it can be tested without a browser.
//
// kokoro-zh-v11.json has one entry per syllable and tone in the dictionary,
// made with the converter Kokoro v1.1-zh was trained with (misaki's
// ZHFrontend: a bopomofo initial, a final, the tone digit; 谢 xiè → ㄒㄝ4).
// That converter also changes tones the way they are spoken (tone sandhi),
// and the model learned the changed tones; the dictionary gives each
// syllable's own tone, so sandhi() makes the same changes here.

const MARKS: Record<string, string> = { "\u0304": "1", "\u0301": "2", "\u030C": "3", "\u0300": "4" }
/** A syllable with tone marks (nǚ) as the table's key (nv3). */
export function tone3(syl: string): string {
    let tone = "5"
    let base = ""
    for (const ch of syl.normalize("NFD").toLowerCase()) {
        if (MARKS[ch]) tone = MARKS[ch]!
        else if (ch === "\u0308") base += ":"
        else base += ch
    }
    return base.replace(/u:/g, "v").replace(/ü/g, "v") + tone
}

/** The card's pinyin as the table's syllables (shui3), or null if a part
 *  isn't pinyin the table knows. Unspaced pinyin (nǐhǎo) is split into
 *  syllables, longest first, backing off where the rest wouldn't parse. */
export function syllablesFor(pinyin: string, table: Record<string, string>): string[] | null {
    const out: string[] = []
    for (const part of pinyin.normalize("NFC").split(/[\s\u200b'’·,\-]+/).filter(Boolean)) {
        const chars = [...part]
        const memo = new Map<number, string[] | null>()
        const parse = (i: number): string[] | null => {
            if (i === chars.length) return []
            if (memo.has(i)) return memo.get(i)!
            let found: string[] | null = null
            for (let len = Math.min(6, chars.length - i); len >= 1 && !found; len--) {
                const key = tone3(chars.slice(i, i + len).join(""))
                if (table[key] === undefined) continue
                const rest = parse(i + len)
                if (rest) found = [key, ...rest]
            }
            memo.set(i, found)
            return found
        }
        const syllables = parse(0)
        if (!syllables) return null
        out.push(...syllables)
    }
    return out.length ? out : null
}

/** Tones as spoken in a word: the rules misaki's ToneSandhi applies within
 *  one word. 不 before a fourth tone is bú; 一 before a fourth tone is yí,
 *  before the others yì, but stays yī last, as a number after 第, and is
 *  neutral between a doubled verb (看一看); a run of third tones is said
 *  as second tones up to the last (展览馆 zhán lán guǎn). The characters
 *  tell 不 and 一 apart from other bu and yi, so they are used only when
 *  there is one per syllable. */
export function sandhi(syllables: string[], hanzi = ""): string[] {
    const s = [...syllables]
    const chars = [...hanzi]
    const aligned = chars.length === s.length
    const tone = (i: number) => s[i]?.slice(-1)
    const retone = (i: number, t: string) => (s[i] = s[i]!.slice(0, -1) + t)
    if (aligned) {
        for (let i = 0; i < s.length; i++) {
            if (chars[i] === "不" && tone(i) === "4" && tone(i + 1) === "4") retone(i, "2")
            if (chars[i] === "一" && tone(i) === "1" && i + 1 < s.length && chars[i - 1] !== "第") {
                if (i > 0 && chars[i - 1] === chars[i + 1]) retone(i, "5")
                else retone(i, tone(i + 1) === "4" || tone(i + 1) === "5" ? "2" : "4")
            }
        }
    }
    // judged on the syllables' own tones, so 3-3-3 is 2-2-3, as misaki has it
    for (let i = 0; i < s.length - 1; i++) if (syllables[i]!.endsWith("3") && syllables[i + 1]!.endsWith("3")) retone(i, "2")
    return s
}

/** The card's pinyin (and characters) as Kokoro's phonemes; null if a part
 *  isn't pinyin the table knows, so nothing wrong is said. */
export function phonemesFor(pinyin: string, table: Record<string, string>, hanzi = ""): string | null {
    const syllables = syllablesFor(pinyin, table)
    if (!syllables) return null
    return sandhi(syllables, hanzi).map((k) => table[k]).join("")
}
