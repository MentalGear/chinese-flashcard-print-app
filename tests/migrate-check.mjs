import { chromium } from "playwright-core"
// Data saved before progress moved to words (memory.ts) is converted on load.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] })
const ctx = await browser.newContext({ serviceWorkers: "block" })
const page = await ctx.newPage()
await page.goto(process.argv[2], { waitUntil: "domcontentloaded" }); await page.waitForSelector(".collection-card, .coll-row:not(.list-head)")
// Write data in the old shape: progress on a card, no memory parts.
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open("chinese-flashcards")
  r.onsuccess = () => {
    const tx = r.result.transaction(["collections", "meta"], "readwrite")
    const store = tx.objectStore("collections")
    const g = store.getAll()
    g.onsuccess = () => {
      const rec = g.result[0]
      rec.data.cards[0].review = { due: "2027-01-05T00:00:00.000Z", stability: 9, difficulty: 3, elapsed_days: 0, scheduled_days: 9, reps: 2, lapses: 0, state: 2, learning_steps: 0, last_review: "2026-12-20T00:00:00.000Z" }
      rec.data.cards[0].reviewUpdatedAt = 1766000000000
      store.put(rec)
      const meta = tx.objectStore("meta")
      for (let i = 0; i < 16; i++) meta.delete("memory-" + i.toString(16))
      tx.oncomplete = () => res(rec.data.cards[0].simp)
    }
  }
}))
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector(".collection-card, .coll-row:not(.list-head)"); await page.waitForTimeout(1500)
const after = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open("chinese-flashcards")
  r.onsuccess = () => {
    const tx = r.result.transaction(["collections", "meta"])
    const cards = tx.objectStore("collections").getAll()
    const keys = tx.objectStore("meta").getAllKeys(), vals = tx.objectStore("meta").getAll()
    tx.oncomplete = () => res({ cardsWithReview: cards.result.flatMap((x) => x.data.cards).filter((c) => c.review).length, memory: Object.assign({}, ...keys.result.map((k, i) => (String(k).startsWith("memory-") ? vals.result[i] : {}))) })
  }
}))
const ok = after.cardsWithReview === 0 && Object.keys(after.memory).length === 1
console.log(`${ok ? "PASS" : "FAIL"}  old data: progress moves from the card to its word, and is stored  — ${Object.keys(after.memory).join(", ")}`)
console.log(`\n${ok ? 1 : 0}/1 passed`)
await browser.close()
process.exit(ok ? 0 : 1)
