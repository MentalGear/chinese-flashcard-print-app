import { browser } from '$app/environment'
import { goto } from '$app/navigation'
import type { AppData, Card, Collection } from '$lib/types'
import type { QuizConfig, QuizSession } from '$lib/quiz'
import { generateId } from '$lib/utils'
import { applyTheme, applyChineseFont } from '$lib/theme'
import { isIOS } from '$lib/utils'

const PRINT_SESSION_KEY = 'chinese-flashcard-print-session'
const PRINT_SESSION_TTL = 30 * 60 * 1000

// ── Core Data ────────────────────────────────────────────────────────────────
export const data = $state<AppData>({ collections: {}, archivedCollections: {} })
export const appReady = $state({ initialized: false })

// ── UI State ─────────────────────────────────────────────────────────────────
export const ui = $state({
	printSelectionMode: false,
	selectedCardIds: new Set<string>(),
	showHiddenCards: false,
	collectionListView: false,
	includeNotesInPrint: false,
	showCutLines: false,
	printSize: 'a6' as 'a6' | 'a8',
	printOrientation: 'portrait' as 'portrait' | 'landscape',
	pdfDownloadMode: false,
	pdfLoading: false,
	theme: 'aged-paper',
	chineseFont: 'default' as 'default' | 'noto',
	quizAccentArmed: null as null | 1 | 2 | 3 | 4,
})

// ── Quiz State ────────────────────────────────────────────────────────────────
export const quizConfig = $state<QuizConfig>({
	collectionName: 'all',
	itemFraction: 'all',
	mode: 'multiple-choice',
	answerType: 'pinyin',
	repeatWrong: true,
})

export const quizSession = $state<{ active: QuizSession | null }>({ active: null })

// ── Modal Visibility ──────────────────────────────────────────────────────────
export const modals = $state({
	addCard: false,
	editCard: false,
	confirm: false,
	collectionName: false,
	archivedOptions: false,
	archiveConfirm: false,
	deleteCollection: false,
	settings: false,
	pdfReady: false,
	quizStart: false,
	quizQuit: false,
	quizResults: false,
})

// ── Modal Context ─────────────────────────────────────────────────────────────
export const modalCtx = $state({
	editCardId: null as string | null,
	editCardCollectionName: null as string | null,
	confirmTitle: '',
	confirmDesc: '',
	confirmHanzi: '',
	confirmEnglish: '',
	confirmHint: '',
	confirmBtnLabel: 'Confirm',
	confirmAction: null as (() => void) | null,
	collectionModalName: null as string | null, // null = new, string = rename
	collectionModalCurrentName: null as string | null,
	archivedCollectionName: null as string | null,
	deleteCollectionName: null as string | null,
	archiveCollectionName: null as string | null,
	pdfBlobUrl: null as string | null,
	addCardStagedCards: [] as Card[]
})

// ── Modal helpers ─────────────────────────────────────────────────────────────
const QUIZ_MODALS = new Set<keyof typeof modals>(['quizQuit', 'quizResults', 'quizStart'])

export function openModal(key: keyof typeof modals): void {
	for (const k of Object.keys(modals) as (keyof typeof modals)[]) {
		modals[k] = false
	}
	modals[key] = true
}

export function closeAllModals(): void {
	for (const k of Object.keys(modals) as (keyof typeof modals)[]) {
		if (!QUIZ_MODALS.has(k)) modals[k] = false
	}
}

// ── Persistence ───────────────────────────────────────────────────────────────
export function saveQuizConfig(): void {
	if (!browser) return
	const { itemFraction, mode, answerType, repeatWrong } = quizConfig
	localStorage.setItem('chinese-flashcards-quiz-config', JSON.stringify({ itemFraction, mode, answerType, repeatWrong }))
}

export function saveState(): void {
	if (!browser) return
	localStorage.setItem(
		'chinese-flashcards-v2',
		JSON.stringify({
			collections: data.collections,
			archivedCollections: data.archivedCollections
		})
	)
}

// ── Init ──────────────────────────────────────────────────────────────────────
export function initStore(): void {
	if (!browser) return

	// Load theme + font
	const savedTheme = localStorage.getItem('chinese-flashcards-theme') ?? 'aged-paper'
	ui.theme = savedTheme
	applyTheme(savedTheme)

	const savedFont = (localStorage.getItem('chinese-flashcards-font') ?? 'default') as
		| 'default'
		| 'noto'
	ui.chineseFont = savedFont
	applyChineseFont(savedFont)

	// Load UI prefs
	ui.collectionListView = localStorage.getItem('chinese-flashcards-list-view') === '1'
	ui.includeNotesInPrint = localStorage.getItem('chinese-flashcards-print-notes') === '1'
	ui.showCutLines = localStorage.getItem('chinese-flashcards-cut-lines') === '1'
	ui.printSize = (localStorage.getItem('chinese-flashcards-print-size') as 'a6' | 'a8') ?? 'a6'
	ui.printOrientation =
		(localStorage.getItem('chinese-flashcards-print-orientation') as
			| 'portrait'
			| 'landscape') ?? 'portrait'

	if (isIOS()) {
		ui.pdfDownloadMode = true
	} else {
		ui.pdfDownloadMode = localStorage.getItem('chinese-flashcards-print-mode') === 'pdf'
	}

	// Load quiz config (collection is not persisted — set per entry point)
	const savedQuiz = localStorage.getItem('chinese-flashcards-quiz-config')
	if (savedQuiz) {
		try {
			const q = JSON.parse(savedQuiz)
			if (q.itemFraction !== undefined) quizConfig.itemFraction = q.itemFraction
			if (q.mode) quizConfig.mode = q.mode
			if (q.answerType) quizConfig.answerType = q.answerType
			if (q.repeatWrong !== undefined) quizConfig.repeatWrong = q.repeatWrong
		} catch { /* ignore */ }
	}

	// Load collections
	const saved = localStorage.getItem('chinese-flashcards-v2')
	if (saved) {
		try {
			const parsed = JSON.parse(saved)
			if (parsed.collections) {
				for (const k in parsed.collections) {
					const v = parsed.collections[k]
					data.collections[k] = Array.isArray(v)
						? { cards: v, lastModified: 0, createdAt: 0 }
						: v
				}
			}
			if (parsed.archivedCollections) {
				for (const k in parsed.archivedCollections) {
					const v = parsed.archivedCollections[k]
					data.archivedCollections[k] = Array.isArray(v)
						? { cards: v, lastModified: 0, createdAt: 0 }
						: v
				}
			}
		} catch {
			// ignore parse errors
		}
	} else {
		// Migrate from old format
		const old = localStorage.getItem('chinese-flashcards')
		if (old) {
			try {
				data.collections['Default'] = {
					cards: JSON.parse(old),
					lastModified: Date.now(),
					createdAt: Date.now()
				}
			} catch {
				// ignore
			}
		}
	}

	// ID migration
	let changed = false
	for (const map of [data.collections, data.archivedCollections]) {
		for (const col of Object.values(map)) {
			if (!col.createdAt) {
				col.createdAt = col.lastModified || Date.now()
				changed = true
			}
			for (const card of col.cards) {
				if (!card.id) {
					card.id = generateId()
					changed = true
				}
			}
		}
	}
	if (changed) saveState()
	appReady.initialized = true
}

// ── Getters ───────────────────────────────────────────────────────────────────
export function getCollection(name: string): Collection | undefined {
	return data.collections[name]
}

export function getCards(collectionName: string): Card[] {
	return data.collections[collectionName]?.cards ?? []
}

// ── Card Mutations ─────────────────────────────────────────────────────────────
export function commitAddCards(collectionName: string, staged: Card[]): void {
	if (!data.collections[collectionName]) return
	data.collections[collectionName].cards = staged
	data.collections[collectionName].lastModified = Date.now()
	saveState()
}

export function removeCard(collectionName: string, cardId: string): void {
	const col = data.collections[collectionName]
	if (!col) return
	const idx = col.cards.findIndex((c) => c.id === cardId)
	if (idx !== -1) {
		col.cards.splice(idx, 1)
		col.lastModified = Date.now()
		saveState()
	}
}

export function saveCardEdit(
	collectionName: string,
	cardId: string,
	updates: Partial<Card>
): void {
	const col = data.collections[collectionName]
	if (!col) return
	const card = col.cards.find((c) => c.id === cardId)
	if (!card) return
	Object.assign(card, updates)
	col.lastModified = Date.now()
	saveState()
}

export function toggleCardHidden(collectionName: string, cardId: string): void {
	const col = data.collections[collectionName]
	if (!col) return
	const card = col.cards.find((c) => c.id === cardId)
	if (!card) return
	card.hidden = !card.hidden
	col.lastModified = Date.now()
	saveState()
}

// ── Collection Mutations ──────────────────────────────────────────────────────
export function createCollection(name: string): void {
	if (data.collections[name]) return
	data.collections[name] = {
		cards: [],
		lastModified: Date.now(),
		createdAt: Date.now()
	}
	saveState()
}

export function renameCollection(oldName: string, newName: string): boolean {
	if (oldName === newName) return true
	if (data.collections[newName]) return false
	data.collections[newName] = data.collections[oldName]
	data.collections[newName].lastModified = Date.now()
	delete data.collections[oldName]
	saveState()
	return true
}

export function deleteCollection(name: string): void {
	delete data.collections[name]
	delete data.archivedCollections[name]
	saveState()
}

export function archiveCollection(name: string): void {
	if (!data.collections[name]) return
	data.archivedCollections[name] = data.collections[name]
	data.archivedCollections[name].lastModified = Date.now()
	delete data.collections[name]
	saveState()
	goto('/')
}

export function restoreCollection(name: string): void {
	if (!data.archivedCollections[name]) return
	data.collections[name] = data.archivedCollections[name]
	data.collections[name].lastModified = Date.now()
	delete data.archivedCollections[name]
	saveState()
}

export function duplicateCollection(name: string): string {
	let newName = name + ' (Copy)'
	let i = 1
	while (data.collections[newName]) newName = name + ' (Copy ' + ++i + ')'
	data.collections[newName] = JSON.parse(JSON.stringify(data.collections[name]))
	data.collections[newName].lastModified = Date.now()
	data.collections[newName].createdAt = Date.now()
	saveState()
	return newName
}

// ── Print Session ─────────────────────────────────────────────────────────────
export function startPrintSession(): void {
	if (!browser) return
	const existing = localStorage.getItem(PRINT_SESSION_KEY)
	let startedAt = Date.now()
	if (existing) {
		try {
			const parsed = JSON.parse(existing)
			if (Date.now() - parsed.startedAt < PRINT_SESSION_TTL) startedAt = parsed.startedAt
		} catch {
			// ignore
		}
	}
	localStorage.setItem(
		PRINT_SESSION_KEY,
		JSON.stringify({ selectedCardIds: [...ui.selectedCardIds], startedAt })
	)
}

export function updatePrintSession(): void {
	if (!browser) return
	const raw = localStorage.getItem(PRINT_SESSION_KEY)
	if (!raw) return
	try {
		const { startedAt } = JSON.parse(raw)
		localStorage.setItem(
			PRINT_SESSION_KEY,
			JSON.stringify({ selectedCardIds: [...ui.selectedCardIds], startedAt })
		)
	} catch {
		// ignore
	}
}

export function loadPrintSession(): string[] | null {
	if (!browser) return null
	const raw = localStorage.getItem(PRINT_SESSION_KEY)
	if (!raw) return null
	try {
		const { selectedCardIds, startedAt } = JSON.parse(raw)
		if (Date.now() - startedAt < PRINT_SESSION_TTL) return selectedCardIds as string[]
	} catch {
		// ignore
	}
	localStorage.removeItem(PRINT_SESSION_KEY)
	return null
}

export function clearPrintSession(): void {
	if (!browser) return
	localStorage.removeItem(PRINT_SESSION_KEY)
}

export function stampPrintedCards(collectionName: string): void {
	const col = data.collections[collectionName]
	if (!col) return
	let changed = false
	for (const card of col.cards) {
		if (card.hidden) continue
		if (!ui.printSelectionMode || ui.selectedCardIds.has(card.id)) {
			card.lastPrintedAt = Date.now()
			changed = true
		}
	}
	if (changed) saveState()
}

export function setPrintSelection(
	mode: 'new' | 'manual' | 'all',
	collectionName: string
): void {
	const cards = getCards(collectionName)
	if (mode === 'all') {
		ui.printSelectionMode = false
		ui.selectedCardIds = new Set(cards.map((c) => c.id))
	} else {
		ui.printSelectionMode = true
		ui.selectedCardIds = new Set()
		const saved = loadPrintSession()
		if (saved) {
			const validIds = new Set(cards.map((c) => c.id))
			for (const id of saved) {
				if (validIds.has(id)) ui.selectedCardIds.add(id)
			}
		} else if (mode === 'new') {
			const cutoff = Date.now() - PRINT_SESSION_TTL
			for (const c of cards) {
				if (!c.lastPrintedAt || c.lastPrintedAt >= cutoff) ui.selectedCardIds.add(c.id)
			}
		}
		startPrintSession()
	}
}

export function cancelPrintSelection(): void {
	clearPrintSession()
	ui.printSelectionMode = false
	ui.selectedCardIds = new Set()
}
