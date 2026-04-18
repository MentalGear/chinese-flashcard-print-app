import { chromium } from '@playwright/test';

const SEED = {
  collections: {
    'HSK 1': {
      cards: [
        { id: '1', simp: '你好', pinyin: 'nǐ hǎo', english: 'hello', addedAt: 1 },
        { id: '2', simp: '谢谢', pinyin: 'xiè xiè', english: 'thank you', addedAt: 2 },
        { id: '3', simp: '再见', pinyin: 'zài jiàn', english: 'goodbye', addedAt: 3 },
        { id: '4', simp: '是', pinyin: 'shì', english: 'to be / yes', addedAt: 4 },
        { id: '5', simp: '我', pinyin: 'wǒ', english: 'I / me', addedAt: 5 },
      ],
      lastModified: Date.now(),
      createdAt: Date.now(),
    }
  },
  archivedCollections: {}
};

async function seed(page, url) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate((data) => {
    localStorage.setItem('chinese-flashcards-v2', JSON.stringify(data));
  }, SEED);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
}

(async () => {
  const browser = await chromium.launch({ headless: true });

  // ── Original app ──────────────────────────────────────────────────────────────
  const origPage = await browser.newPage();
  await origPage.setViewportSize({ width: 1280, height: 800 });

  await seed(origPage, 'http://localhost:3001/');
  await origPage.screenshot({ path: '/tmp/orig-start.png' });
  console.log('orig-start captured');

  // Click first collection card
  await origPage.locator('.collection-card').first().click();
  await origPage.waitForTimeout(800);
  await origPage.screenshot({ path: '/tmp/orig-collection.png' });
  console.log('orig-collection captured');

  // Open print dropdown
  await origPage.locator('#btn-print-main').click();
  await origPage.waitForTimeout(500);
  await origPage.screenshot({ path: '/tmp/orig-print-dropdown.png' });
  console.log('orig-print-dropdown captured');

  // ── New SvelteKit app ─────────────────────────────────────────────────────────
  const newPage = await browser.newPage();
  await newPage.setViewportSize({ width: 1280, height: 800 });

  await seed(newPage, 'http://localhost:3000/');
  await newPage.screenshot({ path: '/tmp/new-start.png' });
  console.log('new-start captured');

  // Navigate into collection (SvelteKit uses .collection-card too)
  await newPage.locator('.collection-card').first().click();
  await newPage.waitForTimeout(800);
  await newPage.screenshot({ path: '/tmp/new-collection.png' });
  console.log('new-collection captured');

  // Open print dropdown — look for the print button in the top bar
  const printBtn = newPage.locator('button[title*="Print"], button:has-text("Print"), #btn-print-main').first();
  await printBtn.click();
  await newPage.waitForTimeout(500);
  await newPage.screenshot({ path: '/tmp/new-print-dropdown.png' });
  console.log('new-print-dropdown captured');

  await browser.close();
  console.log('Done. Files at /tmp/orig-*.png and /tmp/new-*.png');
})().catch(err => { console.error(err); process.exit(1); });
