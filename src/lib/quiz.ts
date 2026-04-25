import type { Card, Collection } from '$lib/types'
import type { LanguagePack } from '$lib/language-pack'
import { getPack } from '$lib/language-packs'

export interface QuizConfig {
	collectionName: string | 'all'
	itemFraction: 'all' | number
	mode: 'multiple-choice' | 'writing' | 'both'
	answerType: 'phonetic' | 'translation' | 'both'
	repeatWrong: boolean
}

export interface QuizItem {
	card: Card
	collectionName: string
	questionType: 'multiple-choice' | 'writing'
	answerType: 'phonetic' | 'translation'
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

export function getDistractors(correct: Card, pool: Card[], count = 3, answerType?: 'phonetic' | 'translation'): Card[] {
	const correctLabel = answerType === 'phonetic'
		? (correct.customPhonetic || correct.phonetic)
		: (correct.customTranslation || correct.translation)
	const others = pool.filter((c) => {
		if (c.id === correct.id) return false
		if (answerType) {
			const label = answerType === 'phonetic'
				? (c.customPhonetic || c.phonetic)
				: (c.customTranslation || c.translation)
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

		const itemPack = getPack(collections[entry.collectionName]?.lang ?? 'chinese')
		const packHasPhonetic = !!itemPack.scorePhonetic

		let answerType: 'phonetic' | 'translation'
		if (!packHasPhonetic) {
			answerType = 'translation'
		} else if (config.answerType === 'both') {
			answerType = pickRandom() ? 'phonetic' : 'translation'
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

export function getAnswerValue(card: Card, answerType: 'phonetic' | 'translation'): string {
	if (answerType === 'phonetic') return card.customPhonetic || card.phonetic
	return card.customTranslation || card.translation
}

export function scoreAnswer(
	input: string,
	correct: string,
	answerType: 'phonetic' | 'translation',
	pack: LanguagePack
): 0 | 0.5 | 1 {
	if (answerType === 'phonetic') {
		return pack.scorePhonetic ? pack.scorePhonetic(input, correct) : 0
	}
	return pack.scoreTranslation(input, correct)
}

export function saveItemScore(card: Card & { quizScore?: CardQuizScore }, score: 0 | 0.5 | 1): void {
	if (!card.quizScore) {
		card.quizScore = { scores: [], lastQuizzedAt: Date.now() }
	}
	card.quizScore.scores.push(score)
	if (card.quizScore.scores.length > 10) {
		card.quizScore.scores = card.quizScore.scores.slice(-10)
	}
	card.quizScore.lastQuizzedAt = Date.now()
}

export function computeItemDifficulty(result: {
	score: 0 | 0.5 | 1
	timeSpent: number
	attempts: number
}): number {
	return (1 - result.score) * 2 + (result.attempts - 1) * 0.5 + result.timeSpent / 10000
}
