import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Archive and restore', () => {
	const card = makeCard({ front: '中文', phonetic: 'zhōngwén', translation: 'Chinese language', difficulty: 2 })

	test.beforeEach(async ({ page }) => {
		await seedCollections(page, { 'Chinese Basics': makeCollection([card]) })
	})

	test('archives a collection from edit modal', async ({ page }) => {
		await page.goto('/collection/Chinese%20Basics')

		// Click the collection title to open edit modal
		await page.locator('.collection-title-clickable').click()
		await expect(page.getByText('Edit Collection')).toBeVisible()

		await page.getByRole('button', { name: 'Archive' }).click()

		// Archive confirm modal should appear
		await expect(page.getByText('Archive Collection?')).toBeVisible()
		await page.getByRole('button', { name: 'Archive' }).last().click()

		// Should redirect to start view
		await expect(page).toHaveURL('/')
		// Collection should not be on start page
		await expect(page.locator('#start-view').getByText('Chinese Basics')).not.toBeVisible()
	})

	test('archived collection shows in archive view', async ({ page }) => {
		// Start with an archived collection
		await seedCollections(
			page,
			{},
			{ 'Archived Stuff': makeCollection([card]) }
		)
		await page.goto('/archive')

		await expect(page.getByText('Archived Stuff')).toBeVisible()
		await page.screenshot({ path: 'tests/screenshots/goldens/archive-view.png' })
	})

	test('restores an archived collection', async ({ page }) => {
		await seedCollections(
			page,
			{},
			{ 'Archived Stuff': makeCollection([card]) }
		)
		await page.goto('/archive')

		await page.getByText('Archived Stuff').click()
		await expect(page.getByRole('heading', { name: 'Archived Collection', exact: true })).toBeVisible()
		await page.getByRole('button', { name: 'Restore' }).click()

		// Modal should close and collection should no longer appear in archive
		await expect(page.getByRole('heading', { name: 'Archived Collection', exact: true })).not.toBeVisible()
		await expect(page.getByText('Archived Stuff')).not.toBeVisible()
	})

	test('can delete an archived collection', async ({ page }) => {
		await seedCollections(
			page,
			{},
			{ 'Old Collection': makeCollection([card]) }
		)
		await page.goto('/archive')

		await page.getByText('Old Collection').click()
		await page.getByRole('button', { name: 'Delete' }).click()

		// Confirm delete modal
		await expect(page.getByText('Delete Collection?')).toBeVisible()
		await page.getByRole('button', { name: 'Delete' }).last().click()

		// Should be gone from archive
		await expect(page.getByText('Old Collection')).not.toBeVisible()
	})
})
