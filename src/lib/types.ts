export interface CardQuizScore {
	scores: number[]          // rolling last-10 scores (0 | 0.5 | 1)
	lastQuizzedAt: number
}

export interface Card {
	id: string
	simp: string
	pinyin: string
	english: string
	hsk?: number
	addedAt: number
	lastPrintedAt?: number
	hidden?: boolean
	customPinyin?: string
	customEnglish?: string
	notes?: string
	selectedDefs?: number[]
	definitionOverrides?: Record<number, string>
	quizScore?: CardQuizScore
}

export interface Collection {
	cards: Card[]
	lastModified: number
	createdAt: number
}

export interface AppData {
	collections: Record<string, Collection>
	archivedCollections: Record<string, Collection>
}
