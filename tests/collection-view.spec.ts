import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Collection view', () => {
	const card = makeCard({ front: '水', phonetic: 'shuǐ', translation: 'water', difficulty: 1 })
	const card2 = makeCard({ front: '火', phonetic: 'huǒ', translation: 'fire', difficulty: 1 })

	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'Basics': makeCollection([card, card2]) })
		await page.goto('/collection/Basics')
	})

	test('shows collection name in header', async ({ page }) => {
		await expect(page.locator('#collection-view .collection-title-clickable')).toContainText('Basics')
	})

	test('shows collection name in topbar', async ({ page }) => {
		await expect(page.locator('header.topbar .topbar-sub')).toHaveText('Basics')
	})

	test('shows card count in header', async ({ page }) => {
		await expect(page.locator('#card-count')).toContainText('2')
	})

	test('renders a card for each item in collection', async ({ page }) => {
		await expect(page.locator('.ui-card-combined')).toHaveCount(2)
	})

	test('cards display the front character', async ({ page }) => {
		await expect(page.locator('.ui-card-combined').first()).toContainText('水')
	})

	test('clicking collection title opens edit modal', async ({ page }) => {
		await page.locator('.collection-title-clickable').click()
		await expect(page.getByRole('heading', { name: 'Edit Collection' })).toBeVisible()
	})

	test('Add Card and Quiz buttons are visible in bottom bar', async ({ page }) => {
		await expect(page.locator('nav.bottombar').getByRole('button', { name: /Add Card/i })).toBeVisible()
		await expect(page.locator('nav.bottombar').getByRole('button', { name: 'Quiz' })).toBeVisible()
	})

	test('Print button is visible in topbar', async ({ page }) => {
		await expect(page.locator('header.topbar').getByRole('button', { name: 'Print' })).toBeVisible()
	})

	test('empty collection shows dashed add-card placeholder', async ({ page }) => {
		await seedCollections(page, { 'Empty': makeCollection() })
		await page.goto('/collection/Empty')
		await expect(page.locator('.dashed-add-card')).toBeVisible()
	})

	test('page screenshot', async ({ page }) => {
		await page.screenshot({ path: 'tests/screenshots/goldens/collection-view.png' })
	})
})
