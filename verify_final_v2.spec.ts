import { test, expect } from '@playwright/test';

test('Verify button harmonization and indicator', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // 1. Create a collection
  await page.click('text=＋ New Collection');
  await page.fill('#col-name-input', 'Harmonized UI');
  await page.click('#btn-save-collection');

  // 2. Open Add Modal
  await page.click('text=Add Card');
  const searchInput = page.locator('#search-input-modal');
  // Check padding and style
  await expect(searchInput).toHaveCSS('padding', '12px 16px');
  await searchInput.fill('water');
  await page.waitForTimeout(1000);

  // 3. Add card and verify '...' in collection view
  await page.click('text=水');
  await page.locator('#add-card-modal').getByRole('button', { name: 'Done' }).click();

  await page.screenshot({ path: '/home/jules/verification/screenshots/v2_collection_view.png' });

  // 4. Open Edit Modal and verify input harmonize
  await page.click('.card');
  const editPinyin = page.locator('#edit-pinyin');
  await expect(editPinyin).toHaveCSS('padding', '10px 36px 10px 14px');

  const defInput = page.locator('.def-override-input').first();
  await expect(defInput).toHaveCSS('padding', '10px 36px 10px 14px');

  await page.screenshot({ path: '/home/jules/verification/screenshots/v2_edit_modal.png' });

  // 5. Check theme contrast for aged-paper
  await page.locator('#edit-card-modal').locator('.modal-close').click();
  await page.click('#btn-settings-toggle');
  await page.selectOption('#theme-select', 'aged-paper');
  await page.screenshot({ path: '/home/jules/verification/screenshots/v2_aged_paper_theme.png' });
});
