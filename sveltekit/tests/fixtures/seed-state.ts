import type { Page } from '@playwright/test'

export async function seedCollections(
	page: Page,
	collections: Record<string, { cards: any[]; lastModified: number; createdAt: number }>,
	archivedCollections: Record<
		string,
		{ cards: any[]; lastModified: number; createdAt: number }
	> = {}
) {
	await page.goto('/')
	await page.evaluate(
		(data) => {
			localStorage.setItem('chinese-flashcards-v2', JSON.stringify(data))
		},
		{ collections, archivedCollections }
	)
	await page.reload()
}

export function makeCollection(cards: any[] = []) {
	return { cards, lastModified: Date.now(), createdAt: Date.now() }
}

export function makeCard(overrides: Partial<any> = {}) {
	return {
		id: crypto.randomUUID(),
		simp: '你好',
		pinyin: 'nǐ hǎo',
		english: 'hello; hi',
		hsk: 1,
		addedAt: Date.now(),
		...overrides
	}
}
