export interface CardQuizScore {
	scores: number[]          // rolling last-10 scores (0 | 0.5 | 1)
	lastQuizzedAt: number
}

export interface Card {
	id: string
	front: string             // hanzi / Spanish word / English cue
	phonetic: string          // pinyin / IPA / "" if not used
	translation: string       // definition / meaning in target language
	difficulty?: number       // numeric level (HSK 1-6, CEFR 1-6, etc.)
	addedAt: number
	lastPrintedAt?: number
	hidden?: boolean
	customPhonetic?: string
	customTranslation?: string
	notes?: string
	selectedDefs?: number[]
	definitionOverrides?: Record<number, string>
	quizScore?: CardQuizScore
}

export interface Collection {
	cards: Card[]
	lang: string              // 'chinese' | 'spanish' — defaults to 'chinese'
	lastModified: number
	createdAt: number
}

export interface AppData {
	collections: Record<string, Collection>
	archivedCollections: Record<string, Collection>
}
