import { test, expect } from '@playwright/test';

test('Final verification of Chinese Flashcards', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // Wait for dictionary to load
  await page.waitForSelector('#dictionary-grid .card-wrapper');

  // Add first card
  await page.click('#dictionary-grid .card-wrapper:first-child .card-add');

  // Verify it appears in My Flashcards
  await page.waitForSelector('#my-cards-grid .card-wrapper');

  // Take screenshot of UI
  await page.screenshot({ path: 'final_ui_check.png', fullPage: true });

  // Toggle Print Mode to Double-Sided
  await page.selectOption('#print-mode', 'double');

  // Verify print area content
  const printArea = await page.locator('#print-area');
  await expect(printArea).not.toBeEmpty();

  // Check for mirrored indices logic implicitly by checking number of sheets
  // 1 word in double-sided mode = 2 sheets (front and back)
  const sheets = await page.locator('.print-sheet');
  await expect(sheets).toHaveCount(2);
});
