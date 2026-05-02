import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Edit card', () => {
	const card = makeCard({ front: '你好', phonetic: 'nǐ hǎo', translation: 'hello', difficulty: 1 })

	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'Test': makeCollection([card]) })
		await page.goto('/collection/Test')
	})

	test('opens edit modal on card click', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		await expect(page.getByText('Edit Card')).toBeVisible()
	})

	test('shows the character in edit modal', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		await expect(page.getByRole('dialog').getByText('你好')).toBeVisible()
	})

	test('can edit and save notes', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		await page.getByPlaceholder(/Optional notes/i).fill('greeting word')
		await page.getByRole('button', { name: 'Save Changes' }).click()

		// Modal should close
		await expect(page.getByText('Edit Card')).not.toBeVisible()
	})

	test('can hide a card via confirm dialog', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		await page.getByRole('button', { name: /Hide Card/i }).click()

		// Confirm modal should appear
		await expect(page.getByText('Hide Card?')).toBeVisible()
		await page.getByRole('button', { name: 'Hide Card' }).last().click()
	})

	test('can delete a card', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		// Click trash icon button (icon button with delete title)
		await page.getByTitle('Delete Card').click()

		// Confirm modal
		await expect(page.getByText('Remove Card?')).toBeVisible()
		await page.getByRole('button', { name: 'Remove' }).click()

		// Card should be gone
		await expect(page.locator('.ui-card-combined')).toHaveCount(0)
		await page.screenshot({ path: 'tests/screenshots/goldens/empty-collection.png' })
	})

	test('cancel does not save changes', async ({ page }) => {
		await page.locator('.ui-card-combined').first().click()
		await page.getByPlaceholder(/Optional notes/i).fill('this should not be saved')
		await page.getByRole('button', { name: 'Cancel' }).click()
		await expect(page.getByText('Edit Card')).not.toBeVisible()
	})
})
