// Pinyin tones: reading a syllable's tone mark, placing one, and making
// tone patterns that differ from a word's (the quiz's wrong answers).
// Pure, so it is tested directly (tests/pinyin.test.ts).

/** Syllables: the dictionary separates them with U+200B, people with spaces. */
export const syllables = (p: string) => p.split(/[\u200B\s]+/).filter(Boolean)
/** Pinyin with a space between syllables. */
export const readable = (p: string) => syllables(p).join(" ")
const OPTIONS = 4
const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
}

const MARKED: Record<string, string> = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" }
const UNMARK: Record<string, [string, number]> = {}
for (const [v, marks] of Object.entries(MARKED)) [...marks].forEach((m, i) => (UNMARK[m] = [v, i + 1]))

/** A syllable without its tone mark, and its tone (5: neutral). */
export function splitTone(syl: string): { base: string; tone: number } {
    let tone = 5
    const base = [...syl]
        .map((ch) => {
            const u = UNMARK[ch.toLowerCase()]
            if (!u) return ch
            tone = u[1]
            return ch === ch.toLowerCase() ? u[0] : u[0].toUpperCase()
        })
        .join("")
    return { base, tone }
}
/** Puts the tone mark where pinyin puts it: on a or e, on the o of "ou", else on the last vowel. */
export function markTone(base: string, tone: number): string {
    if (tone === 5) return base
    const lower = base.toLowerCase()
    let at = lower.search(/[ae]/)
    if (at < 0) at = lower.indexOf("ou")
    if (at < 0) {
        const vowels = [...lower.matchAll(/[aeiouü]/g)]
        at = vowels.length ? vowels[vowels.length - 1]!.index! : -1
    }
    if (at < 0) return base
    const v = lower[at]!
    const marked = MARKED[v]![tone - 1]!
    return base.slice(0, at) + (base[at] === v ? marked : marked.toUpperCase()) + base.slice(at + 1)
}
/** Other tone patterns for the same syllables, the answer excluded. */
export function toneVariants(pinyin: string, count = OPTIONS - 1): string[] {
    const syls = syllables(pinyin).map(splitTone)
    if (!syls.length) return []
    const answer = readable(pinyin)
    const out = new Set<string>()
    const build = (tones: number[]) => syls.map((s, i) => markTone(s.base, tones[i]!)).join(" ")
    const tones = syls.map((s) => s.tone)
    // Change one syllable, then two.
    for (let i = 0; i < syls.length; i++)
        for (let t = 1; t <= 4; t++) {
            if (t === tones[i]) continue
            const next = [...tones]
            next[i] = t
            out.add(build(next))
        }
    if (syls.length > 1)
        for (let i = 0; i < syls.length; i++)
            for (let j = i + 1; j < syls.length; j++)
                for (let t = 1; t <= 4; t++)
                    for (let u = 1; u <= 4; u++) {
                        if (t === tones[i] || u === tones[j]) continue
                        const next = [...tones]
                        next[i] = t
                        next[j] = u
                        out.add(build(next))
                    }
    out.delete(answer)
    return shuffle([...out]).slice(0, count)
}

