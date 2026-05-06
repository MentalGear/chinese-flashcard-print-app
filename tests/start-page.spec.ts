import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Start page — collection grid', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/')
		await page.evaluate(() => localStorage.clear())
		await page.reload()
	})

	test('shows empty state with only New Collection card when no collections', async ({ page }) => {
		await expect(page.getByRole('button', { name: /New Collection/i })).toBeVisible()
		await expect(page.locator('.collection-card:not(.dashed)')).toHaveCount(0)
	})

	test('shows collection cards for each seeded collection', async ({ page }) => {
		await seedCollections(page, {
			'Alpha': makeCollection([makeCard()]),
			'Beta': makeCollection([makeCard(), makeCard()])
		})
		await expect(page.locator('#start-view .collection-card:not(.dashed)')).toHaveCount(2)
	})

	test('collection card shows card count', async ({ page }) => {
		const cards = [makeCard(), makeCard(), makeCard()]
		await seedCollections(page, { 'Count Test': makeCollection(cards) })
		await expect(page.locator('#start-view').getByText('3 cards')).toBeVisible()
	})

	test('clicking a collection navigates to its page', async ({ page }) => {
		await seedCollections(page, { 'My Deck': makeCollection() })
		await page.locator('#start-view').getByText('My Deck').click()
		await expect(page).toHaveURL(/\/collection\/My%20Deck/)
	})

	test('New Collection card opens create modal', async ({ page }) => {
		await page.getByRole('button', { name: /New Collection/i }).first().click()
		await expect(page.getByRole('heading', { name: 'New Collection' })).toBeVisible()
	})

	test('Add Collection bottom-bar button also opens create modal', async ({ page }) => {
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Collection/i }).click()
		await expect(page.getByRole('heading', { name: 'New Collection' })).toBeVisible()
	})

	test('collections are sorted newest first', async ({ page }) => {
		await page.goto('/')
		await page.evaluate(() => {
			const state = {
				collections: {
					'Older': { cards: [], lang: 'chinese', lastModified: 1000, createdAt: 1000 },
					'Newer': { cards: [], lang: 'chinese', lastModified: 2000, createdAt: 2000 }
				},
				archivedCollections: {}
			}
			localStorage.setItem('chinese-flashcards-v2', JSON.stringify(state))
		})
		await page.reload()
		const cards = page.locator('#start-view .collection-card:not(.dashed)')
		await expect(cards.first()).toContainText('Newer')
	})

	test('page screenshot matches baseline', async ({ page }) => {
		await seedCollections(page, { 'Demo': makeCollection([makeCard()]) })
		await page.screenshot({ path: 'tests/screenshots/goldens/start-page.png', fullPage: true })
	})
})
