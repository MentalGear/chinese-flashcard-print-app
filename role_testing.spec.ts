import { test, expect } from '@playwright/test';

test('Role-based testing: Student and Teacher scenarios', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // Role: Student - Browsing different HSK levels
  for (const level of ['1', '3', '6']) {
    await page.selectOption('#hsk-filter', level);
    await page.waitForTimeout(500); // Wait for render
    await page.screenshot({ path: `hsk_${level}_view.png` });

    // Check if cards are visible
    const cards = await page.locator('#dictionary-grid .card-wrapper');
    const count = await cards.count();
    console.log(`HSK ${level} has ${count} cards shown.`);
    expect(count).toBeGreaterThan(0);
  }

  // Role: Student - Adding cards and checking persistence
  await page.selectOption('#hsk-filter', '1');
  const addButtons = page.locator('#dictionary-grid .card-add');
  await addButtons.nth(0).click();
  await addButtons.nth(1).click();
  await addButtons.nth(2).click();

  const myCards = page.locator('#my-cards-grid .card-wrapper');
  await expect(myCards).toHaveCount(3);

  // Reload to check persistence
  await page.reload();
  await expect(page.locator('#my-cards-grid .card-wrapper')).toHaveCount(3);

  // Role: Teacher/Specialist - Print Layout check
  await page.selectOption('#print-mode', 'double');
  const printSheets = page.locator('#print-area .print-sheet');
  // 3 cards in double-sided mode = 2 sheets (1 front sheet with 3/4 filled, 1 back sheet mirrored)
  await expect(printSheets).toHaveCount(2);

  await page.screenshot({ path: 'print_double_3cards.png', fullPage: true });
});
