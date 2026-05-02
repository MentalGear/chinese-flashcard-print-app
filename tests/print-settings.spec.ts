import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Print settings', () => {
	const card = makeCard({ front: '你好', phonetic: 'nǐ hǎo', translation: 'hello', difficulty: 1 })

	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'Print Test': makeCollection([card]) })
		await page.goto('/collection/Print%20Test')
	})

	test('print button is visible in collection view', async ({ page }) => {
		await expect(page.locator('header.topbar').getByRole('button', { name: 'Print' })).toBeVisible()
	})

	test('opens print popover on click', async ({ page }) => {
		await page.locator('header.topbar').getByRole('button', { name: 'Print' }).click()
		await expect(page.getByRole('button', { name: 'Select Cards' })).toBeVisible()
	})

	test('can toggle cut lines', async ({ page }) => {
		await page.locator('header.topbar').getByRole('button', { name: 'Print' }).click()
		const cutLinesCheckbox = page.getByLabel(/Show Cut Lines/i)
		await expect(cutLinesCheckbox).toBeVisible()
		await cutLinesCheckbox.click()
		await expect(cutLinesCheckbox).toBeChecked()
	})

	test('can switch to A8 layout', async ({ page }) => {
		await page.locator('header.topbar').getByRole('button', { name: 'Print' }).click()
		const sizeSelect = page.locator('select').first()
		await sizeSelect.selectOption('a8')
		await expect(sizeSelect).toHaveValue('a8')
	})

	test('Select Cards mode activates checkbox overlay', async ({ page }) => {
		await page.locator('header.topbar').getByRole('button', { name: 'Print' }).click()
		await page.getByRole('button', { name: 'Select Cards' }).click()

		// Print selection mode should be active — checkboxes visible
		await expect(page.locator('.print-checkbox-wrapper.show')).toBeVisible()
		await page.screenshot({ path: 'tests/screenshots/goldens/print-selection-mode.png' })
	})

	test('All Cards mode does not show checkboxes', async ({ page }) => {
		await page.locator('header.topbar').getByRole('button', { name: 'Print' }).click()
		await page.getByRole('button', { name: 'All Cards' }).click()

		// All Cards prints without selection mode
		await expect(page.locator('.print-checkbox-wrapper.show')).not.toBeVisible()
	})
})
