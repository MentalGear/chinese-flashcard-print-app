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
