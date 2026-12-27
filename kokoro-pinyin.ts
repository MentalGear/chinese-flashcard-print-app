// The card's pinyin as Kokoro v1.0's phonemes, through kokoro-zh-v1.json
// (see kokoro.ts). Kept apart so it can be tested without a browser.
// ── pinyin → Kokoro phonemes ────────────────────────────────────────────────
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
/** The card's pinyin as Kokoro's phonemes, syllable by syllable; null if a
 *  part isn't pinyin the table knows. Unspaced pinyin (nǐhǎo) is split into
 *  syllables, longest first, backing off where the rest wouldn't parse. */
export function phonemesFor(pinyin: string, table: Record<string, string>): string | null {
    const out: string[] = []
    for (const part of pinyin.normalize("NFC").split(/[\s\u200b'’·,\-]+/).filter(Boolean)) {
        const chars = [...part]
        const memo = new Map<number, string[] | null>()
        const parse = (i: number): string[] | null => {
            if (i === chars.length) return []
            if (memo.has(i)) return memo.get(i)!
            let found: string[] | null = null
            for (let len = Math.min(6, chars.length - i); len >= 1 && !found; len--) {
                const ipa = table[tone3(chars.slice(i, i + len).join(""))]
                if (ipa === undefined) continue
                const rest = parse(i + len)
                if (rest) found = [ipa, ...rest]
            }
            memo.set(i, found)
            return found
        }
        const syllables = parse(0)
        if (!syllables) return null
        out.push(syllables.join(""))
    }
    return out.length ? out.join("") : null
}
