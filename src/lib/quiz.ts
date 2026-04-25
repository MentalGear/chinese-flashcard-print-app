import type { Card, Collection } from '$lib/types'

export interface QuizConfig {
	collectionName: string | 'all'
	itemFraction: 'all' | number
	mode: 'multiple-choice' | 'writing' | 'both'
	answerType: 'pinyin' | 'definitions' | 'both'
	repeatWrong: boolean
}

export interface QuizItem {
	card: Card
	collectionName: string
	questionType: 'multiple-choice' | 'writing'
	answerType: 'pinyin' | 'definitions'
	attempts: number
	timeStarted: number
	timeSpent: number
	score: 0 | 0.5 | 1
	done: boolean
	isRepeat: boolean
	distractors: Card[]
}

export interface QuizSession {
	items: QuizItem[]
	currentIndex: number
	startedAt: number
	originPath: string
	finished: boolean
}

export interface CardQuizScore {
	scores: number[]
	lastQuizzedAt: number
}

const MAX_ITEMS = 40

function shuffle<T>(arr: T[]): T[] {
	const a = arr.slice()
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[a[i], a[j]] = [a[j], a[i]]
	}
	return a
}

function pickRandom(): boolean {
	return Math.random() < 0.5
}

export function getDistractors(correct: Card, pool: Card[], count = 3, answerType?: 'pinyin' | 'definitions'): Card[] {
	const correctLabel = answerType === 'pinyin'
		? (correct.customPinyin || correct.pinyin)
		: (correct.customEnglish || correct.english)
	const others = pool.filter((c) => {
		if (c.id === correct.id) return false
		if (answerType) {
			const label = answerType === 'pinyin'
				? (c.customPinyin || c.pinyin)
				: (c.customEnglish || c.english)
			if (label === correctLabel) return false
		}
		return true
	})
	const shuffled = shuffle(others)
	return shuffled.slice(0, count)
}

export function buildSession(
	config: QuizConfig,
	collections: Record<string, Collection>,
	originPath: string
): QuizSession {
	type PoolEntry = { card: Card; collectionName: string }
	let pool: PoolEntry[] = []

	if (config.collectionName === 'all') {
		for (const [name, col] of Object.entries(collections)) {
			for (const card of col.cards) {
				if (!card.hidden) pool.push({ card, collectionName: name })
			}
		}
	} else {
		const col = collections[config.collectionName]
		if (col) {
			for (const card of col.cards) {
				if (!card.hidden) pool.push({ card, collectionName: config.collectionName })
			}
		}
	}

	pool = shuffle(pool)

	if (config.itemFraction !== 'all') {
		const count = Math.max(1, Math.round(pool.length * config.itemFraction))
		pool = pool.slice(0, count)
	}

	if (pool.length > MAX_ITEMS) {
		pool = pool.slice(0, MAX_ITEMS)
	}

	const allCards = pool.map((e) => e.card)
	const forceWriting = pool.length < 4

	const items: QuizItem[] = pool.map((entry) => {
		let questionType: 'multiple-choice' | 'writing'
		if (forceWriting || config.mode === 'writing') {
			questionType = 'writing'
		} else if (config.mode === 'multiple-choice') {
			questionType = 'multiple-choice'
		} else {
			questionType = pickRandom() ? 'multiple-choice' : 'writing'
		}

		let answerType: 'pinyin' | 'definitions'
		if (config.answerType === 'both') {
			answerType = pickRandom() ? 'pinyin' : 'definitions'
		} else {
			answerType = config.answerType
		}

		const distractors =
			questionType === 'multiple-choice' ? getDistractors(entry.card, allCards, 3, answerType) : []

		return {
			card: entry.card,
			collectionName: entry.collectionName,
			questionType,
			answerType,
			attempts: 0,
			timeStarted: 0,
			timeSpent: 0,
			score: 0,
			done: false,
			isRepeat: false,
			distractors
		}
	})

	return {
		items,
		currentIndex: 0,
		startedAt: Date.now(),
		originPath,
		finished: false
	}
}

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

function stripTones(s: string): string {
	return s
		.split('')
		.map((ch) => TONE_STRIP_MAP[ch] ?? ch)
		.join('')
}

function toneNumberToAccent(s: string): string {
	// Replace vowel + tone digit sequences: e.g. "a3" → "ǎ", "u:2" → "ǘ"
	// Handle ü written as "u:" or "v"
	let normalized = s.replace(/u:/g, 'ü').replace(/v/g, 'ü')
	return normalized.replace(/([aeiouü])([1-4])/g, (_, vowel, toneStr) => {
		const tone = parseInt(toneStr, 10) as 1 | 2 | 3 | 4
		return TONE_NUMBER_MAP[vowel]?.[tone] ?? vowel
	})
}

export function scorePinyin(input: string, correct: string): 0 | 0.5 | 1 {
	const normalInput = input.trim().toLowerCase()
	const normalCorrect = correct.trim().toLowerCase()

	if (normalInput === normalCorrect) return 1

	// Convert tone-number notation in input to accented form before comparing
	const accentedInput = toneNumberToAccent(normalInput)
	if (accentedInput === normalCorrect) return 1

	// Strip tones and compare base letters
	if (stripTones(accentedInput) === stripTones(normalCorrect)) return 0.5

	return 0
}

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
	// ≥80% of definition words matched = full credit; ≥50% = partial credit
	if (ratio >= 0.8) return 1
	if (ratio >= 0.5) return 0.5
	return 0
}

export function scoreDefinition(input: string, correctEnglish: string): 0 | 0.5 | 1 {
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

export function saveItemScore(card: Card & { quizScore?: CardQuizScore }, answerType: 'pinyin' | 'definitions', score: 0 | 0.5 | 1): void {
	if (!card.quizScore) {
		card.quizScore = { scores: [], lastQuizzedAt: Date.now() }
	}
	card.quizScore.scores.push(score)
	if (card.quizScore.scores.length > 10) {
		card.quizScore.scores = card.quizScore.scores.slice(-10)
	}
	card.quizScore.lastQuizzedAt = Date.now()
}

export function applyTone(char: string, tone: 1 | 2 | 3 | 4): string {
	const map = TONE_NUMBER_MAP[char.toLowerCase()]
	if (!map) return char
	return map[tone] ?? char
}

export function computeItemDifficulty(result: {
	score: 0 | 0.5 | 1
	timeSpent: number
	attempts: number
}): number {
	return (1 - result.score) * 2 + (result.attempts - 1) * 0.5 + result.timeSpent / 10000
}
