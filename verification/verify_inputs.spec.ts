import { test, expect } from '@playwright/test';

test('verify UI inputs have normalization class', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // Create a collection and open it to see the bottom bar
  await page.click('text=New Collection');
  await page.fill('#col-name-input', 'Test Collection');
  await page.click('#btn-save-collection');

  // Check Add Card modal
  await page.click('text=Add Card');
  const searchInput = page.locator('#search-input-modal');
  await expect(searchInput).toHaveClass(/ui-input/);
  const hskFilter = page.locator('#hsk-filter-modal');
  await expect(hskFilter).toHaveClass(/ui-input/);

  // Search for something to get a card
  await searchInput.fill('water');
  await page.waitForTimeout(500); // debounce
  await page.click('text=水');
  await page.click('text=Done');

  // Open Edit Modal
  await page.click('.card-wrapper');
  const pinyinInput = page.locator('#edit-pinyin');
  await expect(pinyinInput).toHaveClass(/ui-input/);
  const notesTextarea = page.locator('#edit-notes');
  await expect(notesTextarea).toHaveClass(/ui-input/);

  // Close Edit Modal
  await page.click('#edit-card-modal .modal-close');

  // Open Settings
  await page.click('#btn-settings-toggle');
  const themeSelect = page.locator('#theme-select');
  await expect(themeSelect).toHaveClass(/ui-input/);

  await page.screenshot({ path: 'verification/inputs_normalized.png', fullPage: true });
});
