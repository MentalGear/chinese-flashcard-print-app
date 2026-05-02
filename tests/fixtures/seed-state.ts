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
	return { cards, lang: 'chinese', lastModified: Date.now(), createdAt: Date.now() }
}

export function makeCard(overrides: Partial<any> = {}) {
	return {
		id: crypto.randomUUID(),
		front: '你好',
		phonetic: 'nǐ hǎo',
		translation: 'hello; hi',
		difficulty: 1,
		addedAt: Date.now(),
		...overrides
	}
}
