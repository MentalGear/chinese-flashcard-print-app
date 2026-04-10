import { test, expect } from '@playwright/test';

test('Verify More Definitions and Edit Modal UI', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // Create a collection
  await page.click('.collection-card.dashed');
  await page.fill('#col-name-input', 'Refinement Test');
  await page.click('#btn-save-collection');

  // Add a card with many definitions (e.g. "shui")
  await page.click('.btn-primary:has-text("Add Card")');
  await page.fill('#search-input-modal', 'shui');
  await page.waitForSelector('.dict-item');

  // Verify 5 definitions and ... in search results
  const firstResult = page.locator('.dict-item').first();
  const defItems = firstResult.locator('.definition-item');
  await expect(defItems).toHaveCount(6); // 5 defs + 1 "..."
  await expect(defItems.last()).toHaveText('...');

  await firstResult.click();
  await page.click('button:has-text("Done")');

  // Verify "..." on card in collection view
  const cardDefItems = page.locator('.ui-card-combined .definition-item');
  await expect(cardDefItems.last()).toHaveText('...');

  // Verify Note font size (1.2rem)
  // We need to add a note first
  await page.click('.card-wrapper');
  await page.fill('#edit-notes', 'This is a test note');

  // Verify Reset icon in Edit Modal (back arrow)
  await page.fill('#edit-pinyin', 'custom');
  await expect(page.locator('#reset-pinyin')).toBeVisible();

  await page.click('#btn-save-card-edit');

  const noteValue = page.locator('.card-field:has-text("Note") .card-field-value');
  const fontSize = await noteValue.evaluate(el => window.getComputedStyle(el).fontSize);
  console.log('Note font size:', fontSize);

  await page.screenshot({ path: 'v3_refinements.png', fullPage: true });
});
