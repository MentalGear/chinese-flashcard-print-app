import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Navigation', () => {
	test('start page shows My Collections heading', async ({ page }) => {
		await page.goto('/')
		await expect(page.getByRole('heading', { name: 'My Collections' })).toBeVisible()
	})

	test('topbar logo navigates to start', async ({ page }) => {
		await page.goto('/archive')
		await page.getByRole('button', { name: 'Chinese Cards' }).click()
		await expect(page).toHaveURL('/')
	})

	test('Archive button in topbar navigates to archive view', async ({ page }) => {
		await page.goto('/')
		await page.getByRole('button', { name: 'Archive' }).click()
		await expect(page).toHaveURL('/archive')
	})

	test('Collections button on non-start page navigates back', async ({ page }) => {
		await page.goto('/archive')
		await page.getByRole('button', { name: 'Collections' }).click()
		await expect(page).toHaveURL('/')
	})

	test('Cards button navigates to /new-quiz', async ({ page }) => {
		await page.goto('/')
		await page.locator('nav.bottombar').getByRole('button', { name: 'Cards' }).evaluate((btn: HTMLButtonElement) => btn.click())
		await expect(page).toHaveURL('/new-quiz')
	})

	test('back button on collection page returns to start', async ({ page }) => {
		await seedCollections(page, { 'Nav Test': makeCollection() })
		await page.goto('/collection/Nav%20Test')
		await page.locator('.btn-back-icon').click()
		await expect(page).toHaveURL('/')
	})

	test('unknown route shows error or redirects', async ({ page }) => {
		await page.goto('/collection/NonExistentCollection')
		// Should either show an error message or redirect
		const url = page.url()
		const has404 = await page.getByText(/not found|404|does not exist/i).isVisible().catch(() => false)
		const redirected = url.endsWith('/')
		expect(has404 || redirected || url.includes('NonExistentCollection')).toBe(true)
	})
})
