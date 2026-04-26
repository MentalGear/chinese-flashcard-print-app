import dict from './spanish-dict.json'
import type { LanguagePack, DictEntry } from '$lib/language-pack'

type SpanishEntry = { en: string; es: string; level: number }

const entries = dict as SpanishEntry[]

// CEFR levels map to numeric 1–6 (A1=1, A2=2, B1=3, B2=4, C1=5, C2=6)
const CEFR_LABELS: Record<number, string> = {
	1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2', 5: 'C1', 6: 'C2'
}

function spanishSearch(term: string, limit = 100): DictEntry[] {
	term = term.toLowerCase().trim()
	if (!term) return []

	const scored = entries
		.map((e) => {
			const enLow = e.en.toLowerCase()
			const esLow = e.es.toLowerCase()
			let score = 0
			if (enLow === term || esLow === term) score += 500
			else if (enLow.startsWith(term) || esLow.startsWith(term)) score += 200
			else if (enLow.includes(term) || esLow.includes(term)) score += 50
			else return null
			// prefer easier words
			score += (7 - e.level) * 10
			return { e, score }
		})
		.filter((r): r is NonNullable<typeof r> => r !== null)
		.sort((a, b) => b.score - a.score)

	return scored.slice(0, limit).map(({ e }): DictEntry => ({
		front: e.en,
		phonetic: '',
		translations: [e.es],
		difficulty: e.level
	}))
}

function getEntry(front: string, _phonetic: string): DictEntry | undefined {
	const e = entries.find((x) => x.en === front)
	if (!e) return undefined
	return { front: e.en, phonetic: '', translations: [e.es], difficulty: e.level }
}

// ── Definition scoring ─────────────────────────────────────────────────────────

const FILLER_WORDS = new Set([
	'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'a', 'en', 'con', 'por', 'para'
])

const ACCENT_MAP: Record<string, string> = {
	á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n'
}

function stripAccents(s: string): string {
	return s.replace(/[áéíóúüñ]/g, (c) => ACCENT_MAP[c] ?? c)
}

function normalizeWords(text: string): string[] {
	return text
		.toLowerCase()
		.split(/\s+/)
		.map((w) => w.replace(/[^a-záéíóúüñ]/g, ''))
		.filter((w) => w.length > 0 && !FILLER_WORDS.has(w))
}

function scoreTranslation(input: string, correct: string): 0 | 0.5 | 1 {
	const inputWords = normalizeWords(input)
	const correctWords = normalizeWords(correct)
	// Exact match (accents included)
	if (inputWords.join(' ') === correctWords.join(' ')) return 1
	const matched = inputWords.filter((w) => correctWords.includes(w)).length
	const ratio = matched / Math.max(correctWords.length, 1)
	if (ratio >= 0.8) return 1
	if (ratio >= 0.5) return 0.5
	// Accent-insensitive retry: correct word typed but missing/wrong accent → half credit
	const inputStripped = inputWords.map(stripAccents)
	const correctStripped = correctWords.map(stripAccents)
	if (inputStripped.join(' ') === correctStripped.join(' ')) return 0.5
	const matchedStripped = inputStripped.filter((w) => correctStripped.includes(w)).length
	const ratioStripped = matchedStripped / Math.max(correctStripped.length, 1)
	if (ratioStripped >= 0.8) return 0.5
	return 0
}

// ── Accent input ──────────────────────────────────────────────────────────────

const ACUTE_MAP: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }

function applyAccent(char: string, tone: string | number): string {
	const c = char.toLowerCase()
	if (tone === '´') return ACUTE_MAP[c] ?? char
	if (tone === '~') return c === 'n' ? 'ñ' : char
	return char
}

// ── Font sizing ────────────────────────────────────────────────────────────────

function frontFontSize(content: string): { print: string; ui: string } {
	const len = content.length
	if (len > 10) return { print: '2rem', ui: 'calc(2rem * 0.8)' }
	if (len > 6) return { print: '3rem', ui: 'calc(3rem * 0.8)' }
	return { print: '4rem', ui: 'calc(4rem * 0.8)' }
}

// ── Pack export ────────────────────────────────────────────────────────────────

export const spanishPack: LanguagePack = {
	id: 'spanish',
	name: 'Spanish',
	search: spanishSearch,
	getEntry,
	difficultyBands: [1, 2, 3, 4, 5, 6].map((n) => ({
		value: String(n),
		label: CEFR_LABELS[n]
	})),
	difficultyLabel: 'CEFR',
	// No scorePhonetic — Spanish cards have no phonetic field
	scoreTranslation,
	accentBar: [
		{ tone: '´', label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="17" x2="19" y2="3"/></svg>` },
		{ tone: '~', label: `<svg viewBox="0 0 24 20" width="32" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M3 10 Q7 5,12 10 Q17 15,21 10"/></svg>` }
	],
	accentBarAnswerTypes: ['translation'],
	applyAccent,
	frontFontSize,
	labels: {
		frontField: 'Word',
		phoneticField: '',
		translationField: 'Spanish',
		searchPlaceholder: 'Search English or Spanish…',
		emptyStateTitle: 'Type to Search',
		emptyStateBody: 'Find words to add them to your collection.'
	}
}
