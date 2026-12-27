// Pinyin tones: reading a syllable's tone mark, placing one, and making
// tone patterns that differ from a word's (the quiz's wrong answers).
// Pure, so it is tested directly (tests/pinyin.test.ts).

// ── Syllables ───────────────────────────────────────────────────────────────
// Pinyin is shown a syllable at a time, one per character (zǎo shang hǎo,
// not zǎoshanghǎo): easier to read, and each syllable lines up with its
// character and its tone. The dictionary separates syllables with U+200B;
// people type spaces, apostrophes (xī'ān), or nothing (nǐhǎo), so a run of
// letters is split against the syllables of Mandarin.

/** Every syllable of Mandarin, without tones (those the dictionary uses). */
const SYLLABLES = new Set(
    (
    "a ai an ang ao ba bai ban bang bao bei ben beng bi bia bian biao bie bin bing biu bo bu ca cai " +
    "can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai " +
    "chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng " +
    "di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen " +
    "feng fiao fo fou fu ga gai gan gang gao ge gei gen geng ging gong gou gu gua guai guan guang gui " +
    "gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo ji jia " +
    "jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong " +
    "kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao " +
    "lie lin ling liu lo long lou lu luan lun luo lü lüe ma mai man mang mao me mei men meng mi mian " +
    "miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin " +
    "ning niu nong nou nu nuan nun nuo nü nüe o ou pa pai pan pang pao pei pen peng pi pian piao pie " +
    "pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re " +
    "ren reng ri rong rou ru ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang " +
    "shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan " +
    "sui sun suo ta tai tan tang tao te tei teng ti tian tiao tie ting tong tou tu tuan tui tun tuo " +
    "wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun " +
    "ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng " +
    "zha zhai zhan zhang zhao zhe zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun " +
    "zhuo zi zong zou zu zuan zui zun zuo"
    ).split(" "),
)
const MAX_SYLLABLE = 6 // zhuang, chuang, shuang

/** One run of letters as syllables, longest first and backing off where
 *  the rest would not split (jìniàn: jì niàn, as "jìn" leaves "iàn"); a
 *  syllable carries one tone mark at most (xīān: xī ān). Unchanged when it
 *  isn't pinyin (OK, a name in letters). */
function splitRun(run: string): string[] {
    const chars = [...run]
    const base = chars.map((ch) => {
        const b = splitTone(ch).base.toLowerCase()
        return b === "v" ? "ü" : b
    })
    const marked = chars.map((ch) => splitTone(ch).tone !== 5)
    const memo = new Map<number, number[] | null>()
    const ends = (i: number): number[] | null => {
        if (i === chars.length) return []
        if (memo.has(i)) return memo.get(i)!
        let found: number[] | null = null
        for (let len = Math.min(MAX_SYLLABLE, chars.length - i); len >= 1 && !found; len--) {
            if (!SYLLABLES.has(base.slice(i, i + len).join(""))) continue
            if (marked.slice(i, i + len).filter(Boolean).length > 1) continue
            const rest = ends(i + len)
            if (rest) found = [i + len, ...rest]
        }
        memo.set(i, found)
        return found
    }
    const cuts = ends(0)
    if (!cuts) return [run]
    let at = 0
    return cuts.map((end) => chars.slice(at, (at = end)).join(""))
}
/** A written chunk's syllables: its letters split, any punctuation around
 *  them kept on the first and last syllable (bǎi, → bǎi,). */
function splitChunk(chunk: string): string[] {
    const m = chunk.match(/^([^\p{L}]*)([\p{L}\u0300-\u036f]+)([^\p{L}]*)$/u)
    if (!m) return [chunk]
    const parts = splitRun(m[2]!.normalize("NFC"))
    parts[0] = m[1] + parts[0]!
    parts[parts.length - 1] = parts[parts.length - 1]! + m[3]
    return parts
}
/** Syllables, however they were written (U+200B, spaces, apostrophes, none). */
export const syllables = (p: string) => p.split(/[\u200B\s'’]+/).filter(Boolean).flatMap(splitChunk)

/** How pinyin is shown (Settings → Appearance): a syllable at a time (zǎo
 *  shang hǎo, the default) or as words, as the dictionary writes it
 *  (zǎoshanghǎo). Kept in localStorage as PREF_KEYS.pinyin (prefs.ts); the
 *  dictionary worker, which has none, always splits. */
export type PinyinStyle = "syllables" | "words"
const STYLE_KEY = "chinese-cards-pinyin"
let style: PinyinStyle | null = null
export const pinyinStyle = (): PinyinStyle =>
    (style ??= typeof localStorage !== "undefined" && localStorage.getItem(STYLE_KEY) === "words" ? "words" : "syllables")
export function setPinyinStyle(s: PinyinStyle) {
    style = s
    try {
        localStorage.setItem(STYLE_KEY, s)
    } catch (err) {
        console.warn("Pinyin style not saved:", err)
    }
}
/** Draws something in a given style without keeping it (Settings' preview). */
export function withPinyinStyle<T>(s: PinyinStyle, draw: () => T): T {
    const was = pinyinStyle()
    style = s
    try {
        return draw()
    } finally {
        style = was
    }
}
/** Pinyin as shown: by syllable, or as written (the dictionary's U+200B
 *  between syllables of a word is invisible, so they read as one). */
export const readable = (p: string) => (pinyinStyle() === "words" ? p.replace(/\u200B/g, "").trim() : syllables(p).join(" "))
/** Two spellings of the same reading, spacing aside (zǎoshanghǎo, zǎo shang
 *  hǎo), whichever way pinyin is shown. */
export const sameReading = (a: string, b: string) => syllables(a).join(" ") === syllables(b).join(" ")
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

