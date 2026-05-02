import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection } from './fixtures/seed-state'

test.describe('Add cards', () => {
	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'HSK 1': makeCollection() })
		await page.goto('/collection/HSK%201')
	})

	test('opens add card modal', async ({ page }) => {
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Card/i }).click()
		await expect(page.getByRole('heading', { name: 'Add Cards' })).toBeVisible()
	})

	test('searches for a card and stages it', async ({ page }) => {
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Card/i }).click()
		await page.getByPlaceholder(/Search/i).fill('hello')
		// Wait for search results
		await page.waitForTimeout(400)
		// Should see dictionary results
		await expect(page.locator('.dict-item').first()).toBeVisible()
	})

	test('saves staged cards to collection', async ({ page }) => {
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Card/i }).click()
		await page.getByPlaceholder(/Search/i).fill('你好')
		await page.waitForTimeout(400)

		// Click the first dict item to stage it
		await page.locator('.dict-item').first().click()
		// Save
		await page.getByRole('button', { name: 'Save' }).click()

		// Card should appear in the collection
		await expect(page.locator('.card-wrapper').first()).toBeVisible()
		await page.screenshot({ path: 'tests/screenshots/goldens/collection-with-card.png' })
	})

	test('cancel closes modal without saving', async ({ page }) => {
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Card/i }).click()
		await page.getByRole('button', { name: 'Cancel' }).click()
		await expect(page.getByRole('heading', { name: 'Add Cards' })).not.toBeVisible()
	})
})
