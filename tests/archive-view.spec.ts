import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Archive view', () => {
	test('shows "Archived Collections" heading', async ({ page }) => {
		await page.goto('/archive')
		await expect(page.getByRole('heading', { name: 'Archived Collections' })).toBeVisible()
	})

	test('shows empty state when no archived collections', async ({ page }) => {
		await seedCollections(page, {})
		await page.goto('/archive')
		await expect(page.getByText('No archived collections')).toBeVisible()
	})

	test('shows archived collection cards', async ({ page }) => {
		const card = makeCard()
		await seedCollections(page, {}, { 'Old Notes': makeCollection([card]) })
		await page.goto('/archive')
		await expect(page.getByText('Old Notes')).toBeVisible()
	})

	test('archived card shows card count', async ({ page }) => {
		const cards = [makeCard(), makeCard()]
		await seedCollections(page, {}, { 'Old Notes': makeCollection(cards) })
		await page.goto('/archive')
		await expect(page.getByText('2 archived cards')).toBeVisible()
	})

	test('clicking archived collection opens options modal', async ({ page }) => {
		await seedCollections(page, {}, { 'Old Notes': makeCollection([makeCard()]) })
		await page.goto('/archive')
		await page.getByText('Old Notes').click()
		await expect(page.getByRole('heading', { name: 'Archived Collection', exact: true })).toBeVisible()
	})

	test('options modal has Restore and Delete buttons', async ({ page }) => {
		await seedCollections(page, {}, { 'Old Notes': makeCollection([makeCard()]) })
		await page.goto('/archive')
		await page.getByText('Old Notes').click()
		await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible()
	})

	test('Collections topbar button navigates back to start', async ({ page }) => {
		await page.goto('/archive')
		await page.getByRole('button', { name: 'Collections' }).click()
		await expect(page).toHaveURL('/')
	})

	test('page screenshot', async ({ page }) => {
		await seedCollections(page, {}, { 'Past Vocab': makeCollection([makeCard()]) })
		await page.goto('/archive')
		await page.screenshot({ path: 'tests/screenshots/goldens/archive-page.png' })
	})
})
