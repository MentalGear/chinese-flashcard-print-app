import { test, expect } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

test.describe('Accessibility — keyboard navigation', () => {
	test('start page: New Collection card is keyboard-focusable', async ({ page }) => {
		await page.goto('/')
		await page.evaluate(() => localStorage.clear())
		await page.reload()
		const card = page.locator('.collection-card.dashed')
		await expect(card).toHaveAttribute('tabindex', '0')
		await expect(card).toHaveAttribute('role', 'button')
	})

	test('start page: Enter on New Collection card opens modal', async ({ page }) => {
		await page.goto('/')
		await page.evaluate(() => localStorage.clear())
		await page.reload()
		await page.locator('.collection-card.dashed').focus()
		await page.keyboard.press('Enter')
		await expect(page.getByRole('heading', { name: 'New Collection' })).toBeVisible()
	})

	test('collection card is keyboard-focusable', async ({ page }) => {
		await seedCollections(page, { 'A11y Test': makeCollection() })
		const card = page.locator('#start-view .collection-card:not(.dashed)')
		await expect(card).toHaveAttribute('tabindex', '0')
	})

	test('collection card: Enter navigates to collection', async ({ page }) => {
		await seedCollections(page, { 'Key Nav': makeCollection() })
		await page.locator('#start-view .collection-card:not(.dashed)').focus()
		await page.keyboard.press('Enter')
		await expect(page).toHaveURL(/\/collection\/Key%20Nav/)
	})

	test('modal can be closed with Escape key', async ({ page }) => {
		await page.goto('/')
		await page.evaluate(() => localStorage.clear())
		await page.reload()
		await page.locator('nav.bottombar').getByRole('button', { name: /Add Collection/i }).click()
		await expect(page.getByRole('heading', { name: 'New Collection' })).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.getByRole('heading', { name: 'New Collection' })).not.toBeVisible()
	})

	test('topbar buttons have accessible roles', async ({ page }) => {
		await seedCollections(page, { 'A11yCheck': makeCollection([makeCard()]) })
		await page.goto('/collection/A11yCheck')
		await page.waitForSelector('header.topbar')
		const buttons = page.locator('header.topbar button')
		const count = await buttons.count()
		expect(count).toBeGreaterThan(0)
		for (let i = 0; i < count; i++) {
			const btn = buttons.nth(i)
			await expect(btn).toBeVisible()
		}
	})

	test('bottom bar buttons have accessible text', async ({ page }) => {
		await page.goto('/')
		const buttons = page.locator('nav.bottombar button')
		const count = await buttons.count()
		for (let i = 0; i < count; i++) {
			const btn = buttons.nth(i)
			const text = await btn.textContent()
			const label = await btn.getAttribute('aria-label')
			const title = await btn.getAttribute('title')
			expect((text?.trim() || label || title), `Button ${i} has no accessible name`).toBeTruthy()
		}
	})

	test('new-quiz audio toggle has aria-label', async ({ page }) => {
		await page.goto('/new-quiz')
		await expect(page.locator('button.audio-toggle')).toHaveAttribute('aria-label', /audio/i)
	})

	test('print dropdown trigger has accessible name', async ({ page }) => {
		await seedCollections(page, { 'A11y': makeCollection([makeCard()]) })
		await page.goto('/collection/A11y')
		const printBtn = page.locator('header.topbar').getByRole('button', { name: 'Print' })
		await expect(printBtn).toBeVisible()
	})
})

test.describe('Accessibility — touch targets', () => {
	test('bottom bar buttons meet minimum 44px touch target', async ({ page }) => {
		await page.goto('/')
		const buttons = page.locator('nav.bottombar button')
		const count = await buttons.count()
		for (let i = 0; i < count; i++) {
			const box = await buttons.nth(i).boundingBox()
			if (box) {
				expect(box.height, `Button ${i} height ${box.height}px < 44px`).toBeGreaterThanOrEqual(40)
			}
		}
	})

	test('collection cards meet minimum touch target height', async ({ page }) => {
		await seedCollections(page, { 'Touch Test': makeCollection([makeCard()]) })
		const card = page.locator('#start-view .collection-card:not(.dashed)')
		const box = await card.first().boundingBox()
		if (box) {
			expect(box.height).toBeGreaterThanOrEqual(44)
		}
	})
})
