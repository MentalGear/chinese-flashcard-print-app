import { chromium } from "playwright-core"
import { readFileSync } from "node:fs"
// Long text on the back of printed cards stays inside the card (print-fit.ts):
// smaller text, or ending at a whole line with a fade. Measured upright on the
// print layout, in every size, orientation and meanings layout.
const cards = JSON.parse(readFileSync(new URL("./fixtures/long-cards.json", import.meta.url), "utf8"))
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] })
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" })
const page = await ctx.newPage()
await page.goto(process.argv[2] + "manifest.json")
await page.evaluate((cards) => { localStorage.clear(); localStorage.setItem("chinese-flashcards-v2", JSON.stringify({ collections: { Long: { cards, lastModified: 1 } }, archivedCollections: {}, currentCollection: "" })) }, cards)
await page.goto(process.argv[2], { waitUntil: "domcontentloaded" }); await page.waitForSelector(".collection-card, .coll-row:not(.list-head)")
await page.evaluate(() => window.openCollection("Long")); await page.waitForTimeout(800)
await page.emulateMedia({ media: "print" })
async function measure(nofit, big) {
const rows = []; const whyAll = []
for (const size of ["a6", "a8"]) for (const orient of ["portrait", "landscape"]) for (const english of ["list", "inline"]) for (const pct of [100, 150]) {
  const r = await page.evaluate(([size, orient, english, pct, NOFIT, BIG]) => {
    window.togglePrintSize?.(size)
    window.setPrintOrientation ? window.setPrintOrientation(orient) : document.querySelector(`[data-print-orientation="${orient}"]`)?.click()
    document.documentElement.dataset.english = english
    for (const f of ["pinyin", "english", "notes"]) window.setTextSize("print", f, String(pct))
    window.setPrintSelection?.("all")
    window.dispatchEvent(new Event("beforeprint"))
    if (NOFIT) for (const o of document.querySelectorAll("#print-area .print-card-outer")) { o.style.removeProperty("--fit"); for (const c of o.querySelectorAll(".is-cut")) { c.classList.remove("is-cut"); c.style.removeProperty("max-height") } }
    const why = []
    document.documentElement.classList.add("print-measuring")
    if (BIG) for (const f of ["pinyin", "english", "notes"]) document.documentElement.style.setProperty("--p-" + f, "4")
    const out = []
    for (const outer of document.querySelectorAll("#print-area .print-back .print-card-outer:not(.empty)")) {
      const card = outer.querySelector(".card"); const cs = getComputedStyle(card)
      const inner = card.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom)
      const rightEdge = card.getBoundingClientRect().right - parseFloat(cs.paddingRight) + 1
      let spill = 0, through = 0
      const walk = document.createTreeWalker(outer, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest(".print-hsk-badge")) continue
        let clip = null
        for (let p = n.parentElement; p && p !== card; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflow !== "visible" || o.overflowY !== "visible") { const b = p.getBoundingClientRect().bottom; if (!clip || b < clip) clip = b } }
        const rg = document.createRange(); rg.selectNodeContents(n)
        for (const t of rg.getClientRects()) {
          if (!t.height) continue
          if (t.right > rightEdge) spill++
          const h = t.bottom - t.top
          if (clip != null && clip - t.top > 0.25 * h && t.bottom - clip > 0.25 * h) { through++; why.push([n.parentElement.className, Math.round(t.top), Math.round(t.bottom), Math.round(clip), n.textContent.slice(0, 20)]) }
          const visibleBottom = clip != null ? Math.min(t.bottom, clip) : t.bottom
          if (t.top < (clip ?? Infinity) && visibleBottom - inner > Math.max(0.5, 0.15 * h)) spill++     // shown past the card's edge
        }
      }
      out.push({ word: (outer.querySelector(".pinyin-value")?.textContent ?? "").replace(/\u200b/g, "").slice(0, 8), spill, cut: through, w: Math.round(card.getBoundingClientRect().width), fit: outer.style.getPropertyValue("--fit") || "1", faded: !!outer.querySelector(".is-cut"), why: why.splice(0) })
    }
    document.documentElement.classList.remove("printing", "print-measuring")
    for (const f of ["pinyin", "english", "notes"]) document.documentElement.style.removeProperty("--p-" + f)
    window.cancelPrintSelection?.()
    return out
  }, [size, orient, english, pct, nofit, big])
  for (const x of r) if (x.why.length) whyAll.push([size, orient, pct, x.word, x.why])
  if (r.some((x) => !x.w)) throw new Error("cards not laid out: measurement invalid")
  rows.push(`${size} ${orient.padEnd(9)} ${english.padEnd(6)} ${pct}%  ` + r.map((x) => `${x.word}:${x.spill ? "SPILL" + x.spill : ""}${x.cut ? "THROUGH" + x.cut : ""}${!x.spill && !x.cut ? "ok" : ""}${x.fit !== "1" ? " fit" + x.fit : ""}${x.faded ? " faded" : ""}`).join("  "))
}
  return { rows, whyAll }
}
const results = []
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`) }
const bad = (rows) => rows.filter((r) => /SPILL|THROUGH/.test(r))
// The measurement must see overflow when there is some, or passing means nothing.
const guard = await measure(true, true)
check("measurement sees overflow (fitting off, 4× text)", bad(guard.rows).length >= 4, `${bad(guard.rows).length} layouts`)
const fitted = await measure(false, false)
check("print: no back text outside its card, no line cut through", bad(fitted.rows).length === 0, bad(fitted.rows).join(" | ") + JSON.stringify(fitted.whyAll))
check("print: long backs are fitted (smaller, or ending with a fade)", fitted.rows.some((r) => / fit0\./.test(r)) && fitted.rows.some((r) => /faded/.test(r)))
// The same with the pinyin in Andika (Settings → Pinyin font): a face of
// its own widths, so the backs are fitted again, still inside the card.
await page.evaluate(() => window.setPinyinFont("andika"))
await page.evaluate(() => document.fonts.load('20px Andika', "lǜ sè guǎng gào")); await page.waitForTimeout(300)
const andika = await measure(false, false)
const inAndika = await page.evaluate(() => { const el = document.querySelector("#print-area .pinyin-value"); return !!el && getComputedStyle(el).fontFamily.replace(/"/g, "").startsWith("Andika") && document.fonts.check("20px Andika", "ǎ") })
check("print, pinyin in Andika: no back text outside its card, no line cut through", inAndika && bad(andika.rows).length === 0, `${inAndika} ` + bad(andika.rows).join(" | "))
await page.evaluate(() => window.setPinyinFont("standard"))
// The print dialog says which cards are fitted, and shows one.
await page.emulateMedia({ media: "screen" })
await page.evaluate(() => window.openPrintDialog()); await page.waitForTimeout(800)
await page.evaluate(() => { window.togglePrintSize("a8"); for (const f of ["pinyin", "english", "notes"]) window.setTextSize("print", f, "150") }); await page.waitForTimeout(800)
const note = await page.evaluate(() => document.getElementById("preview-print-fit").innerText)
// The preview is always the sample card, its back inside the card as printed.
const preview = await page.evaluate(() => {
    const outer = document.querySelector("#preview-print .print-back .print-card-outer"), card = outer?.querySelector(".card")?.getBoundingClientRect()
    const spill = [...(outer?.querySelectorAll(".definition-item, .card-field-value, .card-row-value, .card-row-label") ?? [])].filter((e) => e.getBoundingClientRect().bottom > card.bottom + 1).length
    return { word: document.querySelector("#preview-print .big-char")?.textContent, spill }
})
check("print dialog: names the fitted cards; the preview is the sample card, as it prints", /prints a little smaller/.test(note) && /ends early/.test(note) && preview.word === "电话" && preview.spill === 0, `${JSON.stringify(preview)} ${note.slice(0, 120)}`)
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
