import { test, expect, devices } from '@playwright/test'
import { seedCollections, makeCollection, makeCard } from './fixtures/seed-state'

// Responsive layout tests run explicitly at various viewports
const viewports = [
	{ name: 'mobile-sm', width: 375, height: 667 },
	{ name: 'mobile-lg', width: 414, height: 896 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'desktop', width: 1280, height: 800 }
]

for (const vp of viewports) {
	test.describe(`Responsive — ${vp.name} (${vp.width}×${vp.height})`, () => {
		test.use({ viewport: { width: vp.width, height: vp.height } })

		test('start page renders without overflow', async ({ page }) => {
			await seedCollections(page, { 'Deck A': makeCollection([makeCard()]) })
			const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
			const clientWidth = await page.evaluate(() => document.documentElement.clientWidth)
			expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2) // 2px tolerance
		})

		test('topbar does not overflow at this viewport', async ({ page }) => {
			await seedCollections(page, { 'Deck A': makeCollection([makeCard()]) })
			await page.goto('/collection/Deck%20A')
			const header = page.locator('header.topbar')
			const box = await header.boundingBox()
			if (box) {
				expect(box.width).toBeLessThanOrEqual(vp.width + 2)
			}
		})

		test('bottom bar is visible at this viewport', async ({ page }) => {
			await page.goto('/')
			await expect(page.locator('nav.bottombar')).toBeVisible()
		})

		test('collection card is readable', async ({ page }) => {
			await seedCollections(page, { 'Resp Test': makeCollection([makeCard()]) })
			const card = page.locator('#start-view .collection-card:not(.dashed)')
			const box = await card.first().boundingBox()
			if (box) {
				expect(box.width).toBeGreaterThan(100)
				expect(box.height).toBeGreaterThan(44)
			}
		})

		test('screenshot', async ({ page }) => {
			await seedCollections(page, { 'Resp Test': makeCollection([makeCard()]) })
			await page.screenshot({
				path: `tests/screenshots/goldens/responsive-${vp.name}.png`,
				fullPage: false
			})
		})
	})
}
