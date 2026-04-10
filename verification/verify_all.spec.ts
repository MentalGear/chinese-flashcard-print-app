import { test, expect } from '@playwright/test';

test('verify application renamed and UI features', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // Verify Title
  await expect(page).toHaveTitle(/Chinese Cards/);

  // Verify Topbar Logo
  const logo = page.locator('.topbar-logo');
  await expect(logo).toHaveText('Chinese Cards');

  // Create collection
  await page.click('text=New Collection');
  const colInput = page.locator('#col-name-input');
  await colInput.fill('Study List');
  await page.click('#btn-save-collection');

  // Add a card
  await page.click('text=Add Card');
  const searchInput = page.locator('#search-input-modal');
  await searchInput.fill('water');
  await page.waitForTimeout(500);

  // Verify multiple definitions shown
  const firstResult = page.locator('.dict-item').first();
  const defCount = await firstResult.locator('.definition-item').count();
  console.log('Definition count for water:', defCount);
  await expect(defCount).toBeGreaterThan(1);

  await firstResult.click();
  await page.click('text=Done');

  // Verify Print Button renamed
  const printBtn = page.locator('#btn-print-main');
  await expect(printBtn).toContainText('Print');

  // Enter Print Selection Mode
  await printBtn.click();
  await page.click('text=manually select');

  // Verify Card Back content exists in DOM
  const backCard = page.locator('#print-area .flashcard-back').first();
  await expect(backCard).toBeAttached();

  // Hanzi should NOT be in the back card
  await expect(backCard.locator('.big-char')).toHaveCount(0);

  await page.screenshot({ path: 'verification/final_check.png', fullPage: true });
});
