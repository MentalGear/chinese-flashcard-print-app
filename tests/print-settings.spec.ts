import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Print settings', () => {
	const card = makeCard({ simp: '你好', pinyin: 'nǐ hǎo', english: 'hello', hsk: 1 })

	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'Print Test': makeCollection([card]) })
		await page.goto('/collection/Print%20Test')
	})

	test('print dropdown appears in collection view', async ({ page }) => {
		// Print button should be visible
		await expect(page.locator('.print-dropdown-container')).toBeVisible()
	})

	test('opens print dropdown on click', async ({ page }) => {
		await page.locator('.print-dropdown-container button').first().click()
		await expect(page.locator('.dropdown-menu.show')).toBeVisible()
	})

	test('can toggle cut lines', async ({ page }) => {
		await page.locator('.print-dropdown-container button').first().click()
		const cutLinesCheckbox = page.getByLabel(/Show Cut Lines/i)
		await expect(cutLinesCheckbox).toBeVisible()
		await cutLinesCheckbox.click()
		// Checkbox should be checked
		await expect(cutLinesCheckbox).toBeChecked()
	})

	test('can switch to A8 layout', async ({ page }) => {
		await page.locator('.print-dropdown-container button').first().click()
		const sizeSelect = page.locator('select').first()
		await sizeSelect.selectOption('a8')
		await expect(sizeSelect).toHaveValue('a8')
	})

	test('Select Cards mode activates checkbox overlay', async ({ page }) => {
		await page.locator('.print-dropdown-container button').first().click()
		await page.getByRole('button', { name: 'Select Cards' }).click()

		// Print selection mode should be active — checkboxes visible
		await expect(page.locator('.print-checkbox-wrapper.show')).toBeVisible()
		await page.screenshot({ path: 'tests/screenshots/goldens/print-selection-mode.png' })
	})

	test('All Cards mode does not show checkboxes', async ({ page }) => {
		await page.locator('.print-dropdown-container button').first().click()
		await page.getByRole('button', { name: 'All Cards' }).click()

		// All Cards selects all — no selection mode UI
		await expect(page.locator('.print-checkbox-wrapper.show')).not.toBeVisible()
	})
})
