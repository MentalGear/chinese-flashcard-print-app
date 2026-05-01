import { getAllEntries, lookupByChar, getDefinitions, stripTones, type DictEntry } from '$lib/dictionary.svelte'
import type { LanguagePack, DictEntry as PackEntry } from '$lib/language-pack'

// ── Entry → PackEntry adapter ─────────────────────────────────────────────────

function toPackEntry(e: DictEntry): PackEntry {
	return {
		front: e.char_content,
		phonetic: e.pinyin ?? '',
		translations: getDefinitions(e),
		altForms: e.detail && (e.detail as any).trad_or_simp_alternate_char
			? [(e.detail as any).trad_or_simp_alternate_char as string]
			: undefined,
		searchTokens: e.pinyin ? [stripTones(e.pinyin)] : undefined,
		difficulty: e.hsk_level
	}
}

// ── Search helpers ────────────────────────────────────────────────────────────

const isSubstringMatch = (text: string, term: string) =>
	text && text.toLowerCase().includes(term)

const isWholeWordMatch = (str: string, term: string) => {
	if (!str) return false
	const escaped = term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
	return str.match(new RegExp('\\b' + escaped + '\\b', 'i')) != null
}

const latinRegex = /[a-zA-Z]/

function chineseSearch(term: string, limit = 100): PackEntry[] {
	term = term.toLowerCase()
	const stripped = stripTones(term)
	const entries = getAllEntries() as DictEntry[]

	const results = entries
		.filter((e) => {
			if (latinRegex.test(e.char_content)) return false
			const defs = getDefinitions(e)
			const pinyin = e.pinyin ?? ''
			const pinyinStripped = stripTones(pinyin.toLowerCase())
			return (
				defs.some((d) => isSubstringMatch(d, term)) ||
				isSubstringMatch(e.char_content, term) ||
				isSubstringMatch(e.gloss ?? '', term) ||
				isSubstringMatch(pinyin.toLowerCase(), term) ||
				isSubstringMatch(pinyinStripped, stripped)
			)
		})
		.map((e) => {
			let relevance = 0
			if (e.char_content.toLowerCase() === term) relevance += 500
			if (isWholeWordMatch(e.char_content, term)) relevance += 200
			const pinyin = e.pinyin ?? ''
			if (isWholeWordMatch(pinyin.toLowerCase(), term) ||
				isWholeWordMatch(stripTones(pinyin.toLowerCase()), stripped)) relevance += 100

			const defs = getDefinitions(e)
			defs.forEach((d, i) => {
				const dLow = d.toLowerCase()
				if (dLow === term) relevance += 300 / (i + 1)
				else if (isWholeWordMatch(d, term)) relevance += 50 / (i + 1)
				else if (isSubstringMatch(d, term)) relevance += 10 / (i + 1)
			})

			const commonality =
				(7 - (e.hsk_level || 7)) * 10 +
				Math.log10((e.prominence || 0) + 1) * 5
			const lengthPenalty = e.char_content.length * 15

			return { entry: e, score: relevance + commonality - lengthPenalty }
		})
		.sort((a, b) => b.score - a.score)

	// Deduplicate by char_content|pinyin
	const seen = new Set<string>()
	const deduped = results.filter((r) => {
		const key = r.entry.char_content + '|' + (r.entry.pinyin ?? '')
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})

	return deduped.slice(0, limit).map((r) => toPackEntry(r.entry))
}

// ── Tone scoring ──────────────────────────────────────────────────────────────

const TONE_STRIP_MAP: Record<string, string> = {
	ā: 'a', á: 'a', ǎ: 'a', à: 'a',
	ē: 'e', é: 'e', ě: 'e', è: 'e',
	ī: 'i', í: 'i', ǐ: 'i', ì: 'i',
	ō: 'o', ó: 'o', ǒ: 'o', ò: 'o',
	ū: 'u', ú: 'u', ǔ: 'u', ù: 'u',
	ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü'
}

const TONE_NUMBER_MAP: Record<string, Record<number, string>> = {
	a: { 1: 'ā', 2: 'á', 3: 'ǎ', 4: 'à' },
	e: { 1: 'ē', 2: 'é', 3: 'ě', 4: 'è' },
	i: { 1: 'ī', 2: 'í', 3: 'ǐ', 4: 'ì' },
	o: { 1: 'ō', 2: 'ó', 3: 'ǒ', 4: 'ò' },
	u: { 1: 'ū', 2: 'ú', 3: 'ǔ', 4: 'ù' },
	ü: { 1: 'ǖ', 2: 'ǘ', 3: 'ǚ', 4: 'ǜ' }
}

function stripTonesLocal(s: string): string {
	return s.split('').map((ch) => TONE_STRIP_MAP[ch] ?? ch).join('')
}

function toneNumberToAccent(s: string): string {
	const normalized = s.replace(/u:/g, 'ü').replace(/v/g, 'ü')
	return normalized.replace(/([aeiouü])([1-4])/g, (_, vowel, toneStr) => {
		const tone = parseInt(toneStr, 10) as 1 | 2 | 3 | 4
		return TONE_NUMBER_MAP[vowel]?.[tone] ?? vowel
	})
}

function scorePhonetic(input: string, correct: string): 0 | 0.5 | 1 {
	const normalInput = input.trim().toLowerCase()
	const normalCorrect = correct.trim().toLowerCase()
	if (normalInput === normalCorrect) return 1
	const accentedInput = toneNumberToAccent(normalInput)
	if (accentedInput === normalCorrect) return 1
	if (stripTonesLocal(accentedInput) === stripTonesLocal(normalCorrect)) return 0.5
	return 0
}

export function applyToneToChar(char: string, tone: number | string): string {
	const map = TONE_NUMBER_MAP[char.toLowerCase()]
	if (!map) return char
	return map[tone as number] ?? char
}

// ── Definition scoring (shared with Spanish) ──────────────────────────────────

const FILLER_WORDS = new Set([
	'the', 'a', 'an', 'to', 'of', 'for', 'in', 'on', 'at', 'by', 'with', 'and', 'or', 'not'
])

function normalizeDefinitionWords(text: string): string[] {
	return text
		.toLowerCase()
		.split(/\s+/)
		.map((w) => w.replace(/[^a-z0-9]/g, ''))
		.filter((w) => w.length > 0 && !FILLER_WORDS.has(w))
}

function scoreAgainstDef(inputWords: string[], defWords: string[]): 0 | 0.5 | 1 {
	if (defWords.length === 0) return 0
	const matched = inputWords.filter((w) => defWords.includes(w)).length
	const ratio = matched / defWords.length
	if (ratio >= 0.8) return 1
	if (ratio >= 0.5) return 0.5
	return 0
}

function scoreTranslation(input: string, correctEnglish: string): 0 | 0.5 | 1 {
	const inputWords = normalizeDefinitionWords(input)
	const definitions = correctEnglish.split(/[;/]/).map((d) => d.trim()).filter(Boolean)
	let best: 0 | 0.5 | 1 = 0
	for (const def of definitions) {
		const defWords = normalizeDefinitionWords(def)
		const s = scoreAgainstDef(inputWords, defWords)
		if (s > best) best = s
		if (best === 1) break
	}
	return best
}

// ── Pack entry lookup ─────────────────────────────────────────────────────────

function getEntry(front: string, phonetic: string): PackEntry | undefined {
	const raw = lookupByChar(front) as DictEntry | null
	if (!raw || (phonetic && raw.pinyin !== phonetic)) return undefined
	return toPackEntry(raw)
}

// ── Font sizing ───────────────────────────────────────────────────────────────

function frontFontSize(content: string): { print: string; ui: string } {
	const count = content.length
	if (count > 4) return { print: '3.5rem', ui: 'calc(3.5rem * 0.8)' }
	if (count > 2) return { print: '5.5rem', ui: 'calc(5.5rem * 0.8)' }
	return { print: '7.5rem', ui: 'calc(7.5rem * 0.8)' }
}

// ── Pack export ───────────────────────────────────────────────────────────────

export const chinesePack: LanguagePack = {
	id: 'chinese',
	name: 'Chinese',
	search: chineseSearch,
	getEntry,
	difficultyBands: [1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `HSK ${n}` })),
	difficultyLabel: 'HSK',
	scorePhonetic,
	scoreTranslation,
	accentBar: [
		{ tone: 1, label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/></svg>` },
		{ tone: 2, label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="3" y1="17" x2="21" y2="3"/></svg>` },
		{ tone: 3, label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3,3 12,17 21,3"/></svg>` },
		{ tone: 4, label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="3" y1="3" x2="21" y2="17"/></svg>` },
		{ tone: 'n', label: `<svg viewBox="0 0 24 20" width="32" height="28"><circle cx="12" cy="10" r="2.5" fill="currentColor"/></svg>` }
	],
	accentBarAnswerTypes: ['phonetic'],
	applyAccent: applyToneToChar,
	frontFontSize,
	frontFontFamily: "'Noto Sans SC', 'Playfair Display', Georgia, serif",
	labels: {
		frontField: 'Hanzi',
		phoneticField: 'Pinyin',
		translationField: 'English',
		searchPlaceholder: 'Search characters, pinyin, or meaning…',
		emptyStateTitle: 'Type to Search',
		emptyStateBody: 'Find HSK characters to add them to your collection.'
	}
}
