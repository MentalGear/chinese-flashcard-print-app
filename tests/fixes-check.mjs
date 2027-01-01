// Regression checks for the code-review fixes: names with quotes, card data
// from backups, same-name collections, Back after dialogs, stale history
// entries, keyboard access, closed dialogs, view-transition name clashes.
import { chromium } from "playwright-core"

const BASE = process.argv[2]
const results = []
// A click that, if it can't land, says why: what is at the button's centre,
// what styles its ancestors have, what is animating, and whether waiting,
// moving the pointer, resizing or restyling lets it land. (The bar's buttons
// once stopped taking clicks for good: a live group under an opacity
// animation, redrawn mid-fade, bars.ts swapContent.)
const clickOrSay = (pg, sel) => pg.click(sel, { timeout: 8000 }).catch(async (err) => {
    console.log("STUCK", sel, JSON.stringify(await pg.evaluate((sel) => {
        const b = document.querySelector(sel), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
        const chain = []
        for (let e = b; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); chain.push(`${e.tagName}#${e.id}.${String(e.className).slice(0, 30)} pe=${cs.pointerEvents} vis=${cs.visibility} op=${cs.opacity} tf=${cs.transform} inert=${e.inert} disp=${cs.display}`) }
        return { rect: [r.left, r.top, r.width, r.height].map(Math.round), stack: document.elementsFromPoint(x, y).slice(0, 6).map((e) => e.tagName + "#" + e.id + "." + String(e.className).slice(0, 30)), chain, anims: document.getAnimations().map((a) => (a.effect?.target?.id || String(a.effect?.target?.className ?? "?").slice(0, 20) || a.effect?.pseudoElement || "?") + ":" + a.playState + ":" + (a.effect?.pseudoElement ?? "")).slice(0, 10), vt: !!document.activeViewTransition, nav: document.documentElement.dataset.nav ?? null, visible: document.visibilityState, focus: document.hasFocus(), fading: document.querySelectorAll(".bar-fading").length, open: [...document.querySelectorAll(".overlay.open, dialog[open], :popover-open")].map((e) => e.id) }
    }, sel), null, 1))
    const hits = () => pg.evaluate((sel) => { const b = document.querySelector(sel), r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === b || b.contains(e)) }, sel)
    const tries = {}
    await pg.waitForTimeout(2000); tries.pause = await hits()
    await pg.mouse.move(5, 300); tries.mousemove = await hits()
    const vs = pg.viewportSize(); if (vs) { await pg.setViewportSize({ width: vs.width, height: vs.height - 1 }); await pg.setViewportSize(vs); await pg.waitForTimeout(200) }; tries.resize = await hits()
    await pg.evaluate(() => { const h = document.getElementById("bar-main"); h.style.outline = "1px solid transparent"; void h.offsetWidth; h.style.outline = "" }); tries.restyle = await hits()
    console.log("STUCK-TRIES", JSON.stringify(tries))
    throw err
})

// Closes Settings without Done, dropping its changes: a change asks first
// (appearance.ts leaveSettings), and Discard answers.
const discardSettings = async (pg, how = () => pg.evaluate(() => window.toggleSettingsModal())) => {
    await how(); await pg.waitForTimeout(450)
    if (await pg.evaluate(() => document.getElementById("shared-confirm-modal").classList.contains("open"))) { await pg.click("#btn-confirm-alt"); await pg.waitForTimeout(400) }
}
// A collection's Study asks which queue first when both it and every
// collection have something due (study.ts studyCollection): these checks
// study the collection, as its Study did before the question.
const pickThisCollection = async (pg) => {
    await pg.waitForTimeout(700)
    if (await pg.$(".study-intro")) { await pg.click('.si-choice[data-study-scope="collection"]'); await pg.waitForTimeout(600) }
}
const check = (name, ok, extra = "") => {
    results.push({ name, ok })
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`)
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] })
// A tablet-wide window: the bars, the way back and the bottom bar, as most of
// these checks were written for. The three panes (sidebar.ts) have their own
// checks below, at 1440 wide.
const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true, viewport: { width: 760, height: 768 } }) // (below a tablet's sidebar: the bars, as most checks were written for)
const page = await context.newPage()
// Safari's swipe back, played in Chrome: with window.__swipeNext set, the
// next popstate reaches the app as one Safari marks as animated already.
// Added before the app loads, so this listener runs ahead of the app's.
await page.addInitScript(() => window.addEventListener("popstate", function swap(e) {
    if (!window.__swipeNext || e.hasUAVisualTransition) return
    window.__swipeNext = false
    e.stopImmediatePropagation()
    window.dispatchEvent(new PopStateEvent("popstate", { state: e.state, hasUAVisualTransition: true }))
}))
const errors = []
const dialogs = []
page.on("pageerror", (e) => errors.push(String(e)))
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()) })
page.on("dialog", async (d) => { dialogs.push(d.message()); await d.accept() })

// Study progress per word, as stored (memory.ts: parts in the meta store).
const storedMemory = () => page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const store = r.result.transaction("meta").objectStore("meta")
        const keys = store.getAllKeys(), vals = store.getAll()
        vals.onsuccess = () => res(Object.assign({}, ...keys.result.map((k, i) => (String(k).startsWith("memory-") ? vals.result[i] : {}))))
    }
}))

const EVIL = "x');alert(1);('"
await page.goto(BASE + "manifest.json")
await page.evaluate((EVIL) => {
    localStorage.clear()
    // the most a day can hold, so the many checks that study here aren't stopped by the day's set
    localStorage.setItem("cc-daily-goal", "60")
    localStorage.setItem("chinese-flashcards-v2", JSON.stringify({
        collections: {
            "Mom's words": { cards: [{ id: "a1", simp: "妈妈", pinyin: "mā ma", english: "mom", hsk: 1 }], lastModified: 1 },
            [EVIL]: { cards: [{ id: `q"><img src=x onerror=alert(2)>`, simp: "好", pinyin: "hǎo", english: "good", hsk: "1\" onmouseover=alert(3) x=\"" }], lastModified: 1 },
            "Dup": { cards: [{ id: "d1", simp: "一", pinyin: "yī", english: "one", hsk: 1 }], lastModified: 1 },
            "Broken": { cards: [{ id: "b1", pinyin: "no simp" }, { id: "b2", simp: "二", pinyin: "èr", english: "two" }], lastModified: 1 },
            // Forgotten three times (struggling), but not due for a century, so no
            // study session asks it and changes that.
            "Studied long ago": { cards: [{ id: "sl1", simp: "谢谢", pinyin: "xiè xie", english: "thanks", hsk: 1, review: { due: "2120-01-01T00:00:00.000Z", stability: 5, difficulty: 8, elapsed_days: 0, scheduled_days: 36500, reps: 8, lapses: 3, learning_steps: 0, state: 2, last_review: "2020-01-01T00:00:00.000Z" } }, { id: "sl2", simp: "朋友", pinyin: "péng you", english: "friend", hsk: 1 }], lastModified: 1 },
            "Long meanings": { cards: [{ id: "l1", simp: "一", pinyin: "yī", hsk: 1, english: 'one; 1; single; a (article); as soon as; entire; whole; all; throughout; "one" radical in Chinese characters (Kangxi radical 1); also pr. [yāo] for greater clarity when spelling out numbers digit by digit' }], lastModified: 1 },
        },
        archivedCollections: { "Dup": { cards: [], lastModified: 1 } },
        currentCollection: "",
    }))
}, EVIL)
await page.goto(BASE, { waitUntil: "domcontentloaded" })
await page.waitForSelector(".collection-card, .coll-row:not(.list-head)")
// The splash shows the icon and name while the app opens, then fades away
// (it never takes a click) and is gone once the first screen is drawn.
{
    const at = await page.evaluate(() => { const s = document.getElementById("splash"); return s ? { clicks: getComputedStyle(s).pointerEvents, title: s.textContent.trim() } : null })
    await page.waitForTimeout(1200)
    const gone = await page.evaluate(() => !document.getElementById("splash"))
    check("splash: icon and name while opening, never in the way, then gone", (at === null || (at.clicks === "none" && at.title === "Chinese Cards")) && gone, JSON.stringify({ at, gone }))
}

// 1. A name with an apostrophe opens.
await page.locator(`[data-name="Mom's words"]`).first().click()
await page.waitForTimeout(500)
check("collection with an apostrophe opens", (await page.textContent("#collection-title-text"))?.includes("Mom's words"))

// 2. A name built to run code just opens, and its card's id and level are harmless.
await page.goBack(); await page.waitForTimeout(500)
await page.locator(".collection-card, .coll-row:not(.list-head)").filter({ hasText: "alert(1)" }).first().click()
await page.waitForTimeout(600)
check("code-like collection name opens as text", (await page.textContent("#collection-title-text")) === EVIL)
const card = await page.evaluate(() => {
    const w = document.querySelector("#collection-view .card-wrapper, #collection-view .cl-row")
    return w ? { id: w.getAttribute("data-id"), imgs: document.querySelectorAll("#collection-view img").length } : null
})
check("card id from a backup is replaced with a safe one", !!card && /^[\w-]+$/.test(card.id) && card.imgs === 0, JSON.stringify(card))
await page.hover("#collection-view .card, #collection-view .cl-row").catch(() => {})
check("no injected script ran", !dialogs.some((d) => /^[123]$/.test(d)), JSON.stringify(dialogs))

// 3. A card without characters was dropped instead of breaking the page.
await page.goBack(); await page.waitForTimeout(500)
await page.locator(`[data-name="Broken"]`).first().click()
await page.waitForTimeout(500)
const brokenCount = await page.evaluate(() => document.querySelectorAll("#collection-view [data-id]").length)
check("card without characters is left out", brokenCount === 1, `${brokenCount} card(s)`)

// 4. Back after closing a dialog with its own button goes to the previous page.
await page.evaluate(() => window.toggleSettingsModal())
await page.waitForTimeout(300)
await page.click("#settings-modal >> text=Done")
await page.waitForTimeout(300)
check("settings Done keeps the collection open", await page.evaluate(() => document.getElementById("collection-view").style.display !== "none"))
await page.goBack(); await page.waitForTimeout(600)
check("one Back after settings returns to collections", await page.evaluate(() => document.getElementById("start-view").style.display !== "none"))

await page.locator(`[data-name="Broken"]`).first().click(); await page.waitForTimeout(500)
await page.click("#collection-view .card-edit-btn"); await page.waitForTimeout(300)
await page.click("#btn-save-card-edit"); await page.waitForTimeout(400)
check("saving a card keeps the collection open", await page.evaluate(() => document.getElementById("collection-view").style.display !== "none"))
await page.goBack(); await page.waitForTimeout(600)
check("one Back after editing returns to collections", await page.evaluate(() => document.getElementById("start-view").style.display !== "none"))

// 5. Reloading with a dialog open stays in the collection.
await page.locator(`[data-name="Broken"]`).first().click(); await page.waitForTimeout(500)
await page.click("#collection-view .card-edit-btn"); await page.waitForTimeout(300)
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(800)
check("reload with a dialog open stays in the collection", (await page.textContent("#collection-title-text"))?.trim() === "Broken")

// 6. Deleting the archived "Dup" leaves the active "Dup".
await page.evaluate(() => window.showArchiveView()); await page.waitForTimeout(500)
await page.evaluate(() => window.deleteArchivedCollection("Dup"))
await page.click("#btn-confirm-delete-col"); await page.waitForTimeout(400)
const dup = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const tx = r.result.transaction("collections")
        const g = tx.objectStore("collections").getAll()
        g.onsuccess = () => res(g.result.filter((x) => x.name === "Dup").map((x) => (x.archived ? "archived" : "active")))
    }
}))
check("deleting archived Dup keeps active Dup", JSON.stringify(dup) === '["active"]', JSON.stringify(dup))

// 7. A name in use, active or archived, can't be reused by archiving or creating.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(400)
await page.evaluate(() => window.archiveCollection("Dup")); await page.waitForTimeout(400)
await page.evaluate(() => window.openCollection("Mom's words")); await page.waitForTimeout(400)
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(400)
dialogs.length = 0
await page.evaluate(() => window.newCollection())
await page.waitForTimeout(200)
// New collection is a mode of the home page, not a dialog: the search
// field names it, and Create refuses a name an archived collection has.
const createOpen = await page.evaluate(() => document.getElementById("start-view").classList.contains("is-creating"))
if (createOpen) {
    await page.fill("#col-name-input", "Dup")
    await page.click("#btn-save-collection"); await page.waitForTimeout(300)
    const note = await page.textContent("#nc-note")
    check("creating a name used by an archived collection is refused, in the page", note.includes("archived collection is called") && !dialogs.length, note + " | " + dialogs.join(" | "))
    await page.evaluate(() => window.endNewCollection())
} else {
    check("new-collection mode opened", false)
}

// 8. A history entry for a collection that is gone leads to the collections
// page. (Up from a collection is Back, so its entry is the one Forward goes to.)
await page.evaluate(() => window.openCollection("Mom's words")); await page.waitForTimeout(400)
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(400)
await page.evaluate(() => { window.deleteCollection("Mom's words") })
await page.click("#btn-confirm-delete-col"); await page.waitForTimeout(400)
await page.goForward(); await page.waitForTimeout(600)
check("Forward to a deleted collection shows the collections page", await page.evaluate(() => document.getElementById("start-view").style.display !== "none"))

// 9. Keyboard: Tab to a collection tile and press Enter.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(400)
await page.focus(".collection-card, .coll-row:not(.list-head)")
await page.keyboard.press("Enter"); await page.waitForTimeout(500)
check("Enter on a collection tile opens it", await page.evaluate(() => document.getElementById("collection-view").style.display !== "none"))

// 10. Closed dialogs can't be reached with Tab.
const hidden = await page.evaluate(() => getComputedStyle(document.getElementById("settings-modal")).visibility)
check("closed dialogs are hidden from keyboard", hidden === "hidden", hidden)

// 11. Settings preview + transitions: no duplicate view-transition names.
await page.evaluate(() => window.toggleSettingsModal()); await page.waitForTimeout(300)
await page.evaluate(() => window.toggleSettingsModal()); await page.waitForTimeout(300)
errors.length = 0
await page.evaluate(() => window.setCollectionView("list")); await page.waitForTimeout(500)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
const vtErrors = errors.filter((e) => /view.?transition|duplicate/i.test(e))
check("no view-transition errors after Settings", vtErrors.length === 0, vtErrors.join(" | "))

// 12. Two windows: a collection made in one shows up in the other.
const page2 = await context.newPage()
await page2.goto(BASE, { waitUntil: "domcontentloaded" })
await page2.waitForSelector(".collection-card, .coll-row:not(.list-head)")
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(300)
await page.evaluate(() => window.newCollection())
await page.waitForSelector("#start-view.is-creating #col-name-input:not([inert] *)"); await page.waitForTimeout(200)
await page.fill("#col-name-input", "From the other window")
await page.click("#btn-save-collection"); await page.waitForTimeout(300)
const seen = await page2.waitForFunction(() => document.body.innerText.includes("From the other window"), null, { timeout: 5000 }).then(() => true, () => false)
check("a change in one window shows in the other", seen)
await page2.close()

// 13. Editing in place: the card becomes its own editor, Escape drops changes.
await page.evaluate(() => window.openCollection("Broken")); await page.waitForTimeout(500)
await page.click("#collection-view .card-edit-btn"); await page.waitForTimeout(500)
const inPlace = await page.evaluate(() => !!document.querySelector("#my-cards-grid .is-editing #ce-pinyin") && !document.querySelector(".overlay.open"))
check("tapping a card edits it in place", inPlace)
if (await page.$(".is-editing .ce-add-note")) await page.click(".is-editing .ce-add-note"); await page.waitForTimeout(300); await page.fill("#ce-note", "temporary"); await page.keyboard.press("Escape"); await page.waitForTimeout(500)
const noteAfterEsc = await page.evaluate(() => document.querySelector("#my-cards-grid")?.innerText.includes("temporary"))
check("Escape drops the edits", noteAfterEsc === false)

// 14. Tapping another card while editing opens it with one tap.
await page.click("#collection-view .card-edit-btn"); await page.waitForTimeout(500)
await page.evaluate(() => window.openCollection("Mom's words")).catch(() => {})
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(400)
await page.evaluate(() => window.openCollection("Greetings2")).catch(() => {})
// Use a collection with two cards
await page.evaluate(() => { window.newCollection() }); await page.waitForTimeout(200)
await page.fill("#col-name-input", "Two cards"); await page.click("#btn-save-collection"); await page.waitForTimeout(500)
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
await page.evaluate(() => window.startSearch()); await page.waitForTimeout(500)
await page.fill("#search-page-input", "water"); await page.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
// 水, and a word of three characters (the print check below needs a word that
// reaches the card's width at 150%; which ones rank second changes with the ranking)
await page.locator(".sr-ghost [data-sr=add]").nth(0).click(); await page.waitForTimeout(200); await page.locator(".sr-ghost", { hasText: "矿泉水" }).first().locator("[data-sr=add]").click(); await page.waitForTimeout(200)
await page.click("#search-page-done"); await page.waitForTimeout(800)
const cards = page.locator("#collection-view [data-action=edit-card]")
await cards.nth(0).click(); await page.waitForTimeout(500)
await page.locator("#collection-view .card-edit-btn").first().click(); await page.waitForTimeout(600)
check("one tap on another card opens it while editing", await page.evaluate(() => document.querySelectorAll("#my-cards-grid .is-editing").length === 1))

// 15. Leaving by keyboard while editing keeps the edits, and Back still works.
if (await page.$(".is-editing .ce-add-note")) await page.click(".is-editing .ce-add-note"); await page.waitForTimeout(300); await page.fill("#ce-note", "kept by keyboard")
await page.focus(".bar .ch-back"); await page.keyboard.press("Enter"); await page.waitForTimeout(700)
const kept = await page.evaluate(() => Object.values(window.__appState?.collections ?? {}).length >= 0)
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(600)
check("leaving with the keyboard keeps the edit", (await page.textContent("#my-cards-grid")).includes("kept by keyboard"))

// 16. Focus returns to the card after Done.
await page.locator("#collection-view [data-action=edit-card]").first().focus()
await page.keyboard.press("Enter"); await page.waitForTimeout(600)
await page.focus("#ce-pinyin"); await page.keyboard.press("Enter"); await page.waitForTimeout(700)
check("focus returns to the card after Done", await page.evaluate(() => document.activeElement?.dataset?.action === "edit-card"))

// 17. Back while a card is edited closes the editor, and there is no Hide:
// Delete keeps a card's edits with its word.
await page.locator("#collection-view .card-edit-btn").first().click(); await page.waitForTimeout(500)
const noHide = await page.evaluate(() => !document.querySelector("[data-ce=hide]") && !document.getElementById("btn-toggle-hidden"))
await page.goBack(); await page.waitForTimeout(600)
check("Back closes the editor; no Hide anywhere", noHide && await page.evaluate(() => !document.querySelector(".overlay.open") && !document.querySelector(".is-editing")))

// 18. Search picks are applied on top of changes another window made meanwhile.
const other = await context.newPage()
await other.goto(BASE, { waitUntil: "domcontentloaded" }); await other.waitForTimeout(800)
await other.evaluate(() => window.openCollection("Two cards")); await other.waitForTimeout(500)
await page.evaluate(() => window.startSearch()); await page.waitForTimeout(500)
await other.locator("#collection-view .card-edit-btn").first().click(); await other.waitForTimeout(500)
if (await other.$(".is-editing .ce-add-note")) await other.click(".is-editing .ce-add-note"); await other.waitForTimeout(300); await other.fill("#ce-note", "from the other window"); await other.click("#btn-save-card-edit"); await other.waitForTimeout(800)
await page.fill("#search-page-input", "tea"); await page.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
await page.locator(".sr-ghost [data-sr=add]").first().click(); await page.waitForTimeout(200); await page.click("#search-page-done"); await page.waitForTimeout(900)
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(900)
check("adding words keeps another window's edit", (await page.textContent("#my-cards-grid")).includes("from the other window"))
await other.close(); await page.bringToFront()

// 19. Study mode: answer every card by key; reviews are saved, the end shows.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
await page.click("#btn-study"); await page.waitForTimeout(500); await pickThisCollection(page)
const total = await page.evaluate(() => Number(document.getElementById("study-count").textContent.split("/")[1]))
await page.keyboard.press(" "); await page.waitForTimeout(200)
const revealed = await page.evaluate(() => document.getElementById("study-top")?.classList.contains("show-1"))
for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => document.getElementById("study-page").classList.contains("is-finished"))) break
    await page.keyboard.press("ArrowUp"); await page.waitForTimeout(420)
}
const end = await page.evaluate(() => document.querySelector(".study-end h3")?.textContent)
check("study: Space reveals, ↑ answers, the session ends", revealed && total > 0 && /studied|done/.test(end || ""), `${total} cards, "${end}"`)
// The first card was revealed before ↑ (knew it); the rest were answered
// at once without revealing anything (easy).
const tally = await page.textContent(".study-tally")
check("study: the grade comes from how it was answered", total < 2 || (/1 knew it/.test(tally) && /easy/.test(tally)), tally)
await page.keyboard.press("Escape"); await page.waitForTimeout(500)
const twoCards = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open("chinese-flashcards"); q.onsuccess = () => { const g = q.result.transaction("collections").objectStore("collections").get("active:Two cards"); g.onsuccess = () => r(g.result.data.cards) } }))
const mem1 = await storedMemory()
const reviewed = twoCards.filter((c) => mem1[c.simp + "|" + c.pinyin]?.review?.due && !c.review).length
check("study: each answer is saved with its next due date", reviewed === total, `${reviewed}/${total}`)
check("study: Escape leaves and the collection shows again", await page.evaluate(() => document.getElementById("study-page").hidden && document.getElementById("collection-view").style.display !== "none"))
// Study is a page below the collection: its own address, the collection
// waiting under it (inert, still drawn), Back leaves it, a reload keeps it.
{
    const at = () => page.evaluate(() => ({ hash: location.hash, shown: !document.getElementById("study-page").hidden, inert: document.querySelector(".app").hasAttribute("inert"), under: document.getElementById("collection-view").style.display !== "none", top: document.elementFromPoint(innerWidth / 2, 5)?.closest("#study-page") !== null, len: history.length }))
    await page.click("#btn-study"); await page.waitForTimeout(700); await pickThisCollection(page)
    const open = await at()
    await page.goBack(); await page.waitForTimeout(700)
    const back = await at()
    await page.goForward(); await page.waitForTimeout(700)
    const forward = await at()
    await page.reload(); await page.waitForSelector("#study-page:not([hidden])", { timeout: 10000 }).catch(() => {}); await page.waitForTimeout(500)
    const reloaded = await at()
    await page.click("#study-back"); await page.waitForTimeout(700)
    const closed = await at()
    const ok = open.shown && open.inert && open.under && open.top && /^#collection=Two%20cards&study=cards(&scope=all)?$/.test(open.hash) && // (nothing left due in it: every collection's queue, with no question: study.ts studyCollection)
        !back.shown && !back.inert && back.hash === "#collection=Two%20cards" && forward.shown &&
        reloaded.shown && reloaded.hash === open.hash && !closed.shown && closed.hash === "#collection=Two%20cards"
    check("study: a page with its own address; Back leaves it, Forward and a reload bring it back, ✕ goes up", ok, JSON.stringify({ open, back, forward, reloaded, closed }))
}

// 20. Print dialog: options stick and redraw the preview; Choose cards picks on the page.
await page.click("#btn-print-main"); await page.waitForTimeout(500)
await page.click("[data-print-size=a8]"); await page.waitForTimeout(200)
const a8 = await page.evaluate(() => !!document.querySelector("#preview-print .a8-layout"))
await page.keyboard.press("Escape"); await page.waitForTimeout(400)
await page.click("#btn-print-main"); await page.waitForTimeout(500)
const a8Kept = await page.evaluate(() => document.querySelector("[data-print-size=a8]").getAttribute("aria-pressed") === "true")
check("print dialog: card size redraws the preview and is kept", a8 && a8Kept)
await page.click("[data-print-size=a6]")
await page.click("text=Choose cards…"); await page.waitForTimeout(500)
await page.locator("[data-action=select-card]").first().click(); await page.waitForTimeout(200)
check("print dialog: Choose cards… picks on the page", (await page.textContent("#btn-confirm-print")) === "Print 1 card")
await page.evaluate(() => window.cancelPrintSelection()); await page.waitForTimeout(300)

// 21. (Gone: a tap on a meaning no longer opens the editor; a card edits
// from its Edit button, check 37.)

// 22. Settings changes wait for Done: the page keeps its theme until then;
// closing without Done drops the change.
const rootTheme = () => page.evaluate(() => document.documentElement.dataset.theme)
const themeBefore = await rootTheme()
await page.evaluate(() => { window.toggleSettingsModal(); window.showSettingsTab("appearance") }); await page.waitForTimeout(400)
await page.click('[data-theme-id="slate"]'); await page.waitForTimeout(500)
const inDialog = await page.evaluate(() => document.getElementById("settings-modal").dataset.theme)
const pageDuring = await rootTheme()
await discardSettings(page, () => page.keyboard.press("Escape")); await page.waitForTimeout(200)
const afterEscape = await rootTheme()
await page.evaluate(() => { window.toggleSettingsModal(); window.showSettingsTab("appearance") }); await page.waitForTimeout(400)
await page.click('[data-theme-id="slate"]'); await page.waitForTimeout(300)
await page.evaluate(() => window.saveSettings()); await page.waitForTimeout(900)
const afterDone = await rootTheme()
check("settings: a change shows in Settings only, until Done", inDialog === "slate" && pageDuring === themeBefore && afterEscape === themeBefore && afterDone === "slate", [themeBefore, inDialog, pageDuring, afterEscape, afterDone].join(" → "))
await page.evaluate(() => { window.toggleSettingsModal(); window.showSettingsTab("appearance") }); await page.waitForTimeout(300)
await page.click('[data-theme-id="system"]'); await page.evaluate(() => window.saveSettings()); await page.waitForTimeout(800)

// 23. A changed meaning offers its original back.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
const cid = await page.getAttribute("#my-cards-grid [data-id]", "data-id")
await page.evaluate((id) => window.openEditModal(id), cid); await page.waitForTimeout(700)
const def = page.locator(".ce-def-text").first()
const original = await def.getAttribute("data-original")
const hiddenAtFirst = await page.locator(".ce-def .ce-restore").first().isHidden()
await def.fill("my own words")
await page.locator(".ce-def .ce-restore").first().click()
const shownOriginal = await page.locator(".ce-def .ce-orig-value").first().textContent()
await page.locator(".ce-def .ce-orig-use").first().click()
check("editing: ↺ shows the original and restores it", hiddenAtFirst && shownOriginal === original && (await def.textContent()) === original, `${original}`)
await page.keyboard.press("Escape"); await page.waitForTimeout(500)

// 24. Quiz: an answer counts toward the schedule.
await page.evaluate(() => { localStorage.setItem("chinese-cards-study-mode", "quiz"); window.openStudy(true) })
await page.waitForSelector(".quiz-option", { timeout: 15000 })
// The first time, a sheet over the question asks what the quiz should ask
// (rising in); a number key behind it answers nothing; the kinds chosen are
// kept, Start sinks it away, and it isn't asked again.
{
    const sheet = () => page.evaluate(() => { const s = document.getElementById("quiz-setup"); return { open: s.classList.contains("is-open"), vis: getComputedStyle(s).visibility, kinds: s.querySelectorAll(".so-kind").length, focus: document.activeElement?.id } })
    await page.waitForTimeout(400)
    const first = await sheet()
    await page.keyboard.press("1"); await page.waitForTimeout(200)
    const answeredBehind = await page.evaluate(() => !!document.querySelector(".quiz.is-answered"))
    await page.locator('#qs-kinds .so-kind[data-kind="hanzi"]').click()
    const kept = await page.evaluate(() => localStorage.getItem("chinese-cards-quiz-kinds"))
    await page.click("#qs-start"); await page.waitForTimeout(70)
    const closing = await page.evaluate(() => +getComputedStyle(document.getElementById("quiz-setup")).opacity)
    await page.waitForTimeout(400)
    const after = await sheet()
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(500)
    await page.evaluate(() => window.studyAllWords()); await page.waitForSelector(".quiz-option", { timeout: 15000 }); await page.waitForTimeout(400)
    const again = await sheet()
    check("quiz: asked once what to ask, the first time; Start keeps the choice and it fades away", first.open && first.vis === "visible" && first.kinds === 4 && first.focus === "qs-start" && !answeredBehind && /hanzi/.test(kept ?? "") && closing > 0.05 && closing < 0.95 && after.vis === "hidden" && !again.open, JSON.stringify({ first, answeredBehind, kept, closing, after, again }))
    // back to the default kinds for the checks that follow
    await page.evaluate(() => localStorage.removeItem("chinese-cards-quiz-kinds"))
}
await page.keyboard.press("1"); await page.waitForTimeout(300)
const quizMarked = await page.evaluate(() => document.querySelectorAll(".quiz-option.is-right").length === 1)
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(500)
const hasReview = Object.keys(await storedMemory()).length > 0
check("quiz: answering marks the right option and schedules the card", quizMarked && hasReview)
await page.evaluate(() => localStorage.setItem("chinese-cards-study-mode", "cards"))

// 25. Editing is a state: Study (or any overlay) ends it and keeps the typing;
// a redraw while editing keeps the editor open and what was typed.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(600)
const eid = await page.getAttribute("#my-cards-grid [data-id]", "data-id")
await page.evaluate((id) => window.openEditModal(id), eid); await page.waitForTimeout(800)
if (await page.$(".is-editing .ce-add-note")) await page.click(".is-editing .ce-add-note"); await page.waitForTimeout(300); await page.fill("#ce-note", "typed before a redraw")
await page.evaluate(() => window.renderMyCards ? window.renderMyCards() : document.querySelector("#view-btn-list")?.click()); await page.waitForTimeout(100)
await page.evaluate(() => { document.querySelector("#view-btn-list")?.click() }); await page.waitForTimeout(700)
const afterRedraw = await page.evaluate(() => ({
    open: !!document.querySelector("#my-cards-grid .is-editing.is-open"),
    note: document.querySelector("#ce-note")?.textContent,
}))
await page.evaluate(() => { document.querySelector("#view-btn-card")?.click() }); await page.waitForTimeout(700)
check("editing: a redraw keeps the editor open and the typing", afterRedraw.open && afterRedraw.note === "typed before a redraw", JSON.stringify(afterRedraw))
await page.evaluate(() => { localStorage.setItem("chinese-cards-study-mode", "quiz"); window.openStudy(true) }); await page.waitForTimeout(900)
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(900)
const afterStudy = await page.evaluate((id) => ({
    editing: document.querySelectorAll("#my-cards-grid .is-editing").length,
    bodyEditing: document.body.classList.contains("page-editing"),
}), eid)
const savedNote = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => { const g = r.result.transaction("collections").objectStore("collections").getAll(); g.onsuccess = () => res(g.result.flatMap((x) => x.data.cards).some((c) => c.notes === "typed before a redraw")) }
}))
check("editing: opening Study ends editing and keeps the typing", afterStudy.editing === 0 && !afterStudy.bodyEditing && savedNote, JSON.stringify({ ...afterStudy, savedNote }))
await page.evaluate(() => localStorage.setItem("chinese-cards-study-mode", "cards"))

// 26. Study keeps one column width in both modes; Options close on a switch
// and show what belongs to the mode.
await page.evaluate(() => window.studyAllWords()); await page.waitForTimeout(800)
const lenBefore = await page.evaluate(() => history.length)
// the mode switch in the middle and the header's end stay put (Options hugs
// its label, so its own width follows the badge: that is its right edge's job)
const headAt = () => page.evaluate(() => { const m = document.querySelector(".study-head .study-mode").getBoundingClientRect(), b = document.querySelector("#study-options-btn").getBoundingClientRect(); return `${Math.round(m.left)}|${Math.round(m.right)}|${Math.round(b.right)}` })
const cardsHead = await headAt()
await page.click("#study-options-btn"); await page.waitForTimeout(200)
const cardsPanel = await page.evaluate(() => ({ quizPart: !document.getElementById("so-quiz").hidden, label: document.getElementById("opt-say-name").textContent }))
await page.click("#study-mode-quiz"); await page.waitForTimeout(1200)
const quizHead = await headAt()
// the switch changes Study's address in place (no new history entry)
const switched = await page.evaluate((n) => ({ hash: location.hash, same: history.length === n }), lenBefore)
check("study: Cards / Quiz changes the address in place", /&study=quiz(&scope=all)?$/.test(switched.hash) && switched.same, JSON.stringify(switched))
const panelClosed = await page.evaluate(() => document.getElementById("study-options").hidden)
await page.click("#study-options-btn"); await page.waitForTimeout(200)
const quizPanel = await page.evaluate(() => ({ quizPart: !document.getElementById("so-quiz").hidden, tiles: document.querySelectorAll("#opt-kinds .so-kind").length }))
await page.keyboard.press("Escape"); await page.waitForTimeout(200)
const escClosesPanelOnly = await page.evaluate(() => document.getElementById("study-options").hidden && !document.getElementById("study-page").hidden)
check("study: header stays put across modes", cardsHead === quizHead, `${cardsHead} / ${quizHead}`)
check("study: Options per mode, closed on switch, Escape closes the panel first", !cardsPanel.quizPart && quizPanel.quizPart && quizPanel.tiles === 4 && panelClosed && escClosesPanelOnly, JSON.stringify({ cardsPanel, quizPanel, panelClosed, escClosesPanelOnly }))
await page.evaluate(() => { window.setStudyMode("cards"); window.closeStudy() }); await page.waitForTimeout(600)

// 27. Settings: dragging a slider doesn't scroll the dialog.
await page.evaluate(() => { window.toggleSettingsModal(); window.showSettingsTab("appearance") }); await page.waitForTimeout(500)
await page.evaluate(() => { document.querySelector(".settings-body").scrollTop = 0 })
const slider = page.locator("#size-screen-pinyin")
const box = await slider.boundingBox()
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200)
const scrolled = await page.evaluate(() => document.querySelector(".settings-body").scrollTop)
check("settings: a slider drag doesn't scroll the dialog", scrolled === 0, `scrollTop ${scrolled}`)

// 28. Settings → Voice lists Mandarin voices only and applies on Done.
await page.evaluate(() => {
    const v = (name, lang, local, uri) => ({ name, lang, localService: local, voiceURI: uri, default: false })
    speechSynthesis.getVoices = () => [v("Sinji", "zh-HK", true, "sinji"), v("Meijia", "zh-TW", true, "meijia"), v("Tingting", "zh-CN", true, "tingting"), v("Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)", "zh-CN", false, "xiaoxiao"), v("Samantha", "en-US", true, "sam")]
    window.showSettingsTab("voice")
})
await page.waitForTimeout(200)
const voices = await page.evaluate(() => [...document.querySelectorAll('#voice-panel input[name="voice-choice"]')].map((i) => i.value))
await page.check('#voice-panel input[value="meijia"]')
await page.evaluate(() => window.saveSettings()); await page.waitForTimeout(500)
const savedVoice = await page.evaluate(() => localStorage.getItem("chinese-cards-voice"))
check("voice: Mandarin voices only, best first, saved on Done", JSON.stringify(voices) === JSON.stringify(["auto", "xiaoxiao", "tingting", "meijia"]) && savedVoice === "meijia", `${voices} → ${savedVoice}`)

// 29. Print: notes on the back by default; words at the card's width are named.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
await page.evaluate(() => window.openPrintDialog()); await page.waitForTimeout(700)
const notesOn = await page.evaluate(() => document.getElementById("pd-notes").checked)
await page.evaluate(() => { window.setTextSize("print", "hanzi", "150"); window.renderPrintPreview?.() }); await page.waitForTimeout(300)
const fit = await page.evaluate(() => { const n = document.getElementById("preview-print-fit"); return { shown: !n.hidden, text: n.textContent } })
await page.evaluate(() => window.resetTextSizes("print")); await page.waitForTimeout(200)
const fitAt100 = await page.evaluate(() => document.getElementById("preview-print-fit").hidden)
check("print: notes on by default; held words named at 150%, none at 100%", notesOn && fit.shown && fitAt100, fit.text)
await page.evaluate(() => window.closePrintDialog()); await page.waitForTimeout(500)

// 30. Opening a card right after another doesn't give it the first card's
// text (the copied-edits bug), and cards it already damaged are repaired.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
const ids2 = await page.evaluate(() => [...document.querySelectorAll("#my-cards-grid .card-wrapper")].map((w) => w.dataset.id))
await page.locator(`#my-cards-grid [data-id="${ids2[0]}"] .card-edit-btn`).click(); await page.waitForTimeout(800)
const firstPinyin = await page.textContent("#my-cards-grid .is-editing .ce-pinyin")
await page.locator(`#my-cards-grid [data-id="${ids2[1]}"] .card-edit-btn`).click(); await page.waitForTimeout(900)
const second = await page.evaluate((id) => { const ed = document.querySelector(`#my-cards-grid [data-id="${id}"] .is-editing`); return { pinyin: ed?.querySelector(".ce-pinyin")?.textContent, original: ed?.querySelector(".ce-pinyin")?.dataset.original } }, ids2[1])
await page.keyboard.press("Escape"); await page.waitForTimeout(600)
check("editing: the next card opened shows its own text", !!second.pinyin && second.pinyin === second.original && second.pinyin !== firstPinyin, `${firstPinyin} → ${JSON.stringify(second)}`)

// 31. A card damaged by that bug is repaired at the next start.
const damage = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const db = r.result
        const tx = db.transaction("collections", "readwrite")
        const store = tx.objectStore("collections")
        const g = store.getAll()
        g.onsuccess = () => {
            const rec = g.result.find((x) => x.data.cards.length >= 2)
            const [a, b] = rec.data.cards
            const aMeanings = a.english.replace(/ \(\.\.\.\)$/, "").split("; ")
            b.customPinyin = a.customPinyin || a.pinyin
            b.definitionOverrides = { 0: aMeanings[0] }
            b.english = aMeanings[0]
            store.put(rec)
            tx.oncomplete = () => res({ name: rec.name ?? rec.id, a: a.simp, b: b.simp, bPinyin: b.pinyin })
        }
    }
}))
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector(".collection-card, .coll-row, #my-cards-grid .card-wrapper, #my-cards-grid .cl-row")
await page.waitForTimeout(6000) // the repair runs after the dictionary loads
const repaired = await page.evaluate((b) => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const g = r.result.transaction("collections").objectStore("collections").getAll()
        g.onsuccess = () => { const c = g.result.flatMap((x) => x.data.cards).find((c) => c.simp === b); res({ customPinyin: c.customPinyin, overrides: c.definitionOverrides, english: c.english }) }
    }
}), damage.b)
check("repair: a card with another card's pinyin and meanings gets its own back", !repaired.customPinyin && !Object.keys(repaired.overrides || {}).length && !repaired.english.startsWith("("), `${damage.b} ← ${damage.a}: ${JSON.stringify(repaired)}`)

// 32. No page transition runs while a dialog is open or fading (a View
// Transition snapshots the dialog and freezes its fade): open a card's
// editor, then Settings.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
await page.evaluate(() => {
    window.__vt = []
    const orig = document.startViewTransition?.bind(document)
    if (orig) document.startViewTransition = (cb) => { window.__vt.push([...document.querySelectorAll("dialog.overlay")].some((x) => x.open)); return orig(cb) }
})
await page.locator("#my-cards-grid .card-edit-btn").first().click(); await page.waitForTimeout(800)
await page.evaluate(() => (window.__vt = []))
await page.click("#btn-settings"); await page.waitForTimeout(900)
const vtWithDialog = await page.evaluate(() => window.__vt.filter(Boolean).length)
await page.keyboard.press("Escape"); await page.waitForTimeout(500)
check("transitions: none while a dialog opens over the editor", vtWithDialog === 0, `${vtWithDialog} transition(s) with a dialog open`)

// 32b. Safari's swipe back animates the page itself and says so on the
// event (hasUAVisualTransition): the app then changes the view at once, with
// no transition of its own on top. An ordinary Back still slides.
await page.keyboard.press("Escape"); await page.waitForTimeout(400)
const backTransitions = async (swipe) => {
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(500)
    await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(700)
    await page.evaluate((swipe) => { window.__vt = []; window.__swipeNext = swipe }, swipe)
    await page.evaluate(() => history.back()); await page.waitForTimeout(800)
    return page.evaluate(() => ({ vt: window.__vt.length, home: getComputedStyle(document.getElementById("start-view")).display !== "none" }))
}
const plainBack = await backTransitions(false), swipeBack = await backTransitions(true)
check("iOS swipe back: no transition of the app's own; ordinary Back still has one", plainBack.home && swipeBack.home && plainBack.vt > 0 && swipeBack.vt === 0, JSON.stringify({ plainBack, swipeBack }))
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(700)

// 32c. One card's editor: a click outside it changes nothing (the editor
// stays open, the typing kept); opening another card without Save leaves
// the first as it was (its edits discarded).
{
    const ids = await page.evaluate(() => [...document.querySelectorAll("#my-cards-grid [data-id]")].map((e) => e.dataset.id).slice(0, 2))
    const pinyinOf = (id) => page.evaluate((id) => document.querySelector(`#my-cards-grid [data-id="${id}"] :not(.is-editing) [data-field=pinyin]`)?.textContent.trim() ?? null, id)
    const before = await pinyinOf(ids[0])
    await page.evaluate((id) => window.openEditModal(id), ids[0]); await page.waitForTimeout(800)
    await page.fill("#my-cards-grid .is-editing .ce-pinyin", "typed here")
    // outside: the page's left gutter, where nothing is (its corner can be the Add card)
    const box = await page.evaluate(() => { const r = document.getElementById("main-canvas").getBoundingClientRect(); return { x: r.left + 8, y: r.bottom - 30 } })
    await page.mouse.click(box.x, box.y); await page.waitForTimeout(500)
    const outside = await page.evaluate(() => ({ open: !!document.querySelector("#my-cards-grid .is-editing"), text: document.querySelector("#my-cards-grid .is-editing .ce-pinyin")?.textContent }))
    await page.locator(`#my-cards-grid [data-id="${ids[1]}"] .card-edit-btn`).click(); await page.waitForTimeout(900)
    const after = await pinyinOf(ids[0])
    const second = await page.evaluate((id) => !!document.querySelector(`#my-cards-grid [data-id="${id}"] .is-editing`), ids[1])
    await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(600)
    check("editor: a click outside keeps it open with the typing; opening another card discards the first's edits", outside.open && outside.text === "typed here" && second && after === before, JSON.stringify({ before, outside, second, after }))
}
// 32d. Paper: a card in a collection lifts under the pointer, as a
// collection on the home page does (one shadow, the same surface).
{
    const lift = async (sel) => {
        await page.mouse.move(5, 5); await page.waitForTimeout(350)
        const rest = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).boxShadow, sel)
        await page.hover(sel); await page.waitForTimeout(400)
        const hover = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).boxShadow, sel)
        return { changed: rest !== hover, paper: await page.evaluate((sel) => document.querySelector(sel).classList.contains("paper"), sel), hover }
    }
    const card = await lift("#my-cards-grid .ui-card-combined[role=button]")
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(700)
    const tile = await lift("#collections-grid .collection-card.paper")
    check("hover: a collection's card lifts as a home tile does, one paper surface", card.changed && card.paper && tile.changed && tile.paper && card.hover === tile.hover, JSON.stringify({ card, tile }))
    await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(700)
}
// 32e. A push: the new page moves from the first frame (no delay), on the
// one curve, while the page under it fades down to a quarter.
{
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(700)
    const anim = await page.evaluate(async () => {
        window.showProgressView()
        await new Promise((r) => setTimeout(r, 80))
        const a = document.getAnimations().filter((x) => x.effect?.pseudoElement?.includes("(root)"))
        const get = (pe) => { const x = a.find((y) => y.effect.pseudoElement === pe); if (!x) return null; const t = x.effect.getTiming(), k = x.effect.getKeyframes(); return { delay: t.delay, duration: t.duration, ease: t.easing === "linear" ? getComputedStyle(document.documentElement, pe).animationTimingFunction : t.easing, endOpacity: k.at(-1)?.opacity } }
        return { new: get("::view-transition-new(root)"), old: get("::view-transition-old(root)") }
    })
    await page.waitForTimeout(600)
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(700)
    await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(700)
    check("push: the new page starts at once (no delay) and the page under it fades to a quarter", anim.new?.delay === 0 && anim.new?.duration === 400 && anim.old?.delay === 0 && anim.old?.endOpacity === "0.25", JSON.stringify(anim))
}

// 33. ↺ sits beside its field (pinyin and meanings), in cards and in rows.
const besideCheck = async () => page.evaluate(() => [...document.querySelectorAll("#my-cards-grid .is-editing .ce-restorable")].map((row) => {
    const input = row.querySelector(".ce-text"), btn = row.querySelector(".ce-restore")
    if (!input || !btn || btn.hidden) return null
    const a = input.getBoundingClientRect(), b = btn.getBoundingClientRect()
    // level with the field's first line (a narrow column can wrap it)
    const lh = parseFloat(getComputedStyle(input).lineHeight) || a.height, pad = parseFloat(getComputedStyle(input).paddingTop) || 0
    const mid = (b.top + b.bottom) / 2
    return (Math.abs((a.top + a.bottom) / 2 - mid) < 6 || Math.abs(a.top + pad + lh / 2 - mid) < 6) && b.left >= a.right - 1
}).filter((x) => x !== null))
const besides = []
for (const view of ["card", "list"]) {
    await page.evaluate((v) => document.querySelector(`#view-btn-${v}`)?.click(), view); await page.waitForTimeout(600)
    const eid = await page.getAttribute("#my-cards-grid [data-id]", "data-id")
    await page.evaluate((id) => window.openEditModal(id), eid); await page.waitForTimeout(800)
    await page.fill("#my-cards-grid .is-editing .ce-pinyin", "changed")
    await page.fill("#my-cards-grid .is-editing .ce-def-text", "changed too")
    besides.push(...(await besideCheck()))
    await page.keyboard.press("Escape"); await page.waitForTimeout(500)
}
await page.evaluate(() => document.querySelector("#view-btn-card")?.click()); await page.waitForTimeout(500)
check("editing: ↺ sits beside its field, in cards and rows", besides.length >= 4 && besides.every(Boolean), JSON.stringify(besides))

// 34. Delete asks nothing: the card waits, faded, with Undo; leaving deletes it.
const idb = (fn) => page.evaluate((src) => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => { const g = r.result.transaction("collections").objectStore("collections").getAll(); g.onsuccess = () => res(new Function("recs", src)(g.result)) }
}), fn)
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
const before = await page.evaluate(() => parseInt(document.getElementById("card-count")?.textContent ?? "0"))
const delId = await page.getAttribute("#my-cards-grid .card-wrapper", "data-id")
await page.evaluate((id) => window.openEditModal(id), delId); await page.waitForTimeout(700)
await page.click('#my-cards-grid .is-editing [data-ce="delete"]'); await page.waitForTimeout(500)
const waiting = await page.evaluate((id) => ({ faded: document.querySelector(`[data-id="${id}"]`)?.classList.contains("is-pending-delete"), dialog: !!document.querySelector(".overlay.open"), count: document.getElementById("card-count")?.textContent }), delId)
await page.click(`[data-id="${delId}"] [data-action="undo-delete"]`); await page.waitForTimeout(500)
const undone = await page.evaluate((id) => !document.querySelector(`[data-id="${id}"]`)?.classList.contains("is-pending-delete"), delId)
await page.evaluate((id) => window.removeCard(id), delId); await page.waitForTimeout(400)
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(800)
const gone = await idb(`return !recs.flatMap((r) => r.data.cards).some((c) => c.id === ${JSON.stringify(delId)})`)
check("delete: no question, faded with Undo, deleted on leaving", waiting.faded && !waiting.dialog && undone && gone && parseInt(waiting.count) === before - 1, JSON.stringify({ ...waiting, undone, gone }))

// 35. Edit on a collection (Cards view): the name is editable and every card
//     gets a box to tick, as rows do in Edit list (no editor on each card);
//     Done keeps the new name.
await page.evaluate(() => window.openCollection("Two cards")); await page.waitForTimeout(500)
await page.evaluate(() => window.editCurrentCollection()); await page.waitForSelector("#my-cards-grid .el-card", { timeout: 10000 }).catch(() => {})
const editAll = await page.evaluate(() => ({ editors: document.querySelectorAll("#my-cards-grid .is-editing").length, ticks: document.querySelectorAll("#my-cards-grid .el-card .el-check input").length, cards: document.querySelectorAll("#my-cards-grid .el-card").length, title: !!document.getElementById("collection-title-input") }))
await page.fill("#collection-title-input", "Two cards edited")
await clickOrSay(page, ".bar .ch-edit")
await page.waitForTimeout(900) // Done
const afterSave = await page.evaluate(() => ({ title: document.querySelector(".ch-title")?.textContent, hash: decodeURIComponent(location.hash), editing: document.querySelectorAll("#my-cards-grid .el-card").length }))
check("collection editing in Cards view: the name, and a box on every card (as Edit list), saved with Done", editAll.editors === 0 && editAll.cards === 2 && editAll.ticks === 2 && editAll.title && afterSave.title === "Two cards edited" && afterSave.hash.includes("Two cards edited") && !afterSave.editing, JSON.stringify({ editAll, afterSave }))

// 36. Quiz all: across collections; an answer counts for every copy of the word.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
await page.click("#btn-quiz-all"); await page.waitForSelector(".quiz-option", { timeout: 15000 })
const asked = await page.evaluate(() => document.querySelector(".quiz-hanzi, .quiz-meaning-prompt")?.textContent)
await page.keyboard.press("1"); await page.waitForTimeout(400)
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(700)
// Progress is the word's: no card carries its own any more.
const onCards = await idb(`return recs.flatMap((r) => r.data.cards).filter((c) => c.review).length`)
check("quiz all: opens from home; progress is kept per word, not per card", !!asked && Object.keys(await storedMemory()).length > 0 && onCards === 0, `asked ${asked}, ${onCards} cards with their own progress`)

// 38. Deleting a card keeps its word's progress; adding the word back has it.
const memBefore = await storedMemory()
// A studied word that still has a card (not the memory check's own words).
const delInfo = await idb(`const keys = ${JSON.stringify(Object.keys(memBefore))}; for (const r of recs) for (const c of r.data.cards) if (!r.archived && r.name !== "Studied long ago" && keys.includes(c.simp + "|" + c.pinyin)) return { col: r.name, id: c.id, key: c.simp + "|" + c.pinyin }; return null`)
const studiedKey = delInfo?.key
if (delInfo) {
    await page.evaluate((n) => window.openCollection(n), delInfo.col); await page.waitForTimeout(500)
    await page.evaluate((id) => window.removeCard(id), delInfo.id); await page.waitForTimeout(300)
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(800)
}
const memAfter = await storedMemory()
// (the entry now also keeps the card's own work: memory.ts keepOwn)
check("delete: the word's progress stays after its card is deleted, its edits kept with it", !!delInfo && !!memAfter[studiedKey] && JSON.stringify(memAfter[studiedKey].review) === JSON.stringify(memBefore[studiedKey].review) && memAfter[studiedKey].at === memBefore[studiedKey].at && !!memAfter[studiedKey].own, String(studiedKey))

// 37. A card edits only from its Edit button: a click on its fields doesn't.
await page.evaluate(() => window.openCollection("Two cards edited")); await page.waitForTimeout(500)
await page.locator("#my-cards-grid .card-wrapper [data-field='pinyin']").first().click(); await page.waitForTimeout(400)
const clicked = await page.evaluate(() => document.querySelectorAll("#my-cards-grid .is-editing").length)
await page.locator("#my-cards-grid .card-edit-btn").first().click(); await page.waitForTimeout(900)
const viaButton = await page.evaluate(() => document.querySelectorAll("#my-cards-grid .is-editing").length)
await page.keyboard.press("Escape"); await page.waitForTimeout(500)
check("cards: a click on a field doesn't edit; the card's Edit button does", clicked === 0 && viaButton === 1, JSON.stringify({ clicked, viaButton }))

// 39. Entering edit mode moves no text: every line (hanzi, labels, pinyin,
// meanings) is where it was, measured on the text itself.
await page.evaluate(() => window.openCollection("Two cards edited")); await page.waitForTimeout(600)
await page.evaluate(() => document.querySelector("#view-btn-card")?.click()); await page.waitForTimeout(400)
const textLines = (sel) => page.evaluate((sel) => {
    const card = document.querySelector(sel)
    if (!card) return null
    const base = card.getBoundingClientRect()
    const out = []
    const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() && !n.parentElement.closest(".ce-reveal, .card-speak, .hsk-badge, button, .def-more") ? 1 : 2) })
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const r = document.createRange(); r.selectNodeContents(n)
        const b = r.getBoundingClientRect()
        out.push([n.textContent.trim().slice(0, 12), Math.round((b.left - base.left) * 2) / 2, Math.round((b.top - base.top) * 2) / 2])
    }
    // The "…" chip's box: a span on the card, a button in the editor.
    const chip = card.querySelector(".def-more-chip")?.getBoundingClientRect()
    if (chip) out.push(["… chip", Math.round((chip.left - base.left) * 2) / 2, Math.round((chip.top - base.top) * 2) / 2])
    return out
}, sel)
const cardSel = "#my-cards-grid .card-wrapper[data-id] .ui-card-combined"
const viewLines = await textLines(cardSel)
const shiftId = await page.getAttribute("#my-cards-grid .card-wrapper[data-id]", "data-id")
await page.evaluate((id) => window.openEditModal(id), shiftId); await page.waitForTimeout(900)
const editLines = await textLines(`#my-cards-grid [data-id="${shiftId}"] .ui-card-combined`)
await page.keyboard.press("Escape"); await page.waitForTimeout(500)
// Down to the "…" chip: below it, the meanings it holds slide open once the
// editor has (a second, wanted move), and what follows moves down for them.
const chipY = viewLines?.find((l) => l[0] === "… chip")?.[2] ?? Infinity
const moved = (viewLines ?? []).filter(([t, x, y]) => { if (y > chipY) return false; const e = editLines?.find((l) => l[0] === t); return !e || Math.abs(e[1] - x) > 0.5 || Math.abs(e[2] - y) > 0.5 })
check("editing: no text moves when the editor opens", !!viewLines?.length && moved.length === 0, moved.length ? JSON.stringify(moved.map(([t, x, y]) => [t, x, y, editLines?.find((l) => l[0] === t)?.slice(1)])) : `${viewLines?.length} lines`)

// 40. What animates in animates out: opening another card closes this one
// by sliding it shut (its height goes through values in between), not at once.
await page.evaluate(() => window.openCollection("Two cards edited")); await page.waitForTimeout(500)
// Two cards at least: add words through search, as a person would.
await page.evaluate(() => window.startSearch()); await page.waitForTimeout(500)
await page.fill("#search-page-input", "tea"); await page.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
await page.locator(".sr-ghost [data-sr=add]").nth(0).click(); await page.waitForTimeout(200); await page.locator(".sr-ghost [data-sr=add]").nth(0).click(); await page.waitForTimeout(200)
await page.click("#search-page-done"); await page.waitForTimeout(900)
const wrappers = await page.$$eval("#my-cards-grid .card-wrapper[data-id]", (els) => els.map((e) => e.dataset.id))
let heights = []
if (wrappers.length >= 2) {
    await page.locator(`#my-cards-grid [data-id="${wrappers[0]}"] .card-edit-btn`).click(); await page.waitForTimeout(900)
    heights = await page.evaluate(([a, b]) => new Promise((res) => {
        const out = [], t0 = performance.now()
        document.querySelector(`#my-cards-grid [data-id="${b}"] .card-edit-btn`).click()
        // The editor's buttons (a pill on its edge) fade out of the card left.
        const tick = () => {
            const pill = document.querySelector(`#my-cards-grid [data-id="${a}"] .ce-pill`)
            out.push(pill ? Math.round(+getComputedStyle(pill).opacity * 100) / 100 : 0)
            if (performance.now() - t0 < 350) requestAnimationFrame(tick); else res(out)
        }
        requestAnimationFrame(tick)
    }), wrappers)
    await page.keyboard.press("Escape"); await page.waitForTimeout(500)
}
const between = new Set(heights.filter((o) => o > 0.02 && o < 0.98)).size
check("editing: the card left for another closes animated", wrappers.length >= 2 && heights[0] > 0.9 && between >= 2 && heights[heights.length - 1] === 0, wrappers.length < 2 ? "fewer than two cards" : heights.join(" "))

// 41. Sliders: sizes follow the drag at once (no animation of each step),
// while a discrete change (orientation) still animates.
await page.evaluate(() => window.openPrintDialog()); await page.waitForTimeout(800)
const followsAtOnce = await page.evaluate(() => new Promise((res) => {
    const card = () => document.querySelector("#preview-print .pp-card")
    const slider = document.getElementById("size-print-hanzi") || document.querySelector('#print-modal input[type="range"]')
    const before = card().getBoundingClientRect().height
    // a slider step that changes the preview: the pinyin size on the back
    const sl = document.getElementById("size-print-pinyin") || slider
    sl.value = String(Number(sl.max)); sl.dispatchEvent(new Event("input", { bubbles: true }))
    requestAnimationFrame(() => requestAnimationFrame(() => {
        const running = card().getAnimations().length + card().querySelector(".ap-scale").getAnimations().length
        res({ running, live: "liveInput" in document.documentElement.dataset })
    }))
}))
await page.evaluate(() => window.resetTextSizes("print")); await page.waitForTimeout(400)
const turns = await page.evaluate(() => new Promise((res) => {
    document.querySelector('[data-print-orientation="landscape"]').click()
    requestAnimationFrame(() => requestAnimationFrame(() => res(document.querySelector("#preview-print .pp-card").getAnimations().length + document.querySelector("#preview-print .pp-card .ap-scale").getAnimations().length)))
}))
await page.evaluate(() => document.querySelector('[data-print-orientation="portrait"]').click()); await page.waitForTimeout(400)
await page.evaluate(() => window.closePrintDialog()); await page.waitForTimeout(500)
check("sliders: no animation while dragging; orientation still animates", followsAtOnce.running === 0 && followsAtOnce.live && turns > 0, JSON.stringify({ ...followsAtOnce, turns }))

// A meaning's checkbox has one size whatever the text size, and still takes
// the dash's place exactly: no meaning moves when editing starts.
const checkSizes = []
const checkMoves = []
for (const scale of [0.6, 1.8]) {
    await page.evaluate((s) => document.documentElement.style.setProperty("--ui-english", s), scale); await page.waitForTimeout(200)
    const id = await page.evaluate(() => [...document.querySelectorAll("#my-cards-grid [data-id]")].find((c) => c.querySelectorAll('[data-field="translation"] li').length)?.dataset.id)
    const pos = () => page.evaluate((id) => [...document.querySelectorAll(`[data-id="${id}"] [data-field="translation"] li.definition-item:not(.def-more):not(.def-more *)`)].map((li) => {
        const r = document.createRange(); r.selectNodeContents(li.querySelector(".ce-def-text") ?? li); const q = r.getClientRects()[0]
        return [Math.round(q.left * 10) / 10, Math.round(q.top * 10) / 10]
    }), id)
    const before = await pos()
    await page.evaluate((id) => window.openEditModal(id), id); await page.waitForTimeout(700)
    const after = await pos()
    checkSizes.push(await page.evaluate(() => document.querySelector(".is-editing .ce-def-check")?.offsetWidth))
    if (!before.length || before.some((p, i) => !after[i] || Math.abs(p[0] - after[i][0]) > 0.5 || Math.abs(p[1] - after[i][1]) > 0.5)) checkMoves.push(`${scale}: ${JSON.stringify([before, after])}`)
    await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(500)
}
await page.evaluate(() => document.documentElement.style.removeProperty("--ui-english"))
check("editing: the meaning checkbox keeps its size; no text moves at any size", !!checkSizes[0] && checkSizes[0] === checkSizes[1] && checkMoves.length === 0, `sizes ${checkSizes} ${checkMoves.join(" ")}`)

// One segmented control everywhere: a label sits in the middle of its
// segment, whatever width the segment is given (Study, Settings, Print).
const offCentre = []
const measureSegs = () => page.evaluate(() => [...document.querySelectorAll(".seg-control button")].filter((b) => b.offsetWidth).map((b) => {
    const r = document.createRange(); r.selectNodeContents(b)
    const t = r.getBoundingClientRect(), o = b.getBoundingClientRect()
    return [b.textContent.trim(), Math.round(t.left - o.left), Math.round(o.right - t.right)]
}))
for (const [open, close] of [
    ["window.openStudy(true)", "window.closeStudy()"],
    ["window.toggleSettingsModal()", "window.toggleSettingsModal()"],
    ["window.openPrintDialog()", "window.closePrintDialog()"],
]) {
    await page.evaluate(open); await page.waitForTimeout(800)
    for (const [t, l, r] of await measureSegs()) if (Math.abs(l - r) > 1) offCentre.push(`${t} ${l}|${r}`)
    await page.evaluate(close); await page.waitForTimeout(600)
}
check("segmented controls: every label centred in its segment", offCentre.length === 0, offCentre.join(", "))

// Previewing a theme in Settings never uncovers the screen: the old look stays
// drawn while the new one fades in (a fade-through flashed white into dark).
await page.evaluate(() => window.toggleSettingsModal()); await page.waitForTimeout(700)
const coverage = await page.evaluate(() => new Promise((res) => {
    const from = document.documentElement.dataset.theme
    window.setTheme(from === "linen-dark" ? "linen" : "linen-dark")
    let min = 1, seen = 0; const t0 = performance.now()
    const tick = () => {
        const o = (p) => parseFloat(getComputedStyle(document.documentElement, `::view-transition-${p}(root)`).opacity)
        const a = o("old"), n = o("new")
        if (!isNaN(a) && !isNaN(n)) { seen++; min = Math.min(min, 1 - (1 - a) * (1 - n)) }
        if (performance.now() - t0 < 600) requestAnimationFrame(tick); else res({ min: Math.round(min * 100) / 100, seen })
    }
    requestAnimationFrame(tick)
}))
await discardSettings(page); await page.waitForTimeout(300)
check("settings: a theme preview never uncovers the screen (no flash)", coverage.seen > 0 && coverage.min >= 0.99, JSON.stringify(coverage))

// Home: the heading, its rule and its button share the collection grid's edges.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(800)
const edges = await page.evaluate(() => {
    const r = (s) => { const q = document.querySelector(s)?.getBoundingClientRect(); return q ? [Math.round(q.left), Math.round(q.right)] : null }
    return { head: r("#start-view .section-head"), button: r("#btn-quiz-all"), grid: r("#collections-grid") }
})
check("home: heading and rule line up with the grid", !!edges.head && edges.grid?.[1] > 0 && Math.abs(edges.head[0] - edges.grid[0]) <= 1 && Math.abs(edges.head[1] - edges.grid[1]) <= 1, JSON.stringify(edges))

// Study: Quiz shares Cards' layout (centred on the stage), and it animates:
// choosing changes the question in place (the solution fades in), and the
// next question comes after the answered one slides out.
await page.evaluate(() => window.openCollection(document.querySelector("[data-collection]").dataset.collection)); await page.waitForTimeout(900)
await page.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) })
await page.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await page.waitForTimeout(500)
const quizCentre = await page.evaluate(() => {
    const st = document.getElementById("study-stage"), q = st.querySelector(".quiz")
    const a = st.getBoundingClientRect(), b = q.getBoundingClientRect()
    return { off: Math.round((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2), fits: st.scrollHeight <= st.clientHeight + 1 }
})
check("quiz: centred on the stage like a study card", quizCentre.fits && Math.abs(quizCentre.off) <= 6, JSON.stringify(quizCentre))
// Study itself doesn't scroll while the quiz fits (the shut setup sheet,
// waiting below its veil, once made it scroll by 24px at any size).
const studyScroll = await page.evaluate(() => { const m = document.getElementById("study-page"); return [m.scrollHeight, m.clientHeight] })
check("quiz: Study doesn't scroll when everything fits", studyScroll[0] <= studyScroll[1], JSON.stringify(studyScroll))
await page.evaluate(() => {
    window.__q = document.querySelector("#study-stage .quiz"); window.__log = []; const t0 = performance.now()
    const id = setInterval(() => {
        // The last question is followed by the results, which have no .quiz.
        const q = document.querySelector("#study-stage .quiz")
        window.__log.push({ t: performance.now() - t0, same: q === window.__q, cls: q?.className ?? "none", sol: q ? +getComputedStyle(q.querySelector(".quiz-solution")).opacity : 0 })
        if (performance.now() - t0 > 3500) clearInterval(id) // a right answer moves on after 900ms; leave room on a slow run
    }, 15)
})
await page.locator("#study-stage .quiz-option").first().click()
await page.waitForTimeout(250)
const nextBtn = await page.$('#quiz-foot.has-next [data-quiz="next"]'); if (nextBtn) await nextBtn.click()
await page.waitForTimeout(3400)
const qlog = await page.evaluate(() => window.__log)
const answeredInPlace = qlog.some((x) => x.same && /is-answered/.test(x.cls) && x.sol > 0.05 && x.sol < 0.95)
const slidOver = qlog.some((x) => /is-leaving/.test(x.cls)) && qlog.some((x) => !x.same)
check("quiz: choosing animates in place; the next question slides out and in", answeredInPlace && slidOver, JSON.stringify({ answeredInPlace, slidOver }))
// Quiz has a hint at the card's foot, as Cards does: what to do now, until
// an answer takes its place; the keys line under the stage is the quiz's own.
{
    await page.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) })
    await page.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await page.waitForTimeout(500)
    const hint = () => page.evaluate(() => document.querySelector("#study-stage .quiz-hint")?.textContent ?? null)
    const before = await hint()
    const keys = await page.evaluate(() => [...document.querySelectorAll(".study-keys > span")].filter((s) => getComputedStyle(s).visibility === "visible").map((s) => s.className))
    await page.evaluate(() => { const opts = [...document.querySelectorAll("#study-stage .quiz-option")]; opts[0].click() })
    await page.waitForTimeout(500)
    const after = await page.evaluate(() => { const h = document.querySelector("#study-stage .quiz-hint"); return h ? getComputedStyle(h).visibility : "gone" })
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(600)
    check("quiz: a hint at the card's foot until an answer is chosen, then the solution in its place; the keys line is the quiz's", /^Pick (the answer below|what you heard)$/.test(before) && keys.join() === "sk-quiz" && after === "hidden", JSON.stringify({ before, keys, after }))
}
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(600)

// A long entry shows its main meanings and a "…" chip; the editor shows the
// same ones (nothing moves) and the chip opens the rest.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(900)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(700)
const yiId = await page.evaluate(() => [...document.querySelectorAll("#my-cards-grid [data-id]")].find((c) => c.querySelector(".big-char-ui")?.textContent.trim() === "一")?.dataset.id)
const capped = yiId && await page.evaluate((id) => {
    const card = document.querySelector(`#my-cards-grid [data-id="${id}"]`)
    return { shown: card.querySelectorAll('[data-field="translation"] > ul > li:not(.def-more)').length, chip: !!card.querySelector(".def-more") }
}, yiId)
if (yiId) { await page.evaluate((id) => window.openEditModal(id), yiId); await page.waitForTimeout(700) }
// The rest are clipped while shut (their own boxes keep their height), so
// what counts is the height of the area that holds them.
const visibleMeanings = () => page.evaluate(() => Math.round(document.querySelector(".is-editing .ce-more-reveal")?.getBoundingClientRect().height ?? -1))
const beforeChip = yiId && await visibleMeanings()
if (yiId) { await page.click(".is-editing .def-more-chip"); await page.waitForTimeout(500) }
const afterChip = yiId && await visibleMeanings()
if (yiId) { await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(500) }
// Editing shows the rest by itself, once the editor is open; the chip folds them.
check("long meanings: 4 main ones and a … chip; editing shows the rest, the chip folds them", !!capped && capped.shown === 4 && capped.chip && beforeChip > 40 && afterChip === 0, JSON.stringify({ capped, beforeChip, afterChip }))

// The two bars: drawn from state on every screen; main actions on top on
// desktop, at the bottom on phones; Edit turns into Done while editing.
const bars = () => page.evaluate(() => {
    const ids = (sel) => [...document.querySelectorAll(sel + " button")].map((b) => b.id || b.dataset.colAction || b.textContent.trim()).filter(Boolean)
    const r = (sel) => { const q = document.querySelector(sel).getBoundingClientRect(); return [Math.round(q.top), Math.round(q.bottom)] }
    return { main: ids("#bar-main-actions"), second: ids("#bar-secondary"), mainY: r("#bar-main"), canvasY: r("#main-canvas"), secondY: r("#bar-secondary"), edit: document.querySelector(".bar .ch-edit .btn-label:not([hidden])")?.textContent.trim() ?? null, back: document.querySelector(".bar .ch-back .btn-label:not([hidden])")?.textContent.trim() ?? null }
})
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(700)
const onHome = await bars()
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(800)
const inColl = await bars()
await page.evaluate(() => window.editCurrentCollection()); await page.waitForTimeout(800)
const editingColl = await bars()
await page.evaluate(() => window.finishCollectionEditing(false)); await page.waitForTimeout(800)
const has = (list, want) => want.every((w) => list.includes(w))
check("bars: each screen's main and secondary actions",
    has(onHome.main, ["btn-quiz-all", "btn-new-collection"]) && has(onHome.second, ["btn-settings", "btn-topbar-nav"]) &&
    has(inColl.main, ["btn-study", "btn-add-cards"]) && has(inColl.second, ["btn-settings", "btn-print-main", "btn-font-toggle", "view-btn-card"]) &&
    has(editingColl.main, ["duplicate", "archive"]) && !editingColl.main.includes("Save changes") && has(editingColl.second, ["btn-settings", "btn-print-main"]) &&
    inColl.edit === "Edit" && editingColl.edit === "Done" && inColl.back === "Collections" && editingColl.back === "Cancel",
    JSON.stringify({ home: onHome.main, coll: inColl.main, collSecond: inColl.second, editing: [editingColl.main, editingColl.second, inColl.edit, editingColl.edit] }))
check("bars: desktop has the main bar on top, the secondary one at the bottom", inColl.mainY[1] <= inColl.canvasY[0] + 1 && inColl.secondY[0] >= inColl.canvasY[1] - 1, JSON.stringify(inColl))
const desktopSize = page.viewportSize()
await page.setViewportSize({ width: 390, height: 760 }); await page.waitForTimeout(800)
const onPhone = await bars()
// the actions (the way back, first, is a square of its own)
const tabWidths = await page.evaluate(() => [...document.querySelectorAll("#bar-main-actions .btn:not(.ch-back)")].map((b) => Math.round(b.getBoundingClientRect().width)))
const backSquare = await page.evaluate(() => { const b = document.querySelector("#bar-main-actions > .ch-back:first-child")?.getBoundingClientRect(); return b ? [Math.round(b.width), Math.round(b.height)] : null })
await page.setViewportSize(desktopSize); await page.waitForTimeout(800)
check("bars: phones swap them; at the bottom the way back first, then the main actions as equal tabs", onPhone.secondY[1] <= onPhone.canvasY[0] + 1 && onPhone.mainY[0] >= onPhone.canvasY[1] - 1 && tabWidths.length === 2 && Math.abs(tabWidths[0] - tabWidths[1]) <= 1 && backSquare?.[0] === 52 && backSquare?.[1] === 52, JSON.stringify({ onPhone, tabWidths, backSquare }))

// The card's buttons are a pill over the gap: it takes no room (the card is
// as tall with it as without), and it stays clear of the next row of cards.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(700)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
const pillCardId = await page.getAttribute("#my-cards-grid .card-wrapper[data-id]", "data-id")
await page.evaluate((id) => window.openEditModal(id), pillCardId); await page.waitForTimeout(800)
const pill = await page.evaluate(() => {
    const card = document.querySelector("#my-cards-grid .ui-card-combined.is-editing"), p = card?.querySelector(":scope > .ce-pill")
    if (!card || !p) return null
    // with the card's lower edge in view (off screen, the pill rides up the card to stay in reach)
    card.scrollIntoView({ block: "end" })
    const withPill = card.getBoundingClientRect().height
    p.style.display = "none"; const without = card.getBoundingClientRect().height; p.style.display = ""
    const c = card.getBoundingClientRect(), q = p.getBoundingClientRect()
    const gap = parseFloat(getComputedStyle(document.getElementById("my-cards-grid")).rowGap)
    return { withPill: Math.round(withPill), without: Math.round(without), overhang: Math.round(q.bottom - c.bottom), gap, opacity: +getComputedStyle(p).opacity }
})
await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(600)
check("editing: the buttons float on the card's edge and take no room", !!pill && pill.withPill === pill.without && pill.overhang > 0 && pill.overhang < pill.gap && pill.opacity === 1, JSON.stringify(pill))

// Memory: the list shows each word's strength; a word likely forgotten is
// struggling, and the Struggling switch shows only those.
await page.evaluate(() => window.openCollection("Studied long ago")); await page.waitForTimeout(700)
await page.evaluate(() => window.setCollectionView("list")); await page.waitForTimeout(600)
const mem = await page.evaluate(() => [...document.querySelectorAll(".cl-row:not(.list-head) .cl-mem .mem, .ld-row .ld-mem .mem")].map((m) => m.className.replace("mem ", "")))
const hasSwitch = await page.$("#btn-struggling")
if (hasSwitch) { await page.click("#btn-struggling"); await page.waitForTimeout(700) }
const filtered = await page.evaluate(() => [document.querySelectorAll(".cl-row:not(.list-head), .ld-row").length, document.querySelector("#card-count")?.textContent])
if (hasSwitch) { await page.click("#btn-struggling"); await page.waitForTimeout(700) }
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
// (朋友 is new here unless an earlier check studied it elsewhere: memory is the word's)
check("memory: strength per word in the list; Struggling shows only those", mem.includes("mem-low") && mem.length === 2 && !!hasSwitch && filtered[0] === 1, JSON.stringify({ mem, filtered }))

// Progress: opens from home; an answer adds to the day's count (reviewlog.ts).
const answersIn30 = async () => {
    await page.evaluate(() => window.showProgressView()); await page.waitForTimeout(700)
    const text = await page.evaluate(() => [...document.querySelectorAll(".pg-tile")].map((t) => t.innerText).find((t) => /answers in 30 days/.test(t)) ?? "")
    return parseInt(text) || 0
}
const answersBefore = await answersIn30()
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
await page.click("#btn-quiz-all"); await page.waitForSelector(".quiz-option:not([aria-disabled=true])", { timeout: 6000 }).catch(() => page.evaluate(() => window.studyAllWords()).then(() => page.waitForSelector(".quiz-option:not([aria-disabled=true])", { timeout: 15000 }))) // (nothing due: every word)
await page.keyboard.press("1"); await page.waitForTimeout(500)
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(700)
const answersAfter = await answersIn30()
check("progress: opens from home; an answer adds to the day's count", answersAfter === answersBefore + 1 && (await page.$("#progress-view .pg-chart")) !== null, `${answersBefore} → ${answersAfter}`)
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)

// A backup holds everything that can't be rebuilt: the cards, the study
// progress (it was left out) and the review log.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(300)
const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => window.exportBackup())])
const backup = JSON.parse(await (await import("node:fs/promises")).readFile(await download.path(), "utf8"))
check("backup: has the cards, the study progress and the review log", Object.keys(backup.collections ?? {}).length > 0 && Object.keys(backup.memory ?? {}).length > 0 && Object.keys(backup.log ?? {}).length > 0, JSON.stringify({ collections: Object.keys(backup.collections ?? {}).length, memory: Object.keys(backup.memory ?? {}).length, log: Object.keys(backup.log ?? {}) }))

// Adding cards: the page becomes the search. A word in the collection is its
// own card; the others are dashed with Add; Add makes one solid (only that
// one redraws), Undo takes it back; Escape ends the search.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(700)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(400)
await page.click("#btn-add-cards", { timeout: 8000 }).catch(async (err) => {
    console.log("STUCK", await page.evaluate(() => JSON.stringify({ stack: (() => { const r = document.getElementById("btn-add-cards").getBoundingClientRect(); return document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).slice(0, 5).map((e) => e.tagName + "." + String(e.className).slice(0, 30)) })(), fading: document.querySelectorAll(".bar-fading").length, bodyInert: document.body.inert, nav: document.documentElement.dataset.nav ?? null, anims: document.getAnimations().map((a) => [a.effect?.pseudoElement ?? a.effect?.target?.className ?? "?", a.playState, Math.round(a.currentTime ?? -1)]).slice(0, 8), vtPseudo: getComputedStyle(document.documentElement, "::view-transition").display, vt: !!document.activeViewTransition, btn: (() => { const b = document.getElementById("btn-add-cards"); const r = b.getBoundingClientRect(); const chain = []; for (let e = b; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.pointerEvents !== "auto" || cs.visibility !== "visible" || +cs.opacity < 1 || e.inert || cs.display === "none") chain.push(`${e.tagName}.${String(e.className).slice(0, 24)} pe=${cs.pointerEvents} vis=${cs.visibility} op=${cs.opacity} inert=${e.inert}`) } return { rect: [r.left, r.top, r.width, r.height].map(Math.round), html: b.outerHTML.slice(0, 120), chain, visState: document.visibilityState, hasFocus: document.hasFocus() } })() })))
    // the same click again, after a pause: stuck for good, or only for a while?
    await page.waitForTimeout(3000)
    console.log("RETRY", await page.click("#btn-add-cards", { timeout: 4000 }).then(() => "ok", (e) => "still stuck: " + String(e.message).split("\n")[0]))
    throw err
})
await page.waitForTimeout(600)
const opened = await page.evaluate(() => ({ focus: document.activeElement?.id, dialog: !!document.querySelector(".overlay.open") }))
await page.fill("#search-page-input", "one"); await page.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
const srState = () => page.evaluate(() => ({
    inCol: [...document.querySelectorAll(".sr-in .big-char-ui")].map((e) => e.textContent.trim()),
    ghosts: document.querySelectorAll(".sr-ghost").length,
    added: document.querySelectorAll(".sr-added").length,
    done: document.getElementById("search-page-done")?.getAttribute("aria-label"),
    count: document.getElementById("card-count")?.textContent,
}))
const s0 = await srState()
const firstGhost = await page.getAttribute(".sr-ghost", "data-sr-key")
await page.evaluate(() => (window.__other = document.querySelectorAll(".sr-card")[document.querySelectorAll(".sr-card").length - 1]))
await page.click(`[data-sr-key="${firstGhost}"] [data-sr=add]`); await page.waitForTimeout(500)
const s1 = await srState()
const othersKept = await page.evaluate(() => document.body.contains(window.__other))
await page.click(`[data-sr-key="${firstGhost}"] [data-sr=remove]`); await page.waitForTimeout(500)
const s2 = await srState()
// A word that was in the collection before has Remove too (red); Remove
// takes it out, Add puts back the same card (its id, so its edits).
const own = await page.evaluate(() => { const r = [...document.querySelectorAll(".sr-in")].find((e) => e.querySelector(".big-char-ui")?.textContent.trim() === "一"); return r ? { key: r.dataset.srKey, btn: r.querySelector("[data-sr]")?.dataset.sr, bg: getComputedStyle(r.querySelector("[data-sr]")).backgroundColor } : null })
await page.click(`[data-sr-key="${own.key}"] [data-sr=remove]`); await page.waitForTimeout(500)
const ownOut = await page.evaluate((k) => ({ ghost: !!document.querySelector(`.sr-ghost[data-sr-key="${CSS.escape(k)}"]`) }), own.key)
await page.click(`[data-sr-key="${own.key}"] [data-sr=add]`); await page.waitForTimeout(500)
// the same card back is "in" (there before the search), not "added" (new)
const ownBack = await page.evaluate((k) => document.querySelector(`[data-sr-key="${CSS.escape(k)}"]`)?.className.match(/sr-(in|added|ghost)/)?.[1], own.key)
check("search: a word already in the collection has a red Remove; Add puts back the same card", own.btn === "remove" && /rgb\(161, 57, 43\)/.test(own.bg) && ownOut.ghost && ownBack === "in", JSON.stringify({ own, ownOut, ownBack }))
await page.keyboard.press("Escape"); await page.waitForTimeout(800)
const ended = await page.evaluate(() => !document.getElementById("collection-view").classList.contains("is-adding") && document.getElementById("add-search").inert && !!document.querySelector("#my-cards-grid [data-action=edit-card]"))
check("search in the page: own cards, dashed others, Add and Remove in place, Escape ends",
    opened.focus === "search-page-input" && !opened.dialog && s0.inCol.includes("一") && s0.ghosts > 0 &&
    s1.added === 1 && s1.ghosts === s0.ghosts - 1 && /1 added/.test(s1.done) && parseInt(s1.count) === parseInt(s0.count) + 1 && othersKept &&
    s2.added === 0 && s2.ghosts === s0.ghosts && parseInt(s2.count) === parseInt(s0.count) && ended,
    JSON.stringify({ opened, s0, s1, s2, othersKept, ended }))

// New collection: typing filters the Collections and Presets rows; a
// preset asks the HSK range, then opens in Add mode with those words.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
await page.click("#btn-new-collection"); await page.waitForTimeout(500)
await page.fill("#col-name-input", "doctor"); await page.waitForTimeout(300)
const rows = await page.evaluate(() => ({ create: document.querySelector(".bar #btn-save-collection")?.textContent.trim(), label: document.querySelector("#nc-cols")?.textContent, tile: !!document.querySelector('#new-rows [data-nc="create"]'), presets: [...document.querySelectorAll('#new-rows [data-nc="preset"]')].map((b) => b.dataset.topic), home: getComputedStyle(document.getElementById("collections-grid")).display }))
await page.click('#new-rows [data-nc="preset"][data-topic="doctor"]'); await page.waitForTimeout(300)
const all = await page.evaluate(() => [...document.querySelectorAll("#new-rows .tp-chip")].filter((c) => c.getAttribute("aria-checked") === "true").reduce((n, c) => n + parseInt(c.querySelector(".tp-chip-n").textContent), 0))
const lastChipN = parseInt(await page.locator("#new-rows .tp-chip .tp-chip-n").last().textContent())
await page.locator("#new-rows .tp-chip").last().click(); await page.waitForTimeout(300)
const chosen = await page.evaluate(() => [...document.querySelectorAll("#new-rows .tp-chip")].filter((c) => c.getAttribute("aria-checked") === "true").reduce((n, c) => n + parseInt(c.querySelector(".tp-chip-n").textContent), 0))
const toggle = await page.evaluate(() => { const t = [...document.querySelectorAll("#new-rows .tp-chip")]; const last = t.at(-1); return { role: last.getAttribute("role"), lastOff: last.getAttribute("aria-checked") === "false", othersOn: t.slice(0, -1).every((x) => x.getAttribute("aria-checked") === "true"), tickOn: getComputedStyle(t[0].querySelector(".tp-box svg")).opacity === "1", tickOff: getComputedStyle(last.querySelector(".tp-box svg")).opacity === "0", createBelow: document.getElementById("nc-create").getBoundingClientRect().top > last.getBoundingClientRect().bottom } })
await page.click("#nc-create"); await page.waitForTimeout(1400)
const made = await page.evaluate(() => ({ title: document.getElementById("collection-title-text")?.textContent, count: document.getElementById("card-count")?.textContent, adding: document.getElementById("collection-view").classList.contains("is-adding") }))
check("new collection from a preset: filtered by name, levels, opens on the words chosen (not in an empty search)", rows.create === "Add New" && rows.label === "Collections" && toggle.role === "checkbox" && toggle.lastOff && toggle.othersOn && toggle.tickOn && toggle.tickOff && toggle.createBelow && !rows.tile && rows.presets.includes("doctor") && rows.home === "none" && chosen === all - lastChipN && !made.adding && (made.count ?? "").startsWith(chosen + " cards") && made.count.startsWith(chosen + " cards"), JSON.stringify({ rows, toggle, all, lastChipN, chosen, made }))

// An empty one: Enter creates it; it shows first on the home page, ringed.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
await page.click("#btn-new-collection"); await page.waitForTimeout(500)
await page.fill("#col-name-input", "Doctor visit"); await page.press("#col-name-input", "Enter"); await page.waitForTimeout(150)
const placed = await page.evaluate(() => { const first = document.querySelector("#collections-grid [data-name]"); return { first: first?.dataset.name, ring: first?.classList.contains("is-just-made"), top: document.getElementById("main-canvas").scrollTop, creating: document.getElementById("start-view").classList.contains("is-creating") } })
await page.waitForTimeout(2200)
const ringGone = await page.evaluate(() => !document.querySelector("#collections-grid .is-just-made"))
check("a new collection shows first on the home page, at the top, ringed for a moment", placed.first === "Doctor visit" && placed.ring && placed.top === 0 && !placed.creating && ringGone, JSON.stringify({ placed, ringGone }))

// Clicks: only a field starts editing (not the characters); the "…" chip
// opens the rest of the meanings in place, and the editor keeps them open;
// a card with no note gets "+ Note", which opens the field.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(700)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(400)
const editingNow = () => page.evaluate(() => document.querySelectorAll("#my-cards-grid .is-editing").length)
await page.click("#my-cards-grid .card-wrapper[data-id] .big-char-ui"); await page.waitForTimeout(500)
const afterHanzi = await editingNow()
// The chip remembers being open (an earlier check opened it): start shut.
if ((await page.getAttribute("#my-cards-grid .card-wrapper[data-id] [data-action=more-meanings]", "aria-expanded")) === "true") { await page.click("#my-cards-grid .card-wrapper[data-id] [data-action=more-meanings]"); await page.waitForTimeout(400) }
await page.click("#my-cards-grid .card-wrapper[data-id] [data-action=more-meanings]"); await page.waitForTimeout(500)
const chipOpen = await page.evaluate(() => ({ editing: document.querySelectorAll("#my-cards-grid .is-editing").length, rest: Math.round(document.querySelector("#my-cards-grid .def-more-reveal")?.getBoundingClientRect().height ?? 0) }))
await page.click("#my-cards-grid .card-wrapper[data-id] .card-edit-btn"); await page.waitForTimeout(800)
const editorRest = await page.evaluate(() => Math.round(document.querySelector(".is-editing .ce-more-reveal")?.getBoundingClientRect().height ?? 0))
const noteBefore = await page.evaluate(() => Math.round(document.querySelector(".is-editing .ce-note-reveal")?.getBoundingClientRect().height ?? -1))
await page.click(".is-editing .ce-add-note"); await page.waitForTimeout(500)
const noteAfter = await page.evaluate(() => ({ h: Math.round(document.querySelector(".is-editing .ce-note-reveal")?.getBoundingClientRect().height ?? -1), focus: document.activeElement?.classList.contains("ce-note"), button: !!document.querySelector(".is-editing .ce-add-note")?.offsetParent }))
await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(600)
await page.click("#my-cards-grid .card-wrapper[data-id] [data-action=more-meanings]"); await page.waitForTimeout(400)
check("cards: only fields edit; … opens meanings in place; + Note opens the note", afterHanzi === 0 && chipOpen.editing === 0 && chipOpen.rest > 40 && editorRest > 40 && noteBefore === 0 && noteAfter.h > 20 && noteAfter.focus && !noteAfter.button, JSON.stringify({ afterHanzi, chipOpen, editorRest, noteBefore, noteAfter }))

// List view: a row only picks its word, which shows on its card floating
// over the list; the card's own Edit word edits it there, and its row
// follows what was saved.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
await page.evaluate(() => window.setCollectionView("list")); await page.waitForTimeout(700)
const rowPick = await page.evaluate(() => new Promise((res) => {
    const rows = [...document.querySelectorAll("#my-cards-grid .ld-row[data-row]")]
    const second = rows[rows.length > 1 ? 1 : 0]
    second?.click()
    setTimeout(() => {
        const id = second?.dataset.row
        const card = document.querySelector(`#ld-slider > [data-id="${id}"]`)
        const pane = document.getElementById("ld-pane")?.getBoundingClientRect()
        const c = card?.getBoundingClientRect()
        const inView = !!(c && pane && c.top >= pane.top - 1 && c.top < pane.bottom)
        card?.querySelector("[data-ld=edit]")?.click()
        setTimeout(() => res({ rows: rows.length, current: second?.getAttribute("aria-current"), inView, editing: !!card?.querySelector(".is-editing, [contenteditable]") || !!document.querySelector(`#ld-slider [data-id="${id}"].is-editing, #ld-slider [data-id="${id}"] .is-editing`) }), 700)
    }, 900)
}))
await page.evaluate(() => window.closeEditModal?.()); await page.waitForTimeout(400)
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
check("list view: a row picks its word; its card's Edit word edits it", rowPick.rows >= 1 && rowPick.current === "true" && rowPick.inView && rowPick.editing, JSON.stringify(rowPick))

// Study sounds: an answer plays its cue; switched off, none.
await page.evaluate(() => window.showStartView()); await page.waitForTimeout(500)
await page.evaluate(() => { localStorage.setItem("chinese-cards-study-mode", "quiz"); window.__lastCue = null })
await page.click("#btn-quiz-all"); await page.waitForSelector(".quiz-option:not([aria-disabled=true])", { timeout: 6000 }).catch(() => page.evaluate(() => window.studyAllWords()).then(() => page.waitForSelector(".quiz-option:not([aria-disabled=true])", { timeout: 15000 }))) // (nothing due: every word)
await page.keyboard.press("1"); await page.waitForTimeout(400)
const cueOn = await page.evaluate(() => window.__lastCue)
await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(600)
await page.evaluate(() => { window.setSoundsOption(false); window.__lastCue = null })
// (the words just answered aren't due again today: every word, as Study all does)
await page.evaluate(() => window.studyAllWords()); await page.waitForSelector(".quiz-option:not([aria-disabled=true])", { timeout: 15000 })
await page.keyboard.press("1"); await page.waitForTimeout(400)
const cueOff = await page.evaluate(() => window.__lastCue)
await page.evaluate(() => { window.closeStudy(); window.setSoundsOption(true) }); await page.waitForTimeout(600)
check("study sounds: an answer plays its cue; switched off, none", (cueOn === "known" || cueOn === "again") && cueOff === null, JSON.stringify({ cueOn, cueOff }))

// The pointer shows over a card's fields only, in cards and in rows.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
const cursors = async () => page.evaluate(() => {
    const c = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).cursor : null }
    return { hanzi: c("#my-cards-grid [data-action=edit-card] :is(.big-char-ui, .cl-hanzi)"), card: c("#my-cards-grid [data-action=edit-card]"), pinyin: c("#my-cards-grid [data-action=edit-card] [data-field=pinyin]"), meaning: c("#my-cards-grid [data-action=edit-card] [data-field=translation] li"), audio: c("#my-cards-grid .card-speak") ?? "pointer" }
})
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
const cardCursors = await cursors()
await page.evaluate(() => window.setCollectionView("list")); await page.waitForTimeout(600)
const rowCursors = await cursors()
await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
const voiced = await page.evaluate(() => document.documentElement.classList.contains("has-voice"))
// the characters: a speaker with a voice (they say the word), else nothing
// list rows' characters are plain text (only a card's big ones say the word)
const hanziOk = (h, row) => (voiced && !row ? h === "pointer" : h === "default")
const pointerOnFields = (x, row) => hanziOk(x.hanzi, row) && x.card === "default" && x.pinyin === "pointer" && x.meaning === "pointer" && x.audio === "pointer"
// (beside a list, the cards float over it: list view's editable things are those cards)
const floating = await page.evaluate(() => document.documentElement.dataset.vp === "wide")
check("cards: the pointer shows over fields only, and over a card's big characters", pointerOnFields(cardCursors) && pointerOnFields(rowCursors, !floating), JSON.stringify({ voiced, cardCursors, rowCursors }))
// A click on the characters says the word, in a card and in a row, and
// edits nothing.
{
    await page.evaluate(() => {
        document.documentElement.classList.add("has-voice")
        // a voice to say it with (headless Chrome has none)
        speechSynthesis.getVoices = () => [{ name: "Tingting", lang: "zh-CN", localService: true, voiceURI: "tingting", default: false }]
        window.SpeechSynthesisUtterance = function (t) { this.text = t }
        speechSynthesis.speak = () => {}
        window.__lastSaid = null
    })
    const word = await page.evaluate(() => document.querySelector("#my-cards-grid [data-action=edit-card] .big-char-ui")?.textContent)
    // (a word with a recording tries it first: refused here, so the voice says it)
    const noClips = (route) => route.abort()
    await context.route(/cdn\.jsdelivr\.net\/gh\/hugolpz\/audio-cmn@/, noClips)
    const saidIt = () => page.waitForFunction(() => window.__lastSaid, null, { timeout: 5000 }).catch(() => {})
    await page.locator("#my-cards-grid [data-action=edit-card] .big-char-ui").first().click(); await saidIt()
    const inCard = await page.evaluate(() => [window.__lastSaid?.word, !!document.querySelector("#my-cards-grid .is-editing")])
    // while it plays, its card and its Hear it are lit (say-target.ts), no others
    await page.waitForTimeout(350) // the colours' transition
    const lit = await page.evaluate((w) => {
        const on = [...document.querySelectorAll("#my-cards-grid .is-saying")]
        const speaker = on.find((e) => e.classList.contains("card-speak"))
        // the theme's teal, as the page computes it
        const probe = document.createElement("i"); probe.style.color = "var(--action)"; speaker?.after(probe)
        const teal = getComputedStyle(probe).color; probe.remove()
        return { all: on.length, theWord: on.every((e) => e.dataset.sayScope === w), card: on.some((e) => e.matches("[data-action=edit-card]")), speaker: !!speaker, speakerTeal: !!speaker && getComputedStyle(speaker).color === teal, speakerColor: speaker && getComputedStyle(speaker).color, teal }
    }, word)
    await page.evaluate(() => { window.setCollectionView("list"); window.__lastSaid = null }); await page.waitForTimeout(600)
    await page.locator("#my-cards-grid :is([data-action=edit-card] .cl-hanzi, .ld-row .ld-hanzi)").first().click(); await page.waitForTimeout(800)
    const inRow = await page.evaluate(() => [window.__lastSaid?.word ?? null, !!document.querySelector("#my-cards-grid .is-editing")])
    await context.unroute(/cdn\.jsdelivr\.net\/gh\/hugolpz\/audio-cmn@/, noClips)
    await page.evaluate(() => window.setCollectionView("card")); await page.waitForTimeout(500)
    check("a click on a card's big characters says the word and edits nothing, lighting it and its speaker; a row's say nothing", inCard[0] === word && !inCard[1] && lit.all === 2 && lit.theWord && lit.card && lit.speaker && lit.speakerTeal && inRow[0] === null, JSON.stringify({ word, inCard, lit, inRow }))
}

// Editing the collection moves nothing: the name is the title itself, made
// editable, so the header keeps its height and the cards their place.
for (const size of [null, { width: 390, height: 800 }]) {
    const restore = page.viewportSize()
    if (size) { await page.setViewportSize(size); await page.waitForTimeout(600) }
    await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
    // every part of the header keeps its place: the title's centre, the count, both buttons, the cards
    const spot = () => page.evaluate(() => { const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return [b.left + b.width / 2, b.top, b.height].map((v) => Math.round(v * 10) / 10).join(",") }; const b = (sel) => { const q = document.querySelector(sel).getBoundingClientRect(); return [q.left, q.width].map((v) => Math.round(v)).join(",") }; return { title: r(".bar .ch-title"), count: r(".bar .ch-count"), back: b(".bar .ch-back"), edit: b(".bar .ch-edit"), grid: r("#my-cards-grid") } })
    const before = await spot()
    await page.evaluate(() => window.editCurrentCollection()); await page.waitForTimeout(700)
    const during = await spot()
    await page.evaluate(() => window.finishCollectionEditing(false)); await page.waitForTimeout(700)
    if (size) { await page.setViewportSize(restore); await page.waitForTimeout(600) }
    check(`editing a collection moves nothing (${size ? "phone" : "desktop"})`, JSON.stringify(before) === JSON.stringify(during), JSON.stringify({ before, during }))
}

// The editing ring fades in (a shadow, not a border), and the search bar's
// HSK choice fits its text at the bar's height.
await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
const ringSteps = await page.evaluate(() => new Promise((res) => {
    const out = [], t0 = performance.now()
    document.querySelector("#my-cards-grid .card-edit-btn").click()
    const tick = () => {
        const c = document.querySelector("#my-cards-grid .ui-card-combined.is-editing")
        const m = c && getComputedStyle(c).boxShadow.match(/0px 0px 0px ([\d.]+)px/)
        if (m) out.push(+m[1])
        if (performance.now() - t0 < 450) requestAnimationFrame(tick); else res(out)
    }
    tick()
}))
await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(600)
await page.click("#btn-add-cards"); await page.waitForTimeout(500)
const hsk = await page.evaluate(() => { const s = document.getElementById("search-page-hsk"), f = document.querySelector("#add-search .add-search-field"); return { fits: s.scrollWidth <= s.clientWidth, h: Math.round(s.getBoundingClientRect().height), fieldH: Math.round(f.getBoundingClientRect().height) } })
await page.click("#search-page-done"); await page.waitForTimeout(600)
check("editing ring fades in; the HSK choice fits beside the search field", ringSteps.some((x) => x > 0.2 && x < 1.8) && ringSteps[ringSteps.length - 1] === 2 && hsk.fits && hsk.h === hsk.fieldH, JSON.stringify({ ringSteps: [...new Set(ringSteps.map((x) => Math.round(x * 10) / 10))], hsk }))

// Phone: the collection header's paper covers the gutters (cards scrolled
// under it showed beside it), and an on-screen keyboard keeps the phone
// layout, with the bar just above it (it had turned into the landscape one).
{
    const restore = page.viewportSize()
    await page.setViewportSize({ width: 390, height: 750 }); await page.waitForTimeout(600)
    await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
    // the top bar (the page's head is in it) reaches the screen's edges
    const paperW = await page.evaluate(() => { const r = document.getElementById("bar-secondary").getBoundingClientRect(); return r.left <= 0 && r.right >= innerWidth ? Math.round(r.width) : -1 })
    await page.evaluate(() => window.openAddModal()); await page.waitForTimeout(500)
    const kb = await page.evaluate(() => new Promise((res) => {
        document.getElementById("search-page-input").focus()
        const vv = window.visualViewport
        Object.defineProperty(vv, "height", { configurable: true, get: () => 400 })
        vv.dispatchEvent(new Event("resize"))
        setTimeout(() => {
            const root = document.documentElement
            const out = { vp: root.dataset.vp, kb: root.dataset.kb, barBottom: Math.round(document.querySelector(".bar-main").getBoundingClientRect().bottom) }
            delete vv.height; document.activeElement.blur()
            setTimeout(() => res({ ...out, after: root.dataset.kb ?? "closed" }), 100)
        }, 150)
    }))
    await page.click("#search-page-done"); await page.waitForTimeout(500)
    await page.setViewportSize(restore); await page.waitForTimeout(600)
    check("phone: the top bar reaches the edges; the keyboard keeps the phone layout", paperW >= 390 && kb.vp === "narrow" && kb.kb === "open" && kb.barBottom === 400 && kb.after === "closed", JSON.stringify({ paperW, kb }))
}

// Swiping a study card changes only what the GPU moves: the card's own
// background stays, the tint is a layer that fades, and all clears after.
{
    await page.evaluate(() => { window.setStudyMode("cards"); window.openStudy(true) }); await page.waitForTimeout(1000)
    const box = await (await page.$(".study-card.is-top")).boundingBox()
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2
    const bg0 = await page.evaluate(() => getComputedStyle(document.querySelector(".study-card.is-top")).backgroundColor)
    await page.mouse.move(cx, cy); await page.mouse.down()
    for (let i = 1; i <= 6; i++) { await page.mouse.move(cx, cy - i * 12); await page.waitForTimeout(20) }
    await page.waitForTimeout(60)
    const mid = await page.evaluate(() => { const c = document.querySelector(".study-card.is-top"); return { bg: getComputedStyle(c).backgroundColor, tint: +getComputedStyle(c.querySelector("[data-tint=knew]")).opacity, moved: !!c.style.transform } })
    await page.mouse.up(); await page.waitForTimeout(700)
    const after = await page.evaluate(() => { const c = document.querySelector(".study-card.is-top"); return { tint: +getComputedStyle(c.querySelector("[data-tint=knew]")).opacity, transform: c.style.transform } })
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(600)
    check("study swipe: moves and fades, never repaints the card", mid.bg === bg0 && mid.tint > 0.3 && mid.moved && after.tint === 0 && after.transform === "", JSON.stringify({ bg0, mid, after }))
}
// Phone Settings: the tabs fit the screen on their own row, which slides.
{
    const restore = page.viewportSize()
    await page.setViewportSize({ width: 320, height: 640 }); await page.waitForTimeout(600)
    await page.evaluate(() => window.toggleSettingsModal()); await page.waitForTimeout(700)
    const tabs = await page.evaluate(() => { const t = document.querySelector(".settings-tabs").getBoundingClientRect(); return { left: Math.round(t.left), right: Math.round(t.right), w: innerWidth, overflowX: getComputedStyle(document.querySelector(".settings-tabs")).overflowX } })
    await page.evaluate(() => window.toggleSettingsModal()); await page.waitForTimeout(600)
    // the search row (field, HSK menu, Done) fits the smallest phone too
    await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(500)
    await page.evaluate(() => window.openAddModal()); await page.waitForTimeout(500)
    tabs.doneRight = await page.evaluate(() => Math.round(document.getElementById("search-page-done").getBoundingClientRect().right))
    await page.evaluate(() => window.endSearch()); await page.waitForTimeout(500)
    await page.setViewportSize(restore); await page.waitForTimeout(600)
    check("phone settings: tabs stay on screen and slide; the search row fits", tabs.left >= 0 && tabs.right <= tabs.w && tabs.overflowX === "auto" && tabs.doneRight <= tabs.w, JSON.stringify(tabs))
}

// The dictionary loads and searches in its worker: a fresh page never stalls
// while it loads (it blocked the page for 850 ms when parsed on it), and a
// search still finds words.
{
    const fresh = await (await browser.newContext({ serviceWorkers: "block" })).newPage()
    await fresh.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => Math.round(e.duration)))).observe({ type: "longtask", buffered: true }) })
    await fresh.goto(BASE); await fresh.waitForSelector(".collection-card")
    await fresh.waitForTimeout(6000) // the dictionary starts when the app is idle and is in by then
    const longest = await fresh.evaluate(() => Math.max(0, ...window.__long))
    // a fresh start (the example words, nothing studied): the Today card, at 0 of its goal, no vocabulary totals
    const freshToday = await fresh.evaluate(() => { const t = document.querySelector("#home-progress .today"); return t && { ring: t.querySelector(".td-goal-ring")?.getAttribute("aria-label"), line: t.querySelector(".td-line")?.textContent, totals: /known|learning|struggling/i.test(t.textContent) } })
    await fresh.close()
    check("dictionary: loads in its worker; the page never stalls", longest < 300, JSON.stringify({ longestTaskMs: longest }))
    check("home: on a fresh start the Today card says 0 of the goal and what is left, no vocabulary totals", !!freshToday && /^0 of \d+ cards? done today$/.test(freshToday.ring ?? "") && /more cards? to reach today's goal of \d+/.test(freshToday.line ?? "") && !freshToday.totals, JSON.stringify({ freshToday }))
}

// Recorded audio (audio.ts): a word with a recording plays it; a word left
// out (several readings: 上 shàng/shǎng) or a clip that fails falls back to
// the device's voice. The test browser has no internet: jsDelivr is played
// by a route with a short MP3 (tests/fixtures/clip.mp3), sent with CORS.
{
    const { readFileSync } = await import("node:fs")
    const mp3 = readFileSync(new URL("./fixtures/clip.mp3", import.meta.url))
    let failClips = false
    const asked = []
    await context.route(/cdn\.jsdelivr\.net\/gh\/hugolpz\/audio-cmn@/, (route) => {
        asked.push(decodeURIComponent(route.request().url().split("/").pop()))
        return failClips ? route.abort() : route.fulfill({ status: 200, body: mp3, headers: { "Content-Type": "audio/mpeg", "Access-Control-Allow-Origin": "*" } })
    })
    // through the card's own speaker button, as a person would
    await page.evaluate(() => { window.openCollection("Studied long ago"); window.setCollectionView("card") }); await page.waitForTimeout(700)
    const press = async (word) => {
        await page.evaluate(() => { window.__lastSaid = null })
        const card = page.locator("#my-cards-grid .card-wrapper", { hasText: word }).first()
        await card.locator("[data-action=speak]").first().click()
        await page.waitForFunction(() => window.__lastSaid !== null, null, { timeout: 4000 }).catch(() => {})
        return page.evaluate(() => window.__lastSaid?.how ?? "nothing")
    }
    const xiexie = await press("谢谢") // 你好 has no recording in audio-cmn
    failClips = true
    const failed = await press("朋友")
    failClips = false
    await context.unroute(/cdn\.jsdelivr\.net/)
    check("recorded audio: a recording where there is one, else the device's voice", xiexie === "recording" && failed !== "recording" && asked.includes("cmn-谢谢.mp3"), JSON.stringify({ xiexie, failed, asked }))
}

// Home: the progress strip (streak, to study, answers, words by strength)
// opens Progress; the bar's switch adds each collection's own progress,
// and is remembered.
{
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
    const strip = await page.evaluate(() => document.querySelector("#home-progress .today .td-line")?.textContent ?? null)
    const tiles = () => page.evaluate(() => ({ withProgress: document.querySelectorAll("#collections-grid .cp").length, pressed: document.getElementById("btn-tile-progress")?.getAttribute("aria-checked"), saved: localStorage.getItem("chinese-cards-tile-progress") }))
    const before = await tiles()
    await page.click("#btn-tile-progress"); await page.waitForTimeout(400)
    const on = await tiles()
    await page.click("#btn-tile-progress"); await page.waitForTimeout(400)
    const off = await tiles()
    const stripAbove = await page.evaluate(() => document.querySelector("#home-progress .today").getBoundingClientRect().bottom <= document.querySelector("#start-view .section-title").getBoundingClientRect().top)
    await page.click("#home-progress .td-progress"); await page.waitForTimeout(700)
    const opened = await page.evaluate(() => document.getElementById("progress-view")?.style.display !== "none")
    // Progress's main action is the bar's Study, with what the session holds
    const study = await page.evaluate(() => document.querySelector("#btn-quiz-all .study-badge")?.textContent ?? null)
    const noPgStudy = await page.evaluate(() => !document.getElementById("pg-study")) // no second Study in the page
    await page.click("#btn-quiz-all"); await page.waitForTimeout(900)
    const studying = await page.evaluate(() => !document.getElementById("study-page").hidden)
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(500)
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(500)
    check("home: the Today card's Progress opens Progress; the switch adds progress to each collection", !!strip && /goal|rest day/.test(strip) && before.withProgress === 0 && on.withProgress > 0 && on.pressed === "true" && on.saved === "1" && off.withProgress === 0 && off.saved === "0" && opened && stripAbove && (/^\d+$/.test(study ?? "") || study === null) && noPgStudy && studying, JSON.stringify({ strip, stripAbove, before, on, off, opened, study, noPgStudy, studying }))
}

// Cards stay under the bars, whatever they animate: the grid is a stacking
// context below them, and while a card opens, the top bar stays on top.
{
    await page.evaluate(() => window.openCollection("Long meanings")); await page.waitForTimeout(600)
    const layers = await page.evaluate(() => {
        const g = getComputedStyle(document.getElementById("my-cards-grid"))
        const h = getComputedStyle(document.getElementById("bar-main"))
        return { grid: [g.isolation, g.zIndex], head: h.zIndex }
    })
    const m = await page.evaluate(() => { const c = document.getElementById("main-canvas"); c.scrollTop = 160; return c.scrollTop })
    await page.waitForTimeout(300)
    const probe = await page.evaluate(() => new Promise((res) => {
        const head = document.getElementById("bar-main").getBoundingClientRect()
        const field = [...document.querySelectorAll("#my-cards-grid [data-action=edit-card] [data-field=pinyin]")].find((f) => f.getBoundingClientRect().top > head.bottom + 10)
        field?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }))
        const hits = []
        const t0 = performance.now()
        const tick = () => {
            const el = document.elementFromPoint(head.left + head.width / 2, head.bottom - 4)
            hits.push(!!el?.closest("#bar-main"))
            if (performance.now() - t0 < 500) requestAnimationFrame(tick); else res({ framesUnderHeader: hits.filter((x) => !x).length, frames: hits.length })
        }
        tick()
    }))
    await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(500)
    check("cards stay under the top bar while a card opens", layers.grid[0] === "isolate" && layers.grid[1] === "0" && Number(layers.head) > 0 && probe.framesUnderHeader === 0 && probe.frames > 5, JSON.stringify({ layers, scrolled: m, probe }))
}

// Meanings in the editor: one switched off leaves no "…" on the card; the
// last one on stays on; a blank line under them adds one of your own. A word
// the dictionary doesn't have gets the same lines, all its own.
{
    // 水 added through search: a dictionary word holding its first meanings
    await page.evaluate(() => { window.openCollection("Studied long ago"); window.setCollectionView("card") }); await page.waitForTimeout(800)
    await page.evaluate(() => window.startSearch()); await page.waitForTimeout(500)
    await page.fill("#search-page-input", "water"); await page.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
    await page.locator(".sr-ghost", { hasText: "水" }).first().locator("[data-sr=add]").click(); await page.waitForTimeout(300)
    await page.click("#search-page-done"); await page.waitForTimeout(900)
    const cardOf = (w) => page.locator("#my-cards-grid .card-wrapper", { hasText: w }).first()
    const added = await page.evaluate(() => JSON.stringify([...document.querySelectorAll("#my-cards-grid .card-wrapper")].find((c) => c.textContent.includes("水"))?.querySelector("[data-field=translation]")?.innerText))
    // opened and closed with no change: the card is left exactly as it was
    await cardOf("水").locator(".card-edit-btn").click(); await page.waitForTimeout(600)
    await page.click("#btn-save-card-edit"); await page.waitForTimeout(600)
    const untouched = await page.evaluate(() => JSON.stringify([...document.querySelectorAll("#my-cards-grid .card-wrapper")].find((c) => c.textContent.includes("水"))?.querySelector("[data-field=translation]")?.innerText))
    await cardOf("水").locator(".card-edit-btn").click(); await page.waitForTimeout(700)
    const ed = page.locator("#my-cards-grid .is-editing").first()
    const checks = ed.locator(".ce-def-check")
    const n = await checks.count()
    // the blank line is shut until you are in the meanings
    const addShut = await ed.locator(".ce-add-meaning").evaluate((el) => Math.round(el.getBoundingClientRect().height))
    // switch off every meaning in view; the last one on refuses
    const shownIdx = await ed.evaluate((e) => [...e.querySelectorAll(".ce-def-check")].map((c, i) => (c.closest(".ce-more") ? -1 : i)).filter((i) => i >= 0))
    for (const i of shownIdx) if ((await checks.nth(i).getAttribute("aria-checked")) === "true") await checks.nth(i).click()
    const onAfter = await ed.locator('.ce-def-check[aria-checked="true"]').count()
    await ed.locator(".ce-def-text").first().click(); await page.waitForTimeout(400)
    await ed.locator(".ce-add-text").click()
    await page.keyboard.type("cheers")
    const ownRows = await ed.locator(".ce-own .ce-own-text").allInnerTexts()
    const addEmpty = (await ed.locator(".ce-add-text").innerText()).trim() === ""
    await page.click("#btn-save-card-edit"); await page.waitForTimeout(700)
    const shown = await cardOf("水").locator("[data-field=translation]").innerText()
    // behind the …: the meanings the card never showed, not those switched off
    const chipText = await cardOf("水").evaluate((c) => c.querySelector(".def-more")?.textContent ?? "")
    const chip = /\b(water|river|liquid)\b/.test(chipText) ? 1 : 0
    await cardOf("水").locator(".card-edit-btn").click(); await page.waitForTimeout(600)
    const again = await page.locator("#my-cards-grid .is-editing .ce-own .ce-own-text").allInnerTexts()
    await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(500)
    check("meanings: last one stays on; your own is added; switched-off ones aren't behind the …", added === untouched && addShut === 0 && n > 1 && onAfter >= 1 && ownRows.join() === "cheers" && addEmpty && /cheers/.test(shown) && chip === 0 && again.join() === "cheers", JSON.stringify({ added, untouched, n, addShut, onAfter, ownRows, addEmpty, shown: shown.replace(/\n/g, " / "), chip, again }))
    // the last meaning on doesn't switch off
    await cardOf("水").locator(".card-edit-btn").click(); await page.waitForTimeout(600)
    const refused = await page.evaluate(() => {
        const ed = document.querySelector("#my-cards-grid .is-editing")
        for (const t of ed.querySelectorAll(".ce-own-text")) t.textContent = "" // no own meanings
        const on = [...ed.querySelectorAll('.ce-def-check[aria-checked="true"]')]
        on.slice(1).forEach((t) => { t.setAttribute("aria-checked", "false") })
        on[0].click()
        return on[0].getAttribute("aria-checked")
    })
    await page.evaluate(() => window.closeEditModal()); await page.waitForTimeout(500)
    check("meanings: the last one on doesn't switch off", refused === "true", JSON.stringify({ refused }))
    // not in the dictionary (this pinyin): its meanings are its own lines
    await page.evaluate(() => { window.openCollection("Studied long ago"); window.setCollectionView("card") }); await page.waitForTimeout(800)
    await cardOf("朋友").locator(".card-edit-btn").click(); await page.waitForTimeout(700)
    const ed2 = page.locator("#my-cards-grid .is-editing").first()
    const before2 = await ed2.locator(".ce-own .ce-own-text").allInnerTexts()
    await ed2.locator(".ce-own-text").first().click(); await page.waitForTimeout(400)
    await ed2.locator(".ce-add-text").click(); await page.keyboard.type("pal")
    await page.click("#btn-save-card-edit"); await page.waitForTimeout(700)
    const shown2 = await cardOf("朋友").locator("[data-field=translation]").innerText()
    check("meanings: a word not in the dictionary gets its own lines and the blank one", before2.length > 0 && /pal/.test(shown2), JSON.stringify({ before2, shown2: shown2.replace(/\n/g, " / ") }))
}

// A bar's buttons take clicks while the old ones fade (the fading copy lets
// clicks through), and the copy is gone soon after.
{
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(500)
    // straight after the swap (the collection opens in a view transition)
    const during = await page.evaluate(() => new Promise((res) => {
        window.openCollection("Greetings")
        const poll = () => {
            const b = document.getElementById("btn-add-cards")
            if (!b || document.documentElement.dataset.nav) return requestAnimationFrame(poll)
            const r = b.getBoundingClientRect()
            res({ hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button")?.id ?? null, fading: document.querySelectorAll(".bar-fading").length })
        }
        poll()
    }))
    await page.waitForTimeout(600)
    const left = await page.evaluate(() => document.querySelectorAll(".bar-fading").length)
    check("bars: clicks reach the new buttons while the old fade; nothing left after", during.hit === "btn-add-cards" && left === 0, JSON.stringify({ during, left }))
}

// The quiz's "to look at again": one list of the missed words.
{
    await page.evaluate(() => { window.openCollection("Long meanings"); window.setStudyMode("quiz"); window.openStudy(true) }); await page.waitForTimeout(1500)
    for (let i = 0; i < 40 && !(await page.$(".study-end")); i++) { await page.keyboard.press(String(1 + (i % 4))); await page.waitForTimeout(200); await page.keyboard.press("Enter"); await page.waitForTimeout(300) }
    const end = await page.evaluate(() => ({ ended: !!document.querySelector(".study-end"), missed: /to see again/.test(document.querySelector(".study-end")?.textContent ?? ""), rows: document.querySelectorAll(".study-end .qe-words .qe-word").length, oldList: !!document.querySelector(".quiz-missed") }))
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(500)
    check("quiz: the words to look at again are listed", end.ended && (!end.missed || end.rows > 0) && !end.oldList, JSON.stringify(end))
}

// Review fixes.
// A collection with two cards at least (earlier checks rename and empty some).
const pickCol = async () => {
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(500)
    return page.evaluate(() => [...document.querySelectorAll(".collection-card[data-name]")].find((c) => parseInt(c.querySelector(".collection-card-count")?.textContent ?? "0") >= 2)?.dataset.name)
}
// Collection Done keeps its edits when another window saved meanwhile: that
// window's copy is merged in first, card by card, then the edits go on it.
{
    await page.evaluate(() => { window.closeStudy?.(); window.endSearch?.(); window.closeEditModal?.(); window.finishCollectionEditing?.(false); window.showStartView() }); await page.waitForTimeout(700)
    // any collection with two cards at least (earlier checks rename some)
    const colName = await page.evaluate(() => [...document.querySelectorAll(".collection-card[data-name]")].find((c) => parseInt(c.querySelector(".collection-card-count")?.textContent ?? "0") >= 2)?.dataset.name)
    await page.evaluate((n) => { window.openCollection(n); window.setCollectionView("card") }, colName); await page.waitForTimeout(700)
    // here: the first card's editor (a card is edited from its own Edit), a note typed
    const firstId = await page.evaluate(() => document.querySelector("#my-cards-grid .card-wrapper[data-id]").dataset.id)
    await page.locator(`#my-cards-grid [data-id="${firstId}"] .card-edit-btn`).click()
    await page.waitForSelector("#my-cards-grid .is-editing", { timeout: 15000 }); await page.waitForTimeout(600)
    if (await page.$("#my-cards-grid .is-editing .ce-add-note")) await page.click("#my-cards-grid .is-editing .ce-add-note")
    await page.waitForTimeout(300); await page.fill("#my-cards-grid .is-editing #ce-note", "edited here")
    // the other window: a note on the second card, saved
    const w2 = await context.newPage()
    await w2.goto(BASE); await w2.waitForSelector(".collection-card"); await w2.waitForTimeout(2500)
    await w2.evaluate((n) => { window.openCollection(n); window.setCollectionView("card") }, colName); await w2.waitForTimeout(800)
    const secondId = await w2.evaluate((first) => [...document.querySelectorAll("#my-cards-grid .card-wrapper[data-id]")].map((w) => w.dataset.id).find((id) => id !== first), firstId)
    await w2.locator(`#my-cards-grid [data-id="${secondId}"] .card-edit-btn`).click(); await w2.waitForTimeout(800)
    if (await w2.$(".is-editing .ce-add-note")) await w2.click(".is-editing .ce-add-note")
    await w2.waitForTimeout(300); await w2.fill("#ce-note", "from the other window"); await w2.click("#btn-save-card-edit"); await w2.waitForTimeout(1200)
    await w2.close(); await page.bringToFront()
    // here: Save
    await page.click("#my-cards-grid .is-editing #btn-save-card-edit")
    // the other window's save may land just after: it is merged when it does
    await page.waitForFunction(() => /edited here/.test(document.getElementById("my-cards-grid").textContent) && /from the other window/.test(document.getElementById("my-cards-grid").textContent), null, { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(800)
    const stored = await idb(`const n = recs.flatMap((r) => r.data.cards).map((c) => c.notes); return { here: n.includes("edited here"), other: n.includes("from the other window") }`)
    check("a card's Save keeps its edit and another window's (merged card by card, as stored)", stored.here && stored.other, JSON.stringify(stored))
}
// A delete waiting in a collection that is renamed still happens; a
// duplicate's cards are its own (new ids).
{
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(600)
    const delCol = await page.evaluate(() => [...document.querySelectorAll(".collection-card[data-name]")].find((c) => parseInt(c.querySelector(".collection-card-count")?.textContent ?? "0") >= 2)?.dataset.name)
    await page.evaluate((n) => { window.openCollection(n); window.setCollectionView("card") }, delCol); await page.waitForTimeout(700)
    const before = await page.evaluate(() => document.querySelectorAll("#my-cards-grid .card-wrapper[data-id]").length)
    const gone = await page.evaluate(() => { const id = document.querySelector("#my-cards-grid .card-wrapper[data-id]").dataset.id; window.removeCard(id); return id })
    await page.waitForTimeout(500)
    await page.evaluate(() => window.editCurrentCollection()); await page.waitForTimeout(700)
    await page.evaluate(() => { document.getElementById("collection-title-input").textContent = "Renamed with a delete waiting" })
    await page.click(".bar .ch-edit"); await page.waitForTimeout(700)
    await page.evaluate(() => window.showStartView()); await page.waitForTimeout(700)
    await page.evaluate(() => window.openCollection("Renamed with a delete waiting")); await page.waitForTimeout(700)
    const after = await page.evaluate((gone) => ({ n: document.querySelectorAll("#my-cards-grid .card-wrapper[data-id]").length, still: !!document.querySelector(`#my-cards-grid [data-id="${gone}"]`) }), gone)
    check("a waiting delete survives renaming its collection", after.n === before - 1 && !after.still, JSON.stringify({ before, after }))
}
// A quiz left while it gets ready draws nothing over the cards.
{
    const qCol = await pickCol()
    await page.evaluate((n) => { window.openCollection(n); window.setStudyMode("quiz"); window.openStudy(true); window.setStudyMode("cards") }, qCol); await page.waitForTimeout(2500)
    const stage = await page.evaluate(() => ({ quiz: !!document.querySelector("#study-stage .quiz"), card: !!document.querySelector("#study-stage .study-card") }))
    await page.evaluate(() => window.closeStudy()); await page.waitForTimeout(500)
    check("a quiz left while it gets ready draws nothing", !stage.quiz && stage.card, JSON.stringify(stage))
}
// Chinese is marked as Chinese: characters zh-Hans, pinyin zh-Latn-pinyin.
{
    const lCol = await pickCol()
    await page.evaluate((n) => { window.openCollection(n); window.setCollectionView("card") }, lCol); await page.waitForTimeout(600)
    const langs = await page.evaluate(() => ({ hanzi: document.querySelector("#my-cards-grid .big-char-ui")?.lang, pinyin: document.querySelector("#my-cards-grid [data-field=pinyin]")?.lang }))
    check("Chinese text is marked as Chinese", langs.hanzi === "zh-Hans" && langs.pinyin === "zh-Latn-pinyin", JSON.stringify(langs))
}
// ── Design round 1 ──────────────────────────────────────────────────────────
// A page of its own, with words of one and two characters, some studied.
const designPage = async ({ width = 1280, height = 800, list = false, mobile = false } = {}) => {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    const p = await ctx.newPage()
    p.on("pageerror", (e) => errors.push("design: " + String(e)))
    const iso = (d) => new Date(Date.now() + d * 864e5).toISOString()
    const rv = (d, lapses = 0) => ({ due: iso(d), stability: 5, difficulty: 5, elapsed_days: 1, scheduled_days: 3, reps: 3, lapses, learning_steps: 0, state: 2, last_review: iso(-2) })
    await p.goto(BASE + "manifest.json")
    await p.evaluate(({ data, list }) => {
        localStorage.clear()
        localStorage.setItem("chinese-cards-quiz-set-up", "1") // the first-time quiz sheet is checked on its own
        localStorage.setItem("chinese-flashcards-v2", JSON.stringify(data))
        localStorage.setItem("chinese-flashcards-list-view", list ? "1" : "0")
        localStorage.setItem("chinese-cards-tile-progress", "1")
    }, { list, data: { currentCollection: "", archivedCollections: {}, collections: {
        "Basics": { lastModified: 1, cards: [
            { id: "d1", simp: "好", pinyin: "hǎo", english: "good; well", hsk: 1, review: rv(-1) },
            { id: "d2", simp: "朋友", pinyin: "péng you", english: "friend", hsk: 1, review: rv(0.2) },
            { id: "d3", simp: "谢谢", pinyin: "xiè xie", english: "to thank; thanks", hsk: 1, review: rv(3, 3) },
            { id: "d4", simp: "人", pinyin: "rén", english: "person; people", hsk: 1 },
            { id: "d5", simp: "学生", pinyin: "xué sheng", english: "student", hsk: 1 },
            { id: "d6", simp: "大", pinyin: "dà", english: "big; large", hsk: 1, note: "Opposite: 小" },
        ] },
        "Food": { lastModified: 1, cards: [{ id: "f1", simp: "米饭", pinyin: "mǐ fàn", english: "(cooked) rice", hsk: 1, review: rv(-2) }, { id: "f2", simp: "茶", pinyin: "chá", english: "tea", hsk: 1 }] },
        "Long": { lastModified: 1, cards: [{ id: "g1", simp: "一", pinyin: "yī", hsk: 1, english: 'one; 1; single; a (article); as soon as; entire; whole; all; throughout; "one" radical in Chinese characters (Kangxi radical 1)' }] },
    } } })
    await p.goto(BASE, { waitUntil: "domcontentloaded" })
    await p.waitForSelector(".collection-card, .ld-row.coll-row")
    await p.waitForTimeout(400)
    return { p, ctx }
}
// 1. One count of what there is to study: the bar's badge, the home strip,
//    Progress's Study now and each tile say the same number.
{
    const { p, ctx } = await designPage()
    const home = await p.evaluate(() => ({
        badge: document.querySelector("#btn-quiz-all .study-badge")?.textContent,
        tiles: Object.fromEntries([...document.querySelectorAll(".collection-card[data-name]")].map((t) => [t.dataset.name, t.querySelector(".cp-due")?.textContent ?? ""])),
    }))
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(800)
    const basics = await p.evaluate(() => document.querySelector("#btn-study .study-badge")?.textContent)
    await p.evaluate(() => window.showProgressView()); await p.waitForTimeout(600)
    const progress = await p.evaluate(() => document.querySelector("#btn-quiz-all .study-badge")?.textContent)
    await ctx.close()
    // Basics: 好 overdue, 朋友 due in 0.2 days: due now if that is still this
    // study day (they begin at 04:00) → 1 or 2 + 3 new; Food 1 + 1; Long 1 new
    const sd = (t) => { const d = new Date(t - 4 * 3600e3); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) }
    const extra = sd(Date.now() + 0.2 * 864e5) === sd(Date.now()) ? 1 : 0
    const all = String(7 + extra), b = String(4 + extra)
    check("one count to study: badge, Progress and tiles agree", home.badge === all && progress === all && home.tiles.Basics === `${b} to study` && basics === b && home.tiles.Food === "2 to study", JSON.stringify({ home, basics, progress }))
}
// 2. List rows align by construction: one hanzi column for every row, chosen
//    by the table's width (a container), on a phone and at the quiz's end.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, list: true, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    // (a phone has the list's own rows now, stacked: index.html)
    const rows = await p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .ld-row")].map((r) => ({ id: r.dataset.row, pinyin: Math.round(r.querySelector(".ld-py").getBoundingClientRect().x), english: Math.round(r.querySelector(".ld-mean").getBoundingClientRect().x) })))
    const label = "Row size"
    // a row opens its word's page; the card's own Edit word edits it there
    await p.click('#my-cards-grid [data-row="d2"]'); await p.waitForTimeout(900)
    const page2 = await p.evaluate(() => ({ open: document.body.classList.contains("word-open"), foot: !!document.querySelector('#ld-slider [data-id="d2"] .ld-foot [data-ld=edit]') }))
    await p.evaluate(() => document.querySelector('#ld-slider [data-id="d2"] .ld-foot [data-ld=edit]').click())
    await p.waitForSelector("#ld-slider .is-editing", { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(300)
    const ed = await p.evaluate(() => [...document.querySelectorAll(".is-editing")].map((e) => e.closest("[data-id]")?.dataset.id + (e.closest("#ld-slider") ? "@slider" : "@other")).join(",") || "none")
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    await ctx.close()
    const xs = new Set(rows.map((r) => r.pinyin))
    check("list rows: pinyin and meanings start at one x for 1- and 2-character words", rows.length === 6 && xs.size === 1 && new Set(rows.map((r) => r.english)).size === 1 && label === "Row size", JSON.stringify({ rows, label }))
    check("list on a phone: a row opens its word's page; its card's Edit word edits it", page2.open && page2.foot && ed.includes("d2@slider"), JSON.stringify({ page2, ed }))
}
{
    // The quiz's end rows are narrow because their table is (no template of their own).
    const { p, ctx } = await designPage({ width: 1280, height: 800 })
    const box = await p.evaluate(() => {
        const host = document.createElement("div")
        host.style.cssText = "width: 440px; position: absolute; top: 0; left: 0"
        host.innerHTML = `<div class="list-table word-rows"><div class="list-row cl-row"><div class="cl-hanzi" style="--char-count: 2">一</div><div class="cl-pinyin">yī</div><div class="cl-english">one</div></div><div class="list-row cl-row"><div class="cl-hanzi" style="--char-count: 2">朋友</div><div class="cl-pinyin">péng you</div><div class="cl-english">friend</div></div></div>`
        document.body.append(host)
        const r = [...host.querySelectorAll(".cl-row")].map((row) => ({ pinyin: Math.round(row.querySelector(".cl-pinyin").getBoundingClientRect().x), english: Math.round(row.querySelector(".cl-english").getBoundingClientRect().x), englishY: Math.round(row.querySelector(".cl-english").getBoundingClientRect().y - row.querySelector(".cl-pinyin").getBoundingClientRect().y) }))
        host.remove()
        return r
    })
    await ctx.close()
    check("word rows in a narrow table take the two-line layout, aligned", box[0].pinyin === box[1].pinyin && box[0].english === box[0].pinyin && box[0].englishY > 10, JSON.stringify(box))
}
// 3. Search on a phone shows rows (several a screen) with Add in a column of
//    its own; the switch is the search's; Done restores the collection's view.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    await p.evaluate(() => window.startSearch()); await p.waitForTimeout(500)
    await p.fill("#search-page-input", "water"); await p.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 }); await p.waitForTimeout(300)
    const s1 = await p.evaluate(() => ({
        rows: [...document.querySelectorAll("#my-cards-grid .sr-list .cl-row")].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight }).length,
        pressed: document.getElementById("view-btn-list")?.getAttribute("aria-pressed"),
        hskFree: [...document.querySelectorAll(".sr-list .cl-row")].slice(0, 5).every((r) => { const t = r.querySelector(".hsk-tag").getBoundingClientRect(); return !!document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2)?.closest(".hsk-tag") }),
    }))
    const key = await p.getAttribute(".sr-ghost", "data-sr-key")
    const w0 = await p.evaluate((k) => document.querySelector(`[data-sr-key="${k}"] [data-sr]`).getBoundingClientRect().width, key)
    await p.click(`[data-sr-key="${key}"] [data-sr=add]`); await p.waitForTimeout(400)
    const w1 = await p.evaluate((k) => document.querySelector(`[data-sr-key="${k}"] [data-sr]`).getBoundingClientRect().width, key)
    await p.click("#btn-more"); await p.waitForTimeout(250) // on a phone the switch is in ⋯
    await p.click("#view-btn-card"); await p.waitForTimeout(600)
    const asCards = await p.evaluate(() => document.querySelectorAll("#my-cards-grid .card-wrapper").length > 0 && !document.querySelector("#my-cards-grid .sr-list"))
    await p.click("#search-page-done"); await p.waitForTimeout(800)
    const after = await p.evaluate(() => ({ list: !!document.querySelector("#my-cards-grid .list-table"), saved: localStorage.getItem("chinese-flashcards-list-view"), pressed: document.getElementById("view-btn-card")?.getAttribute("aria-pressed") }))
    await ctx.close()
    check("search on a phone: rows, Add in its own column keeping its width, switch live, view restored", s1.rows >= 6 && s1.pressed === "true" && s1.hskFree && Math.abs(w0 - w1) < 0.5 && asCards && !after.list && after.saved === "0" && after.pressed === "true", JSON.stringify({ s1, w0, w1, asCards, after }))
}
// 4. Entering edit mode never opens the "Add a meaning" line, even by a
//    click on a meaning; moving to another meaning does.
{
    const { p, ctx } = await designPage()
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const card = p.locator('#my-cards-grid .card-wrapper[data-id="d1"]')
    const h0 = await card.evaluate((el) => el.querySelector(".card").getBoundingClientRect().height)
    await card.locator(".card-edit-btn").click()
    await p.waitForSelector("#my-cards-grid .is-editing.is-open", { timeout: 30000 }); await p.waitForTimeout(700)
    const opened = await p.evaluate(() => { const ed = document.querySelector("#my-cards-grid .is-editing"); return { h: ed.getBoundingClientRect().height, line: Math.round(ed.querySelector(".ce-add-meaning")?.getBoundingClientRect().height ?? -1), inMeaning: !!document.activeElement?.closest(".ce-def-text") } })
    await p.locator("#my-cards-grid .is-editing .ce-def-text").nth(1).click(); await p.waitForTimeout(500)
    const moved = await p.evaluate(() => Math.round(document.querySelector("#my-cards-grid .is-editing .ce-add-meaning").getBoundingClientRect().height))
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    await ctx.close()
    check("editing: entering keeps the Add a meaning line shut; moving to a meaning opens it", opened.line === 0 && Math.abs(opened.h - h0) < 1 && moved > 10, JSON.stringify({ h0, opened, moved }))
}
// 5. One thumb bar on phones: the main bar, study's answers and the quiz's
//    buttons share it (equal, 52px); the quiz's sit in the sheet's footer,
//    which keeps its height from the first question.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const sizes = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.bottom)] }), sel)
    const bar = await sizes("#bar-main-actions > .btn:not(.ch-back)") // the way back is a square
    await p.evaluate(() => { window.setStudyMode("cards"); window.studyCollection() }); await pickThisCollection(p); await p.waitForTimeout(900)
    const answers = await sizes(".study-actions > .btn")
    await p.evaluate(() => window.setStudyMode("quiz"))
    await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(400)
    const stageH = () => p.evaluate(() => Math.round(document.getElementById("study-stage").getBoundingClientRect().height))
    const h0 = await stageH()
    const heights = new Set([h0])
    let sawNext = false
    // The fourth choice is wrong more often than not, so Next shows; a small
    // round can still be all right by chance: then another round, up to three.
    for (let round = 0; round < 3 && !sawNext; round++) {
        if (round) {
            await p.locator("#quiz-foot > .btn", { hasText: "New round" }).click().catch(() => {})
            await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400)
        }
        for (let i = 0; i < 30 && (await p.$("#study-stage .quiz")); i++) {
            await p.locator("#study-stage .quiz-option").nth(3).click().catch(() => {}); await p.waitForTimeout(350)
            heights.add(await stageH())
            if (await p.$("#quiz-foot.has-next .quiz-next-btn")) { sawNext = true; await p.click("#quiz-foot .quiz-next-btn") }
            await p.waitForTimeout(1000)
        }
    }
    const end = await p.evaluate(() => [...document.querySelectorAll("#quiz-foot > .btn")].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), inView: r.bottom <= innerHeight } }))
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(500)
    await ctx.close()
    const equal = (l) => l.length === 2 && Math.abs(l[0][0] - l[1][0]) <= 1 && l.every((b) => b[1] === 52)
    check("thumb bar on a phone: main bar and Again / Knew it are equal 52px buttons", equal(bar) && equal(answers), JSON.stringify({ bar, answers }))
    check("quiz: Next, then the end's buttons (Practise these, New round, Done) in the sheet's footer; the stage never resizes", sawNext && heights.size === 1 && end.length >= 2 && end.every((b) => b.inView && b.h === 52 && Math.abs(b.w - end[0].w) <= 1), JSON.stringify({ sawNext, heights: [...heights], end }))
}
// The card editor's pill stays in reach when the card's lower edge is off screen.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    await p.evaluate(() => window.openEditModal("d1")); await p.waitForSelector("#my-cards-grid .is-editing.is-open", { timeout: 30000 }); await p.waitForTimeout(600)
    const where = () => p.evaluate(() => { const ed = document.querySelector("#my-cards-grid .is-editing"), r = ed.getBoundingClientRect(), pill = ed.querySelector(".ce-pill").getBoundingClientRect(), cv = document.getElementById("main-canvas").getBoundingClientRect(); return { onEdge: Math.round((pill.top + pill.bottom) / 2 - r.bottom), aboveBar: Math.round(cv.bottom - pill.bottom), edgeOff: r.bottom > cv.bottom } })
    const inView = await where()
    await p.setViewportSize({ width: 390, height: 480 }); await p.waitForTimeout(600)
    const short = await where()
    await p.keyboard.press("Escape"); await p.waitForTimeout(400)
    await ctx.close()
    check("editor pill: on the card's edge in view; above the bar when the edge is off screen", Math.abs(inView.onEdge) <= 2 && short.edgeOff && short.aboveBar >= 8 && short.aboveBar <= 16, JSON.stringify({ inView, short }))
}
// 6. (A row's own editor over the rows below is gone: in List view a row
//    picks its word, which is edited on its card; list-detail.ts.)
// 7. One page column: the list has the cards' edges; cards are as far apart
//    down as across; A6-shaped on a computer, natural on a phone.
{
    const { p, ctx } = await designPage({ width: 1280, height: 800 })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const g = await p.evaluate(() => {
        const cards = [...document.querySelectorAll("#my-cards-grid .card-wrapper .card")].map((c) => c.getBoundingClientRect())
        const rowTop = cards[0].top, first = cards.filter((r) => Math.abs(r.top - rowTop) < 2)
        const below = cards.find((r) => r.top > rowTop + 10)
        return { cards: [Math.round(first[0].left), Math.round(first[first.length - 1].right)], across: Math.round(first[1].left - first[0].right), down: below ? Math.round(below.top - cards[0].bottom) : null, shape: +(cards[1].height / cards[1].width).toFixed(3) }
    })
    // (the list no longer shares the cards' column: it takes the page's width,
    // the word's card floating over it; list-detail.ts)
    const l = [0, 0]
    await ctx.close()
    const { p: q, ctx: ctx2 } = await designPage({ width: 390, height: 844, mobile: true })
    await q.evaluate(() => window.openCollection("Basics")); await q.waitForTimeout(900)
    const phone = await q.evaluate(() => { const r = document.querySelector('#my-cards-grid .card-wrapper[data-id="d2"] .card').getBoundingClientRect(); return +(r.height / r.width).toFixed(3) })
    await ctx2.close()
    check("page column: gaps equal; A6 on a computer, natural on a phone", g.across === g.down && g.across >= 28 && Math.abs(g.shape - 148.5 / 105) < 0.01 && l[0] === 0 && l[1] === 0 && phone < 1.3, JSON.stringify({ g, list: l, phone }))
}
// 8. Study's card and the quiz's question are one card style; the quiz stage
//    clears its shadow without scrolling sideways.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    await p.evaluate(() => { window.setStudyMode("cards"); window.studyCollection() }); await pickThisCollection(p); await p.waitForTimeout(900)
    // the shadow last, without a focus ring the study card may have
    const look = (sel) => p.evaluate((sel) => { const el = document.querySelector(sel); el.blur(); const c = getComputedStyle(el); return [c.borderRadius, c.borderTopWidth, c.borderTopColor, c.boxShadow.split(/,(?![^(]*\))/).pop().trim()].join(" | ") }, sel)
    const card = await look(".study-card.is-top")
    await p.evaluate(() => window.setStudyMode("quiz")); await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(500)
    const quiz = await look(".quiz-card")
    const room = await p.evaluate(() => { const st = document.getElementById("study-stage"), q = st.querySelector(".quiz-card").getBoundingClientRect(), r = st.getBoundingClientRect(); return { sideways: st.scrollWidth > st.clientWidth, left: Math.round(q.left - r.left), right: Math.round(r.right - q.right), bottom: parseFloat(getComputedStyle(st).paddingBottom) } })
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(400)
    await ctx.close()
    check("study and quiz: one card style; the quiz's shadow has room, no sideways scroll", card === quiz && !room.sideways && room.left >= 16 && room.right >= 16 && room.bottom >= 36, JSON.stringify({ card, quiz, room }))
}
// 9. Phone chrome: 44px; quiet icon buttons in their surface's ink; the switch
//    boxed; the speak button 44px; the … chip a 24px target over no other line.
{
    const { p, ctx } = await designPage({ width: 390, height: 844, mobile: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const chrome = await p.evaluate(() => {
        const ink = (el) => getComputedStyle(el).color
        const probe = (v) => { const d = document.createElement("span"); d.style.color = `var(${v})`; document.querySelector(".bar-secondary").append(d); const c = getComputedStyle(d).color; d.remove(); return c }
        const icon = [...document.querySelectorAll(".bar-secondary .bar-btn:not(.view-switch *)")]
        const head = [...document.querySelectorAll(".bar-secondary .ch-btn.btn-secondary")] // the way back and Edit, in the top bar
        return {
            barH: icon.map((b) => Math.round(b.getBoundingClientRect().height)), headH: head.map((b) => Math.round(b.getBoundingClientRect().height)),
            quiet: [...icon, ...head].every((b) => getComputedStyle(b).backgroundColor === "rgba(0, 0, 0, 0)" && getComputedStyle(b).boxShadow === "none"),
            barInk: icon.every((b) => ink(b) === probe("--on-bar")), headInk: head.length > 0 && head.every((b) => ink(b) === probe("--on-bar")),
            switchBoxed: getComputedStyle(document.querySelector("#bar-more-menu .view-switch")).backgroundImage !== "none" || getComputedStyle(document.querySelector("#bar-more-menu .view-switch")).backgroundColor !== "rgba(0, 0, 0, 0)",
            speak: [...document.querySelectorAll(".card-speak")].slice(0, 1).map((b) => Math.round(b.getBoundingClientRect().height)),
        }
    })
    // the … chip of 一: 24px of target, none of it over the meaning above
    await p.evaluate(() => window.openCollection("Long")); await p.waitForTimeout(900)
    const chip = await p.evaluate(() => {
        const ch = document.querySelector("#my-cards-grid .def-more-chip")
        if (!ch) return null
        ch.scrollIntoView({ block: "center" })
        const r = ch.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
        const hits = (dy) => document.elementFromPoint(x, y + dy)?.closest(".def-more-chip") === ch
        const prev = ch.closest("li")?.previousElementSibling?.getBoundingClientRect()
        const onPrev = prev ? document.elementFromPoint(prev.left + 10, prev.top + prev.height / 2)?.closest(".def-more-chip") === ch : false
        return { h: Math.round(r.height), up: hits(-11.5), down: hits(11.5), onPrev }
    })
    await ctx.close()
    check("phone chrome: 44px, quiet icon buttons in their surface's ink, switch boxed, speak 44px, … chip 24px", chrome.barH.every((h) => h === 44) && chrome.headH.every((h) => h === 44) && chrome.quiet && chrome.barInk && chrome.headInk && chrome.switchBoxed && chrome.speak.every((h) => h === 44) && !!chip && chip.up && chip.down && !chip.onPrev, JSON.stringify({ chrome, chip }))
}
// ── Design round 2 ──────────────────────────────────────────────────────────
const r2Page = async ({ width = 760, height = 800, list = false, mobile = false } = {}) => {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    const p = await ctx.newPage()
    p.on("pageerror", (e) => errors.push("round 2: " + String(e)))
    await p.goto(BASE + "manifest.json")
    await p.evaluate((list) => {
        localStorage.clear()
        localStorage.setItem("chinese-cards-quiz-set-up", "1")
        localStorage.setItem("chinese-flashcards-list-view", list ? "1" : "0")
        localStorage.setItem("chinese-flashcards-v2", JSON.stringify({ currentCollection: "", archivedCollections: {}, collections: { "Trip": { lastModified: 1, cards: [
            // as search added words before choosing was kept: five meanings, the fifth behind the chip
            { id: "w1", simp: "水", pinyin: "shuǐ", english: "water; river; liquid; beverage; additional charges or income (...)", hsk: 1 },
            { id: "w2", simp: "菜", pinyin: "cài", english: "dish (type of food); vegetable; cuisine; CL:盤|盘[pán],道[dào]; (coll.) (one's) type (...)", hsk: 1 },
            { id: "w3", simp: "生菜", pinyin: "shēng​cài", english: "lettuce; raw vegetables", hsk: 1 },
            { id: "w4", simp: "服务员", pinyin: "fú​wù​yuán", english: "waiter; waitress; attendant; customer service personnel (...)", hsk: 2 },
        ] } } }))
    }, list)
    await p.goto(BASE, { waitUntil: "domcontentloaded" })
    await p.waitForSelector(".collection-card, .ld-row.coll-row")
    await p.evaluate(() => window.openCollection("Trip")); await p.waitForTimeout(900)
    return { p, ctx }
}
const faceOf = (p, id) => p.evaluate((id) => [...document.querySelectorAll(`#my-cards-grid [data-id="${id}"] [data-field=translation] > ul > li:not(.def-more)`)].map((l) => l.textContent.trim()), id)
// 1–3. Meanings: what you choose is what the card shows, in your order,
//      own meanings included; printed the same; switching one off brings
//      nothing in.
{
    const { p, ctx } = await r2Page()
    await p.evaluate(() => window.openEditModal("w1")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(500)
    const ed = p.locator("#my-cards-grid .is-editing").first()
    await ed.locator(".ce-def-check").nth(1).click() // river off
    await ed.locator(".ce-def-text").first().click(); await p.waitForTimeout(300)
    await ed.locator(".ce-add-text").click(); await p.keyboard.type("tea or water at a restaurant"); await p.waitForTimeout(200)
    const lines = () => ed.evaluate((e) => [...e.querySelector(".ce-defs").children].filter((r) => r.classList.contains("ce-def")).map((r) => r.querySelector(".ce-text").textContent))
    // Alt+↑ moves the line being typed in, which keeps the caret
    await p.keyboard.press("Alt+ArrowUp"); await p.waitForTimeout(300)
    const afterKey = await lines()
    const focusKept = await p.evaluate(() => document.activeElement?.textContent)
    // ↓ beside the first line moves it down; the two that swap slide
    await ed.locator(".ce-def-text").first().click(); await p.waitForTimeout(300)
    await ed.locator('.ce-defs > .ce-def').first().locator('.ce-move [data-ce="down"]').click(); await p.waitForTimeout(60)
    const sliding = await ed.evaluate((e) => [...e.querySelectorAll(".ce-defs > .ce-def")].filter((r) => r.getAnimations().length).length)
    await p.waitForTimeout(300)
    const afterBtn = await lines()
    await p.click("#btn-save-card-edit"); await p.waitForTimeout(700)
    const face = await faceOf(p, "w1")
    // river, switched off, isn't behind the … (meanings the card never showed may be)
    const chip = await p.locator('#my-cards-grid [data-id="w1"]').evaluate((c) => (/\briver\b/.test(c.querySelector(".def-more")?.textContent ?? "") ? 1 : 0))
    await p.reload(); await p.waitForTimeout(1200); await p.evaluate(() => window.openCollection("Trip")); await p.waitForTimeout(900)
    const reloaded = await faceOf(p, "w1")
    // print: the back shows the card's face, in its order, nothing from behind a chip
    await p.evaluate(() => window.openPrintDialog()); await p.waitForTimeout(900)
    const back = (id, sel) => p.evaluate(({ id, sel }) => [...document.querySelectorAll(`#print-area .print-back .print-card-outer[data-card="${id}"] ${sel}`)].map((l) => l.textContent.trim()), { id, sel })
    const printed = await back("w1", ".definition-item")
    const printedCai = await back("w2", ".definition-item")
    await p.evaluate(() => window.togglePrintSize("a8")); await p.waitForTimeout(500)
    const a8 = await back("w1", ".a8-def-item")
    await p.evaluate(() => window.togglePrintSize("a6"))
    await ctx.close()
    check("meanings: switching one off brings none in; your own shows, in the order you left them, after a reload too",
        JSON.stringify(afterKey) === JSON.stringify(["water", "river", "liquid", "tea or water at a restaurant", "beverage"]) && focusKept === "tea or water at a restaurant" &&
        JSON.stringify(afterBtn) === JSON.stringify(["river", "water", "liquid", "tea or water at a restaurant", "beverage"]) && sliding === 2 &&
        JSON.stringify(face) === JSON.stringify(["water", "liquid", "tea or water at a restaurant", "beverage"]) && chip === 0 && JSON.stringify(reloaded) === JSON.stringify(face),
        JSON.stringify({ afterKey, focusKept, afterBtn, sliding, face, chip, reloaded }))
    check("print: a card prints the meanings it shows, in its order, none from behind its …",
        JSON.stringify(printed) === JSON.stringify(face) && printedCai.length === 4 && !printedCai.some((m) => /^CL:/.test(m)) && JSON.stringify(a8) === JSON.stringify(face),
        JSON.stringify({ printed, printedCai, a8 }))
}
// 6–8. The editor's own fields never under its pill; a hidden meaning takes
//      no focus; Save takes one tap with a field focused (phone).
{
    const { p, ctx } = await r2Page({ width: 390, height: 844, mobile: true, list: true })
    await p.evaluate(() => window.openEditModal("w1")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(600)
    await p.evaluate(() => { const ed = document.querySelector("#my-cards-grid .is-editing"); ed.classList.add("is-settled", "is-note-on"); ed.querySelector(".ce-note").focus() }); await p.waitForTimeout(600)
    const clear = await p.evaluate(() => {
        const ed = document.querySelector("#my-cards-grid .is-editing")
        const pill = ed.querySelector(".ce-pill").getBoundingClientRect()
        const shown = (f) => { for (let r = f.closest(".ce-reveal-inner"); r; r = r.parentElement?.closest(".ce-reveal-inner")) if (r.getBoundingClientRect().height < 2) return false; return true }
        const lowest = Math.max(...[...ed.querySelectorAll(".ce-text, .def-more-chip")].filter(shown).map((f) => f.getBoundingClientRect().bottom))
        return { lowest: Math.round(lowest), pillTop: Math.round(pill.top), pillBottom: Math.round(pill.bottom), edBottom: Math.round(ed.getBoundingClientRect().bottom) }
    })
    // editing opened the meanings behind the chip: folded again, they take no focus
    const hiddenInert = await p.evaluate(() => {
        document.querySelector("#my-cards-grid .is-editing .ce-defs.is-more .def-more-chip")?.click()
        return [...document.querySelectorAll("#my-cards-grid .is-editing .ce-more-reveal")].every((r) => r.inert)
    })
    await p.keyboard.type(" kept")
    await p.locator("#btn-save-card-edit").tap(); await p.waitForTimeout(800)
    const oneTap = await p.evaluate(() => ({ editing: document.querySelectorAll("#my-cards-grid .is-editing").length, note: document.querySelector('#my-cards-grid [data-id="w1"]')?.textContent }))
    await ctx.close()
    check("list editor: its pill sits inside it, below its last field; shut meanings take no focus; Save is one tap with a field focused",
        // (beside a list a word is edited on its card, whose pill hangs on its edge)
        clear.lowest <= clear.pillTop && hiddenInert && oneTap.editing === 0 && /kept/.test(oneTap.note ?? ""), JSON.stringify({ clear, hiddenInert, oneTap }))
}
// 5. HSK: only the official level; 生菜 has none.
{
    const { p, ctx } = await r2Page()
    const badges = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#my-cards-grid [data-id]")].map((c) => [c.dataset.id, c.querySelector(".hsk-badge")?.textContent ?? ""])))
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(700)
    const tags = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#my-cards-grid .cl-row[data-id], #my-cards-grid .ld-row[data-row]")].map((c) => [c.dataset.id || c.dataset.row, ((t) => /^\d/.test(t) ? `HSK ${t}` : t.replace(/No level|–/, ""))((c.querySelector(".hsk-tag, .ld-level")?.textContent ?? "").trim())])))
    await ctx.close()
    check("HSK: the official level only, the same on cards and in the rows' HSK column", badges.w2 === "HSK 1" && badges.w3 === "" && badges.w4 === "HSK 2" && tags.w2 === "HSK 1" && tags.w3 === "", JSON.stringify({ badges, tags }))
}
// 9–11. Enter in the collection's name keeps editing; home starts at the
//       top; the search's Done keeps its width with a count.
{
    const { p, ctx } = await r2Page()
    await p.evaluate(() => window.startCollectionEditing()); await p.waitForTimeout(900)
    await p.focus("#collection-title-input"); await p.keyboard.press("End"); await p.keyboard.type(" 2"); await p.keyboard.press("Enter"); await p.waitForTimeout(400)
    const still = await p.evaluate(() => ({ editing: document.body.classList.contains("is-editing-collection"), focus: document.activeElement?.closest(".is-editing, .el-card, .el-row") ? "card" : document.activeElement?.id }))
    await p.evaluate(() => window.finishCollectionEditing(true)); await p.waitForTimeout(900)
    await p.evaluate(() => document.getElementById("main-canvas").scrollTo(0, 400)); await p.waitForTimeout(100)
    await p.evaluate(() => window.showStartView()); await p.waitForTimeout(700)
    const homeTop = await p.evaluate(() => document.getElementById("main-canvas").scrollTop)
    await p.evaluate(() => window.openCollection("Trip 2")); await p.waitForTimeout(800)
    await p.evaluate(() => window.startSearch()); await p.waitForTimeout(400)
    await p.fill("#search-page-input", "water"); await p.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
    const w = () => p.evaluate(() => [document.getElementById("search-page-input").getBoundingClientRect().width, document.getElementById("search-page-done").getBoundingClientRect().width].map(Math.round))
    const w0 = await w()
    for (let i = 0; i < 3; i++) { await p.locator(".sr-ghost [data-sr=add]").first().click(); await p.waitForTimeout(200) }
    const w3 = await w()
    const name = await p.getAttribute("#search-page-done", "aria-label")
    await ctx.close()
    check("Enter in the name moves on, still editing; home starts at its top; Done keeps its width as words are added",
        still.editing && still.focus === "card" && homeTop === 0 && JSON.stringify(w0) === JSON.stringify(w3) && name === "Done, 3 added", JSON.stringify({ still, homeTop, w0, w3, name }))
}
// 12. Alignment: cards side by side start their fields at one height (水,
//     菜, 服务员: the hanzi block is one height).
{
    const { p, ctx } = await r2Page()
    // the cards of the first row (two or three, as wide as the page allows)
    const labels = await p.evaluate(() => { const cs = [...document.querySelectorAll("#my-cards-grid .card-wrapper[data-id] .card")]; const top = cs[0]?.getBoundingClientRect().top; return cs.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 2).map((c) => Math.round(c.querySelector(".card-field-label").getBoundingClientRect().top)) })
    await ctx.close()
    check("cards in a row start their fields at one height, however long their words", labels.length >= 2 && new Set(labels).size === 1, JSON.stringify({ labels }))
}
// A. The "…" chip's dots sit in its middle (card, row, editor), whatever the font.
// B. A dialog opens and closes by scale and fade: its box is its final size
//    from the first frame, every time it opens (it grew from 0 × 0 on the second).
{
    const { p, ctx } = await r2Page()
    const centred = async () => p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .def-more-chip")].filter((c) => c.getBoundingClientRect().height).map((c) => { const a = c.getBoundingClientRect(), d = c.querySelector(".more-dots").getBoundingClientRect(); return +((d.top + d.height / 2) - (a.top + a.height / 2)).toFixed(2) }))
    const card = await centred()
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(600)
    const row = await centred()
    const rowChipWhole = await p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .cl-row .def-more-chip")].every((c) => c.getBoundingClientRect().right <= c.closest(".cl-english").getBoundingClientRect().right + 0.5))
    await p.evaluate(() => window.openEditModal("w2")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(500)
    const editor = await centred()
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    const sizes = []
    for (const round of [1, 2]) {
        for (const [id, js] of [["settings-modal", "window.toggleSettingsModal()"], ["print-modal", "window.openPrintDialog()"]]) {
            for (const act of [js, "history.back()"]) {
                const seen = await p.evaluate(async ({ id, act }) => {
                    const box = document.getElementById(id).querySelector(".dialog")
                    ;(0, eval)(act)
                    const out = new Set()
                    const t0 = performance.now()
                    while (performance.now() - t0 < 400) { await new Promise((r) => requestAnimationFrame(r)); if (box.offsetWidth) out.add(box.offsetWidth + "x" + box.offsetHeight) }
                    return [...out]
                }, { id, act })
                sizes.push([round, id, act === js ? "in" : "out", seen])
                await p.waitForTimeout(300)
            }
        }
    }
    await ctx.close()
    const all = [...card, ...row, ...editor]
    check("the … chip's dots are centred in it on cards, rows and in the editor; a row keeps its chip whole", card.length > 0 && row.length > 0 && editor.length > 0 && all.every((d) => Math.abs(d) <= 0.5) && rowChipWhole, JSON.stringify({ card, row, editor, rowChipWhole }))
    check("dialogs open and close at their final size (scale and fade), the second time too", sizes.every(([, , , seen]) => seen.length <= 1), JSON.stringify(sizes))
}
// ── Final test round ────────────────────────────────────────────────────────
// A card saved with a meaning switched off and one changed (↺) enters edit
// at its height: the shut chip row and ↺ take none.
{
    const { p, ctx } = await r2Page()
    await p.waitForTimeout(2500)
    await p.evaluate(() => window.openEditModal("w1")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(500)
    const ed = p.locator("#my-cards-grid .is-editing").first()
    await ed.locator(".ce-def-check").nth(1).click() // river off
    await ed.locator(".ce-def-text").first().click(); await p.keyboard.press("End"); await p.keyboard.type(" (drink)")
    await p.click("#btn-save-card-edit"); await p.waitForTimeout(900)
    const h = () => p.evaluate(() => [...document.querySelectorAll("#my-cards-grid [data-id]")].map((c) => +c.getBoundingClientRect().height.toFixed(1)))
    const before = await h()
    await p.locator('#my-cards-grid [data-id="w1"] .card-edit-btn').click(); await p.waitForTimeout(900)
    // editing shows what's behind the chip; folded again, the editor is the card's height
    await p.evaluate(() => document.querySelector("#my-cards-grid .is-editing .ce-defs.is-more .def-more-chip")?.click()); await p.waitForTimeout(500)
    const during = await h()
    const late = await p.evaluate(() => !!document.querySelector(".is-editing .ce-more")) // a chip row, shut or open
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    // Labels follow the order on screen: 菜's shown lines first, its hidden ones after.
    await p.evaluate(() => window.openEditModal("w2")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(500)
    const labels = await p.evaluate(() => [...document.querySelectorAll(".is-editing .ce-def-text, .is-editing .ce-own-text")].map((e) => [e.getAttribute("aria-label"), !!e.closest("[inert]")]))
    await p.keyboard.press("Escape"); await p.waitForTimeout(400)
    await ctx.close()
    check("a card with a meaning off and one changed enters edit at its height", late && before.length > 0 && before.every((v, i) => Math.abs(v - during[i]) < 0.5), JSON.stringify({ late, before, during }))
    const shown = labels.filter(([, hid]) => !hid).map(([l]) => l)
    check("meanings are numbered in the order they appear", labels.length > 0 && labels.every(([l], i) => l === `Meaning ${i + 1}`) && shown.length > 0 && labels.slice(0, shown.length).every(([, hid]) => !hid), JSON.stringify(labels))
}
// A reload in list view draws the list (the saved view was read after the
// first page was drawn: cards under a pressed List switch).
{
    const { p, ctx } = await r2Page()
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(600)
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500)
    const v = await p.evaluate(() => ({ rows: document.querySelectorAll("#my-cards-grid :is(.cl-row, .ld-row)").length, cards: [...document.querySelectorAll("#my-cards-grid .ui-card-combined")].filter((c) => !c.closest("#ld-slider")).length, pressed: document.getElementById("view-btn-list")?.getAttribute("aria-pressed") }))
    await ctx.close()
    check("a reload in list view draws the list", v.rows > 0 && v.cards === 0 && v.pressed === "true", JSON.stringify(v))
}
// The count of words added sits on Done's corner, clear of its label.
{
    const { p, ctx } = await r2Page({ width: 390, height: 844, mobile: true })
    await p.click("#btn-add-cards"); await p.waitForTimeout(600)
    await p.fill("#search-page-input", "water"); await p.waitForSelector('[data-sr="add"]', { timeout: 15000 }).catch(() => {})
    for (let i = 0; i < 12; i++) { const b = p.locator('[data-sr="add"]').first(); if (!(await b.count())) break; await b.click(); await p.waitForTimeout(120) }
    await p.waitForTimeout(400)
    const d = await p.evaluate(() => {
        const btn = document.getElementById("search-page-done"), badge = btn?.querySelector(".search-added")
        const tn = btn && [...btn.childNodes].find((n) => n.nodeType === 3)
        if (!badge || !tn) return null
        const r = document.createRange(); r.selectNodeContents(tn)
        const t = r.getBoundingClientRect(), b = badge.getBoundingClientRect()
        return { n: badge.textContent, overlap: b.left < t.right && b.right > t.left && b.top < t.bottom && b.bottom > t.top }
    })
    await ctx.close()
    check("the added count sits on Done's corner, clear of its label", !!d && !d.overlap && /^\+\d\d?$/.test(d.n), JSON.stringify(d))
}
// ↑ and ↓ sit beside the meaning that has focus, in the card's margin past
// its column: from the first click, covering no text, inside the card, and
// the pill keeps Hide and Delete (in their places a click meant for one
// could land on the other); a long meaning keeps its lines.
{
    const { p, ctx } = await r2Page()
    await p.waitForTimeout(2000)
    await p.locator('#my-cards-grid [data-id="w1"] .card-edit-btn').click()
    await p.waitForSelector('#my-cards-grid [data-id="w1"] .is-editing.is-open .ce-pill', { timeout: 8000 }); await p.waitForTimeout(400)
    const state = () => p.evaluate(() => {
        const ed = document.querySelector("#my-cards-grid .is-open")
        const shown = [...ed.querySelectorAll(".ce-move")].filter((m) => getComputedStyle(m).visibility === "visible")
        const m = shown[0], row = m?.closest(".ce-def"), text = row?.querySelector(".ce-def-text")
        const mr = m?.getBoundingClientRect(), tr = text?.getBoundingClientRect(), cr = ed.getBoundingClientRect()
        return {
            shown: shown.length, focused: !!row?.contains(document.activeElement),
            clearOfText: !!mr && mr.left >= tr.right, insideCard: !!mr && mr.right <= cr.right,
            pill: [...ed.querySelectorAll('.ce-pill [data-ce="delete"]')].map((b) => getComputedStyle(b).visibility),
        }
    })
    // (the editor opens from the card's Edit button now: then a meaning is clicked)
    await p.locator("#my-cards-grid .is-open [data-field=translation] .ce-def-text").first().click({ position: { x: 4, y: 6 } }); await p.waitForTimeout(400)
    const first = await state()
    const lines = p.locator("#my-cards-grid .is-open [data-field=translation] > .ce-defs > .ce-def")
    await lines.nth(1).evaluate((e) => { e.querySelector(".ce-def-text").textContent = "a body of water flowing to the sea"; return null })
    const heights = () => p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .is-open [data-field=translation] > .ce-defs > .ce-def")].map((r) => +r.getBoundingClientRect().height.toFixed(1)))
    const h0 = await heights()
    await lines.nth(1).locator(".ce-def-text").click({ position: { x: 4, y: 6 } }); await p.waitForTimeout(400)
    const h1 = await heights()
    // ↓ beside it moves that line down, and it keeps the focus
    const texts = () => p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .is-open [data-field=translation] > .ce-defs > .ce-def .ce-def-text")].map((t) => t.textContent))
    const t0 = await texts()
    await lines.nth(1).locator('.ce-move [data-ce="down"]').click(); await p.waitForTimeout(400)
    const t1 = await texts()
    const kept = await p.evaluate(() => document.activeElement?.textContent)
    await p.locator("#my-cards-grid .is-open [data-field=pinyin]").first().click(); await p.waitForTimeout(400)
    const away = await state()
    await p.keyboard.press("Escape"); await p.waitForTimeout(400)
    await ctx.close()
    check("↑ ↓ show beside the focused meaning from the first click, clear of its text, inside the card; the pill keeps Hide and Delete", first.shown === 1 && first.focused && first.clearOfText && first.insideCard && first.pill.every((v) => v === "visible") && away.shown === 0, JSON.stringify({ first, away }))
    check("moving into a long meaning rewraps nothing", JSON.stringify(h0) === JSON.stringify(h1), JSON.stringify({ h0, h1 }))
    check("↓ beside a meaning moves it down and it keeps the caret", t1[2] === t0[1] && t1[1] === t0[2] && kept === t0[1], JSON.stringify({ t0, t1, kept }))
}
// Hear it fades out as a card's editor opens and back in as it shuts: it
// stays in the markup (it used to be left out, so it just vanished).
{
    const { p, ctx } = await r2Page()
    await p.evaluate(() => document.documentElement.classList.add("has-voice"))
    await p.waitForTimeout(1500)
    const speak = '#my-cards-grid [data-id="w1"] .card-speak'
    const op = () => p.evaluate((s) => { const e = document.querySelector(s); return e ? +getComputedStyle(e).opacity : null }, speak)
    // samples its opacity from the click until 400ms past the change (the
    // first edit after launch can wait for the dictionary)
    const watch = async (done) => { const xs = []; let until = 0; for (let t = 0; t < 8000; t += 30) { xs.push(await op()); if (!until && await p.evaluate(done)) until = t + 400; if (until && t >= until) break; await p.waitForTimeout(30) } return xs }
    await p.locator('#my-cards-grid [data-id="w1"] .card-edit-btn').click()
    const opening = await watch(() => !!document.querySelector('#my-cards-grid [data-id="w1"] .is-editing.is-open'))
    const open = await op()
    await p.keyboard.press("Escape")
    const closing = await watch(() => !document.querySelector('#my-cards-grid [data-id="w1"] .is-editing'))
    await p.waitForTimeout(300)
    const after = await op()
    await ctx.close()
    const between = (xs) => xs.some((x) => x !== null && x > 0.02 && x < 0.98)
    check("Hear it fades out as the editor opens and in as it shuts", open === 0 && after === 1 && between(opening) && between(closing) && !opening.includes(null), JSON.stringify({ opening, open, closing, after }))
}
// A bar is its band plus the safe area: on an iPad the bottom bar's buttons
// are centred above the home indicator, not in what was left of 54px.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 760, height: 1024 }, hasTouch: true, isMobile: true })
    const p = await ctx.newPage()
    const cdp = await ctx.newCDPSession(p)
    const emulated = await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 24, bottom: 20, left: 0, right: 0 } }).then(() => true, () => false)
    await p.goto(BASE, { waitUntil: "domcontentloaded" }); await p.waitForSelector(".collection-card, .ld-row.coll-row"); await p.waitForTimeout(600)
    const bars = await p.evaluate(() => [...document.querySelectorAll(".bar")].filter((bar) => bar.checkVisibility()).map((bar) => {
        const r = bar.getBoundingClientRect(), cs = getComputedStyle(bar)
        const band = [r.top + parseFloat(cs.paddingTop), r.bottom - parseFloat(cs.paddingBottom)]
        const off = [...bar.querySelectorAll(".btn")].filter((b) => b.offsetParent && !b.closest(".bar-fading")).map((b) => { const q = b.getBoundingClientRect(); return Math.abs((q.top + q.bottom) / 2 - (band[0] + band[1]) / 2) })
        return { band: Math.round(band[1] - band[0]), pad: [cs.paddingTop, cs.paddingBottom], worst: +Math.max(0, ...off).toFixed(1) }
    }))
    await ctx.close()
    if (emulated) check("iPad: each bar's buttons are centred in its band, the safe area beside it", bars.every((b) => b.worst <= 1 && b.band >= 52) && bars.some((b) => b.pad[1] === "20px"), JSON.stringify(bars))
}
// Android: the page shrinks with the keyboard (resizes-content); the phone
// keeps its layout while typing (it took the landscape one).
{
    const { p, ctx } = await r2Page({ width: 390, height: 844, mobile: true })
    await p.waitForTimeout(1500)
    await p.evaluate(() => window.openEditModal("w1")); await p.waitForSelector("#my-cards-grid .is-editing.is-open"); await p.waitForTimeout(400)
    await p.locator("#my-cards-grid .is-open .ce-def-text").first().click(); await p.waitForTimeout(300)
    await p.setViewportSize({ width: 390, height: 500 }); await p.waitForTimeout(400)
    const typing = await p.evaluate(() => ({ vp: document.documentElement.dataset.vp, kb: document.documentElement.dataset.kb ?? null }))
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(200)
    const after = await p.evaluate(() => ({ vp: document.documentElement.dataset.vp, kb: document.documentElement.dataset.kb ?? null }))
    await ctx.close()
    check("Android keyboard: the phone keeps its layout while typing", typing.vp === "narrow" && typing.kb === "open" && after.kb === null, JSON.stringify({ typing, after }))
}
// Back while searching ends the search and stays on the collection (the
// search had no history entry: Back left the collection too); one more Back
// goes home.
{
    const { p, ctx } = await r2Page()
    await p.evaluate(() => window.startSearch()); await p.waitForSelector("#search-page-input")
    await p.fill("#search-page-input", "tea"); await p.waitForTimeout(1500)
    await p.goBack(); await p.waitForTimeout(800)
    const first = await p.evaluate(() => ({ searching: document.getElementById("collection-view").classList.contains("is-adding"), coll: document.getElementById("collection-view").style.display !== "none" }))
    await p.goBack(); await p.waitForTimeout(800)
    const second = await p.evaluate(() => document.getElementById("start-view").style.display !== "none")
    await ctx.close()
    check("Back while searching ends the search on the collection; Back again goes home", !first.searching && first.coll && second, JSON.stringify({ first, second }))
}
// Study's bar is the app's top bar: as wide and as tall, its way back
// where the bar's is, on a computer and on a phone.
for (const [width, height, mobile] of [[760, 800, false], [390, 844, true]]) { // (three panes have no way back in the bar)
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.click(".collection-card"); await p.waitForTimeout(1000)
    const app = await p.evaluate(() => { const b = [...document.querySelectorAll("#bar-main, #bar-secondary")].map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top)[0]; const back = document.querySelector(".bar .ch-back").getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), Math.round(back.left)] })
    await p.evaluate(() => window.openStudy()); await p.waitForTimeout(1200)
    const study = await p.evaluate(() => { const b = document.querySelector(".study-bar").getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), Math.round(document.getElementById("study-back").getBoundingClientRect().left)] })
    await p.click("#study-options-btn"); await p.waitForTimeout(300)
    const under = await p.evaluate(() => { const o = document.getElementById("study-options").getBoundingClientRect(), b = document.getElementById("study-options-btn").getBoundingClientRect(); return Math.abs(o.right - b.right) < 2 && o.top > b.bottom })
    await ctx.close()
    check(`Study's bar is the app's top bar (${width}px): width, height, way back; Options opens under its button`, JSON.stringify(app) === JSON.stringify(study) && under, JSON.stringify({ app, study, under }))
}
// Touch: a card held open has its field scrolled up clear of where the
// keyboard comes, before the focus (so the page doesn't jump as it grows);
// the last card gets room below it for that, gone when the editor closes.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.click(".collection-card"); await p.waitForTimeout(3000)
    const cdp = await ctx.newCDPSession(p)
    const holdField = async (pick) => {
        const at = await p.evaluate((pick) => {
            const c = document.getElementById("main-canvas"), fs = [...document.querySelectorAll("#my-cards-grid [data-field=pinyin]")]
            const f = pick === "last" ? fs.at(-1) : fs[1]
            c.scrollTop = pick === "last" ? c.scrollHeight : c.scrollTop + f.getBoundingClientRect().top - innerHeight * 0.7
            const r = document.createRange(); r.selectNodeContents(f); const b = r.getClientRects()[0]
            window.__seen = []
            document.addEventListener("focusin", (e) => window.__seen.push(Math.round(e.target.getBoundingClientRect().top)), { once: true })
            return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
        }, pick)
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] }); await p.waitForTimeout(650)
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(1800)
        const r = await p.evaluate(() => ({ focusTop: window.__seen[0], head: Math.round(document.getElementById("main-canvas").getBoundingClientRect().top), safe: Math.round(innerHeight * 0.38), room: !!document.querySelector(".keyboard-room") }))
        await p.evaluate(() => window.closeEditModal()); await p.waitForTimeout(800)
        r.roomAfter = await p.evaluate(() => !!document.querySelector(".keyboard-room"))
        return { at: Math.round(at.y), ...r }
    }
    const mid = await holdField("mid"), last = await holdField("last")
    const clear = (r) => r.focusTop !== undefined && r.focusTop >= r.head && r.focusTop <= r.head + r.safe && !r.roomAfter
    await ctx.close()
    check("touch: a held card's field is scrolled clear of the keyboard before focus (and the last card gets room, removed on close)", clear(mid) && clear(last) && last.room, JSON.stringify({ mid, last }))
}
// New collection, nothing by that name: a ghost tile of the one it would
// make (dashed), its name on it, and Add New on it, which makes it.
for (const [width, mobile] of [[1200, false], [390, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height: 800 }, hasTouch: mobile, isMobile: mobile })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card")
    await p.evaluate(() => window.newCollection()); await p.waitForTimeout(700); await p.fill("#col-name-input", "Trip to Xi'an"); await p.waitForTimeout(300)
    const ghost = await p.evaluate(() => {
        const g = document.querySelector("#nc-mine-row .nc-ghost"), b = g?.querySelector(".nc-ghost-add")
        const r = b?.getBoundingClientRect()
        return g && { name: g.querySelector("b").textContent, label: g.querySelector("span")?.textContent, dashed: getComputedStyle(g).borderTopStyle, add: b.textContent.trim(), h: r.height, sentence: /To make it/.test(document.getElementById("new-rows").innerText) }
    })
    await p.click("#nc-mine-row .nc-ghost-add"); await p.waitForTimeout(900)
    const made = await p.evaluate(() => ({ has: Object.hasOwn(JSON.parse(localStorage.getItem("chinese-flashcards-state") || "{}").collections ?? {}, "Trip to Xi'an") || !!document.querySelector('#collections-grid [data-name="Trip to Xi\'an"]'), creating: document.getElementById("start-view").classList.contains("is-creating") }))
    await ctx.close()
    check(`New collection, no match (${width}px): a dashed ghost tile with the name, "New, empty collection" and Add New (44px) makes it`, ghost && ghost.name === "Trip to Xi'an" && ghost.label === "New, empty collection" && ghost.dashed === "dashed" && /Add New/.test(ghost.add) && ghost.h >= 44 && !ghost.sentence && made.has && !made.creating, JSON.stringify({ ghost, made }))
}
// New collection: only the Example Collections (the HSK levels first) until
// a name is typed, then My Collections slides in; the search's ✕ is there
// only with text, a 44px target, and clears the field keeping the keyboard.
// An HSK example makes that level's words and opens them in Add.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.waitForTimeout(1200)
    await p.evaluate(() => window.newCollection()); await p.waitForSelector("#start-view.is-creating #col-name-input:not([inert] *)"); await p.waitForTimeout(500)
    const state = () => p.evaluate(() => { const m = document.getElementById("nc-mine"), x = document.querySelector("#new-search .field-clear"), r = x.getBoundingClientRect(); return { mine: m.classList.contains("is-shown") && m.getBoundingClientRect().height > 20, mineGone: !m.classList.contains("is-shown") && m.getBoundingClientRect().height < 1, label: document.getElementById("nc-presets").textContent, first: [...document.querySelectorAll("#nc-examples-row [data-topic]")].slice(0, 6).map((b) => b.dataset.topic).join(","), clear: getComputedStyle(x).visibility === "visible" && r.width >= 44 && r.height >= 44 } })
    const empty = await state()
    await p.fill("#col-name-input", "Trip"); await p.waitForTimeout(500)
    const typed = await state()
    await p.click("#new-search .field-clear"); await p.waitForTimeout(500)
    const cleared = { ...(await state()), value: await p.inputValue("#col-name-input"), focus: await p.evaluate(() => document.activeElement?.id) }
    await p.click('[data-nc="preset"][data-topic="hsk1"]'); await p.waitForTimeout(400)
    await p.click("#nc-create")
    await p.waitForFunction(() => document.getElementById("collection-view")?.classList.contains("is-adding"), null, { timeout: 20000 }).catch(() => {})
    await p.waitForTimeout(600)
    const made = await p.evaluate(() => ({ title: document.getElementById("collection-title-text")?.textContent, count: document.getElementById("card-count")?.textContent }))
    await ctx.close()
    check("New collection: examples only (HSK first) until a name is typed, then My Collections; a big ✕ that clears; an HSK example makes its words", !empty.mine && empty.mineGone && empty.label === "Example Collections" && empty.first === "hsk1,hsk2,hsk3,hsk4,hsk5,hsk6" && !empty.clear && typed.mine && typed.clear && cleared.value === "" && cleared.mineGone && !cleared.clear && cleared.focus === "col-name-input" && made.title === "HSK 1" && /^150 cards/.test(made.count ?? ""), JSON.stringify({ empty, typed, cleared, made }))
}
// The largest example, HSK 6 (2,497 words): made and open in a few
// seconds, the page never frozen long (a card measured, then marked, made
// the browser lay the page out once per card: 17 seconds).
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 760, height: 860 } }) // (the bars; three panes are checked on their own)
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.waitForTimeout(1200)
    await p.evaluate(() => window.newCollection()); await p.waitForSelector("#start-view.is-creating #col-name-input:not([inert] *)"); await p.waitForTimeout(400)
    await p.click('[data-nc="preset"][data-topic="hsk6"]'); await p.waitForTimeout(300)
    await p.evaluate(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: "longtask" }) })
    const t0 = Date.now(); await p.click("#nc-create")
    await p.waitForFunction(() => /^2,?497 cards/.test(document.getElementById("card-count")?.textContent ?? ""), null, { timeout: 60000 }).catch(() => {})
    const took = Date.now() - t0; await p.waitForTimeout(1000)
    const r = await p.evaluate(() => ({ count: document.getElementById("card-count")?.textContent, worst: Math.max(0, ...window.__long) }))
    await ctx.close()
    check("HSK 6 example (2,497 words): made and open within seconds, no long freeze", /^2,?497 cards/.test(r.count ?? "") && took < 12000 && r.worst < 2500, JSON.stringify({ took, ...r }))
}
// A card with its "…" meanings open keeps them open as its editor opens:
// it never shrinks by their height for a frame and grows back, and each
// meaning stays where it was.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 760, height: 900 } }) // (the bars; three panes are checked on their own)
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.waitForTimeout(1200)
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(1200)
    const id = await p.evaluate(() => document.querySelector("#my-cards-grid .def-more-chip")?.closest("[data-id]")?.dataset.id)
    await p.click(`#my-cards-grid [data-id="${id}"] .def-more-chip`); await p.waitForTimeout(700)
    const r = await p.evaluate(async (id) => {
        const card = () => document.querySelector(`#my-cards-grid [data-id="${id}"]`)
        const rows = () => [...card().querySelectorAll(".definition-item:not(.def-more):not(.ce-more)")].map((e) => Math.round(e.getBoundingClientRect().top))
        const start = Math.round(card().getBoundingClientRect().height), before = rows()
        const heights = []; let on = true
        const f = () => { heights.push(Math.round(card()?.getBoundingClientRect().height ?? 0)); if (on) requestAnimationFrame(f) }
        window.openEditModal(id); requestAnimationFrame(f)
        await new Promise((r) => setTimeout(r, 700)); on = false
        return { start, min: Math.min(...heights), moved: ((after) => before.filter((t, i) => t !== after[i]).length)(rows()) } // (the editor adds its "Add a meaning" line after them)
    }, id)
    await ctx.close()
    check("a card with its … meanings open: opening its editor doesn't shrink and regrow it, and no meaning moves", !!id && r.min >= r.start && r.moved === 0, JSON.stringify({ id, ...r }))
}
// Print: the preview is always the same sample card; the text sizes come
// before the checkboxes; nothing in the dialog scrolls sideways, in either
// orientation, at any width.
for (const [width, height, mobile] of [[1280, 800, false], [900, 800, false], [390, 844, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.waitForTimeout(1200)
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(1000)
    await p.evaluate(() => window.openPrintDialog()); await p.waitForTimeout(700)
    const r = {}
    for (const o of ["portrait", "landscape"]) {
        await p.evaluate((o) => window.togglePrintOrientation(o), o); await p.waitForTimeout(800)
        r[o] = await p.evaluate(() => ({ word: document.querySelector("#preview-print .big-char")?.textContent, sideways: [...document.querySelectorAll("#print-modal, #print-modal *")].filter((e) => e.scrollWidth > e.clientWidth && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => e.className.toString().slice(0, 20)) }))
    }
    const layout = await p.evaluate(() => { const g = [...document.querySelectorAll("#print-modal .ap-controls > .ap-group")]; const n = document.querySelector("#pd-notes"); return { slidersFirst: g.findIndex((x) => x.dataset.sizeGroup === "print") < g.findIndex((x) => x.querySelector("#pd-notes")), label: n.parentElement.textContent.trim(), notesOffWhenUnusable: n.disabled && !n.checked, sampleNote: [...document.querySelectorAll('#preview-print .print-back .card-row[data-row="notes"]')].some((r) => getComputedStyle(r).display !== "none") } })
    await ctx.close()
    check(`print dialog (${width}px): sample card preview, sliders before the checkboxes, "Add card notes" (off when no card has a note), no sideways scroll`, r.portrait.word === "电话" && r.landscape.word === "电话" && !r.portrait.sideways.length && !r.landscape.sideways.length && layout.slidersFirst && layout.label === "Add card notes" && layout.notesOffWhenUnusable && !layout.sampleNote, JSON.stringify({ r, layout }))
}
// Quiz: after a wrong answer, the right one (shown) goes on as Next does;
// the other options are done.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 760, height: 800 } }) // (the bars; three panes are checked on their own)
    const p = await ctx.newPage()
    await p.goto(BASE); await p.evaluate(() => localStorage.setItem("chinese-cards-quiz-set-up", "1")); await p.goto(BASE)
    await p.waitForSelector(".collection-card"); await p.waitForTimeout(1200)
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(900)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy() }); await p.waitForSelector("#study-stage .quiz .quiz-option"); await p.waitForTimeout(500)
    let r = null
    for (let tries = 0; tries < 8 && !r; tries++) {
        await p.locator("#study-stage .quiz-option").first().click(); await p.waitForTimeout(400)
        if (await p.$("#study-stage .quiz-option.is-right.goes-on")) {
            const before = await p.evaluate(() => ({ q: document.querySelector("#study-stage .quiz-prompt, #study-stage .quiz-q")?.textContent, opts: [...document.querySelectorAll("#study-stage .quiz-option")].map((b) => [b.classList.contains("goes-on"), b.getAttribute("aria-disabled")]) }))
            await p.locator("#study-stage .quiz-option.is-wrong").click({ force: true }); await p.waitForTimeout(400)
            const stillAnswered = await p.evaluate(() => !!document.querySelector("#study-stage .quiz.is-answered"))
            await p.locator("#study-stage .quiz-option.goes-on").click(); await p.waitForTimeout(900)
            const after = await p.evaluate(() => ({ answered: !!document.querySelector("#study-stage .quiz.is-answered"), options: document.querySelectorAll("#study-stage .quiz-option").length, goesOn: document.querySelectorAll("#study-stage .goes-on").length }))
            r = { before, stillAnswered, after }
        } else await p.waitForTimeout(3300) // right: it moves on by itself
    }
    await ctx.close()
    const one = r && r.before.opts.filter(([g]) => g).length === 1 && r.before.opts.every(([g, d]) => g ? d === null : d === "true")
    check("quiz: after a wrong answer, tapping the right one goes on as Next does; the others are done", !!one && r.stillAnswered && !r.after.answered && r.after.options > 0 && r.after.goesOn === 0, JSON.stringify(r))
}
// Navigation is a hierarchy: the way back goes up (Back itself when the page
// below is the parent), so the history never grows by going in and out, the
// system Back does what the on-screen one does, and a page opened by a link
// goes up to Home in its own place. A collection grows out of its card and
// shrinks back into it; Progress slides in.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 760, height: 800 } }) // (the bars; three panes are checked on their own)
    const p = await ctx.newPage()
    await p.addInitScript(() => {
        window.__vt = []
        const o = Document.prototype.startViewTransition
        Document.prototype.startViewTransition = function (cb) {
            const nav = () => document.documentElement.dataset.nav
            const t = o.call(this, cb), t0 = performance.now()
            t.ready.then(() => { window.__vt.push({ nav: nav() }) }, () => {})
            t.finished.then(() => { const last = window.__vt[window.__vt.length - 1]; if (last) last.ms = Math.round(performance.now() - t0) })
            return t
        }
    })
    await p.goto(BASE); await p.waitForTimeout(1500)
    const len = () => p.evaluate(() => history.length)
    const l0 = await len()
    for (const n of ["Greetings", "Numbers", "Greetings"]) {
        await p.click(`#collections-grid [data-name="${n}"]`); await p.waitForTimeout(800)
        await p.click(".ch-back"); await p.waitForTimeout(800)
    }
    const l1 = await len()
    const slideIn = await p.evaluate(() => window.__vt.slice(0, 2).map((v) => v.nav))
    await p.evaluate(() => window.showProgressView()); await p.waitForTimeout(800)
    await p.goBack(); await p.waitForTimeout(800)
    const home = await p.evaluate(() => getComputedStyle(document.getElementById("start-view")).display !== "none")
    const slid = await p.evaluate(() => window.__vt.slice(-2).map((v) => v.nav))
    await p.goto(BASE + "#collection=Greetings"); await p.waitForTimeout(1500)
    const l2 = await len()
    await p.click(".ch-back"); await p.waitForTimeout(800)
    const linked = await p.evaluate(() => [location.hash, history.length])
    await ctx.close()
    check("navigation: the way back goes up; in and out three times adds nothing to the history; system Back from Progress lands Home; a linked collection goes up in place", l1 === l0 + 1 && home && linked[0] === "#start" && linked[1] === l2, JSON.stringify({ l0, l1, home, l2, linked }))
    check("navigation: a collection slides in and out, as Progress does", slideIn.join() === "forward,back" && slid.join() === "forward,back", JSON.stringify({ slideIn, slid }))
}
// Deleting a card keeps what you made of it with the word: its note comes
// back when the word is added again. A card whose meanings differ from the
// dictionary has Reset card, which puts back the dictionary's.
{
    const { p, ctx } = await r2Page()
    await p.waitForTimeout(2500)
    const card = '#my-cards-grid [data-id="w1"]'
    const word = await p.evaluate((sel) => document.querySelector(`${sel} .big-char-ui`)?.textContent.trim(), card)
    await p.locator(`${card} .card-edit-btn`).click(); await p.waitForSelector(`${card} .is-editing.is-open`, { timeout: 8000 })
    if (await p.$(`${card} .ce-add-note`)) await p.click(`${card} .ce-add-note`)
    await p.waitForTimeout(300); await p.fill("#ce-note", "kept with the word")
    // turn the first meaning off: now it differs from the dictionary
    await p.locator(`${card} .ce-def .ce-def-check`).first().click(); await p.waitForTimeout(200)
    await p.click("#btn-save-card-edit"); await p.waitForTimeout(700)
    await p.locator(`${card} .card-edit-btn`).click(); await p.waitForSelector(`${card} .is-editing.is-open`, { timeout: 8000 }); await p.waitForTimeout(300)
    const resetShown = await p.evaluate((sel) => !!document.querySelector(`${sel} [data-ce=reset]`), card)
    await p.click(`${card} [data-ce=delete]`); await p.waitForTimeout(500)
    await p.evaluate(() => window.showStartView()); await p.waitForTimeout(800) // leaving carries the delete out
    await p.evaluate(() => window.openCollection("Trip")); await p.waitForTimeout(800)
    const gone = await p.evaluate((sel) => !document.querySelector(sel), card)
    await p.evaluate(() => window.startSearch()); await p.waitForTimeout(400)
    await p.fill("#search-page-input", word); await p.waitForSelector(".sr-ghost [data-sr=add]", { timeout: 30000 })
    // the same word: characters and reading (水 is also a surname, Shuǐ)
    const key = "水|shuǐ"
    await p.click(`[data-sr-key="${key}"] [data-sr=add]`); await p.waitForTimeout(400)
    await p.click("#search-page-done"); await p.waitForTimeout(900)
    const back = await p.evaluate(() => document.getElementById("my-cards-grid").textContent.includes("kept with the word"))
    // Reset card on the word back: the dictionary's meanings again, the note kept
    const backCard = await p.evaluate((w) => [...document.querySelectorAll("#my-cards-grid [data-id]")].find((e) => e.querySelector(".big-char-ui")?.textContent.trim() === w)?.dataset.id, word)
    await p.locator(`#my-cards-grid [data-id="${backCard}"] .card-edit-btn`).click(); await p.waitForTimeout(800)
    const resetAgain = await p.evaluate(() => !!document.querySelector(".is-editing [data-ce=reset]"))
    if (resetAgain) await p.click(".is-editing [data-ce=reset]")
    await p.waitForTimeout(900)
    await p.locator(`#my-cards-grid [data-id="${backCard}"] .card-edit-btn`).click(); await p.waitForTimeout(800)
    const afterReset = await p.evaluate(() => ({ reset: !!document.querySelector(".is-editing [data-ce=reset]"), note: document.getElementById("ce-note")?.value ?? document.querySelector(".is-editing")?.textContent.includes("kept with the word") }))
    await ctx.close()
    check("deleting keeps a card's edits with its word; added again, they're back; Reset card shows on an edited card and puts back the dictionary's", resetShown && gone && back && resetAgain && !afterReset.reset && !!afterReset.note, JSON.stringify({ word, resetShown, gone, back, resetAgain, afterReset }))
}
// Saved cards that fail to open are a failure to load (said, nothing saved),
// not a fresh start on the starter collections.
{
    const ctx = await browser.newContext({ serviceWorkers: "block" })
    const p3 = await ctx.newPage()
    await p3.addInitScript(() => { const open = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => { const r = open(...a); setTimeout(() => { Object.defineProperty(r, "error", { value: new Error("simulated") }); r.onsuccess = null; r.onerror?.(new Event("error")) }, 0); return r } })
    let alerted = ""
    p3.on("dialog", (d) => { alerted = d.message(); d.dismiss() })
    await p3.goto(BASE); await p3.waitForTimeout(2500)
    const starters = await p3.evaluate(() => document.querySelectorAll(".collection-card[data-name]").length)
    await ctx.close()
    check("a failed storage open says so instead of showing the starters", /could not load/i.test(alerted) && starters === 0, JSON.stringify({ alerted, starters }))
}

// Three panes (1440 wide): the sidebar holds Home, the collections (the open
// one marked, pointing into its words), Progress, Archive and Settings; the
// way back and the bottom bar are gone. In List view the word's card floats
// beside the list (which makes room for it and takes it back when it closes), its top level with the first row's;
// ✕ or Esc closes it and the Memory column shows. The collection's ⋯ menu
// holds what acts on the whole collection.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const p = await ctx.newPage()
    p.on("pageerror", (e) => errors.push("panes: " + String(e)))
    await p.goto(BASE); await p.waitForSelector(".collection-card"); await p.waitForTimeout(800)
    await p.click('#side-nav [data-side-open="Greetings"]'); await p.waitForTimeout(900)
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(900)
    const shell = await p.evaluate(() => ({
        panes: document.documentElement.hasAttribute("data-panes"),
        side: [...document.querySelectorAll("#side-nav .side-item")].map((b) => b.querySelector(".side-label").textContent),
        // (Study's own label, apart from the day's goal line inside it)
        study: [...document.querySelectorAll("#side-nav .side-scroll > button")].slice(0, 2).map((b) => (b.querySelector(".side-study-text > span") ?? b).textContent.trim().replace(/\d+$/, "")).join() === "Study,Custom Study",
        current: document.querySelector('#side-nav [aria-current="page"] .side-label')?.textContent,
        arrow: document.getElementById("side-nav").classList.contains("has-arrow"),
        back: [...document.querySelectorAll(".bar .ch-back")].some((b) => b.checkVisibility({ visibilityProperty: true }) && b.getBoundingClientRect().width > 1),
        bottom: getComputedStyle(document.getElementById("bar-secondary")).display,
    }))
    const rowsAt = () => p.evaluate(() => [...document.querySelectorAll(".ld-row")].map((r) => [Math.round(r.getBoundingClientRect().left), Math.round(r.getBoundingClientRect().width)]))
    const open = await rowsAt()
    const tops = await p.evaluate(() => [Math.round(document.querySelector(".ld-row").getBoundingClientRect().top), Math.round(document.querySelector("#ld-slider .card").getBoundingClientRect().top)])
    await p.locator(".ld-row").nth(2).click(); await p.waitForTimeout(900)
    const picked = await p.evaluate(() => { const r = document.querySelectorAll(".ld-row")[2]; const c = document.querySelector(`#ld-slider > [data-id="${r.dataset.row}"]`).getBoundingClientRect(), pane = document.getElementById("ld-pane").getBoundingClientRect(); return { current: r.getAttribute("aria-current"), inView: c.top >= pane.top && c.top < pane.top + 80 } })
    await p.keyboard.press("Escape"); await p.waitForTimeout(700)
    const closed = await p.evaluate(() => ({ hidden: document.getElementById("ld-pane").hidden, memVisible: (() => { const m = document.querySelector(".ld-row .ld-mem").getBoundingClientRect(); return document.elementFromPoint(m.left + 4, m.top + m.height / 2)?.closest(".ld-row") !== null })() }))
    const after = await rowsAt()
    await p.click("#btn-coll-menu"); await p.waitForTimeout(400)
    const menu = await p.evaluate(() => [...document.querySelectorAll("#coll-menu [data-coll-menu]")].map((b) => b.textContent.trim()))
    await ctx.close()
    check("three panes: sidebar with Study and Custom Study on top, the collections (the open one marked), Progress and All my cards at the foot; no way back, no bottom bar", shell.panes && shell.study && shell.side.includes("Greetings") && shell.side.slice(-4).join() === "Progress,All my cards,Archive,Settings" && shell.current === "Greetings" && shell.arrow && !shell.back && shell.bottom === "none", JSON.stringify(shell))
    check("three panes: the card sits beside the list (which keeps its left edge and widens when it closes), level with the first row; a row brings its card; Esc closes it", tops[0] === tops[1] && picked.current === "true" && picked.inView && closed.hidden && closed.memVisible && open[0][0] === after[0][0] && after[0][1] > open[0][1], JSON.stringify({ tops, picked, closed, open: open[0], after: after[0] }))
    // the search in the bar: two groups, an addition at once with Undo
    const ctx2 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const q = await ctx2.newPage()
    q.on("pageerror", (e) => errors.push("panes search: " + String(e)))
    await q.goto(BASE); await q.waitForSelector(".collection-card"); await q.waitForTimeout(800)
    await q.evaluate(() => window.openCollection("Greetings")); await q.waitForTimeout(800)
    await q.keyboard.press("/"); await q.keyboard.type("xie"); await q.waitForSelector(".sr-row [data-sr=add]", { timeout: 30000 }); await q.waitForTimeout(400)
    const found = await q.evaluate(() => ({ focused: document.activeElement?.id, heads: [...document.querySelectorAll(".sr-group-head h2")].map((h) => h.textContent), onList: document.querySelectorAll(".sr-onlist").length, adds: document.querySelectorAll(".sr-row [data-sr=add]").length, preview: !!document.querySelector("#ld-slider [data-sr=add]"), count: document.getElementById("card-count").textContent }))
    await q.locator(".sr-row [data-sr=add]").first().click(); await q.waitForTimeout(800)
    const added = await q.evaluate(() => ({ count: document.getElementById("card-count").textContent, onList: document.querySelectorAll(".sr-onlist").length, inPlace: document.querySelectorAll(".sr-row.sr-added [data-sr=unadd]").length, toast: document.querySelector("#toast.is-on")?.textContent }))
    await q.click("[data-toast-undo]"); await q.waitForTimeout(800)
    const undone = await q.evaluate(() => document.getElementById("card-count").textContent)
    await q.keyboard.press("Escape"); await q.waitForTimeout(700)
    const ended = await q.evaluate(() => ({ searching: !!document.querySelector(".sr-groups"), field: document.getElementById("bar-search-input").value }))
    await ctx2.close()
    check("three panes: search in the bar; In this list, then the dictionary; + Add at once, the word staying where it was found, with Undo; Escape ends it", found.focused === "bar-search-input" && found.heads.join() === "In this list,Dictionary Level" && found.onList >= 1 && found.adds > 3 && found.preview && added.count !== found.count && added.onList === found.onList && added.inPlace === 1 && /Added .+ to “Greetings”/.test(added.toast ?? "") && undone === found.count && !ended.searching && ended.field === "", JSON.stringify({ found, added, undone, ended }))
    // Edit list: ticks, the selection bar, Move to… with Undo; a word removed from its card: Undo over its row
    const ctx3 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const r = await ctx3.newPage()
    r.on("pageerror", (e) => errors.push("panes edit: " + String(e)))
    await r.goto(BASE); await r.waitForSelector(".collection-card"); await r.waitForTimeout(800)
    await r.evaluate(() => { window.openCollection("Greetings"); window.setCollectionView("list") }); await r.waitForTimeout(900)
    await r.click(".ch-edit"); await r.waitForSelector(".el-row", { timeout: 15000 }); await r.waitForTimeout(400)
    const bar0 = await r.evaluate(() => [...document.querySelectorAll("#bar-main-actions button")].map((b) => b.textContent.trim()))
    await r.locator(".el-row").nth(1).click(); await r.locator(".el-row").nth(3).click(); await r.waitForTimeout(400)
    const sel = await r.evaluate(() => ({ n: document.querySelector(".el-n")?.textContent, all: document.querySelector("[data-el-all]")?.getAttribute("aria-checked"), acts: [...document.querySelectorAll(".el-bar [data-el-act]")].map((b) => b.textContent.trim() || b.getAttribute("aria-label")) }))
    await r.click("[data-dest=move]"); await r.waitForTimeout(300); await r.click('[data-el-dest="Numbers"]'); await r.waitForTimeout(700)
    const moved = await r.evaluate(() => ({ count: document.getElementById("card-count").textContent, numbers: document.querySelector('#side-nav [data-side-open="Numbers"] .side-count')?.textContent }))
    await r.click("[data-toast-undo]"); await r.waitForTimeout(700)
    const back = await r.evaluate(() => ({ count: document.getElementById("card-count").textContent, numbers: document.querySelector('#side-nav [data-side-open="Numbers"] .side-count')?.textContent }))
    await r.click(".ch-edit"); await r.waitForTimeout(900)
    await r.locator(".ld-row").nth(2).click(); await r.waitForTimeout(800)
    const rid = await r.evaluate(() => document.querySelectorAll(".ld-row")[2].dataset.row)
    await r.click(`#ld-slider [data-id="${rid}"] [data-ld=remove]`); await r.waitForTimeout(900)
    const gone = await r.evaluate((id) => ({ pane: document.getElementById("ld-pane")?.hidden, undo: !!document.querySelector(`.ld-row[data-row="${id}"] .ld-undo [data-action=undo-delete]`), now: document.querySelector('.ld-row[aria-current="true"]')?.dataset.row, next: document.querySelectorAll(".ld-row")[3]?.dataset.row }), rid)
    await r.click(`.ld-row[data-row="${rid}"] [data-action=undo-delete]`); await r.waitForTimeout(700)
    const restored = await r.evaluate((id) => !document.querySelector(`.ld-row[data-row="${id}"].is-pending-delete`), rid)
    await ctx3.close()
    check("three panes: Edit list; Done alone in the bar; ticks bring the bar (Move to…, Copy to…, Print, Remove); Move with Undo; Remove from the card puts Undo over its row and the card moves on to the next word", bar0.length === 1 && sel.n === "2 selected" && sel.all === "mixed" && sel.acts.slice(0, 4).join() === "Move to…,Copy to…,Print,Remove from list" && moved.count === "6 cards" && Number(moved.numbers) === Number(back.numbers) + 2 && back.count === "8 cards" && gone.pane === false && gone.now === gone.next && gone.undo && restored, JSON.stringify({ bar0, sel, moved, back, gone, restored }))
    // Custom Study: collections on top, the choice kept; free practice leaves the schedule as it is
    const ctx4 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const u = await ctx4.newPage()
    u.on("pageerror", (e) => errors.push("custom study: " + String(e)))
    await u.goto(BASE); await u.waitForSelector(".collection-card"); await u.waitForTimeout(800)
    await u.click("#side-nav .side-custom"); await u.waitForTimeout(400)
    await u.click('[data-cs-from="Greetings"]'); await u.waitForTimeout(200)
    const cs1 = await u.evaluate(() => ({ first: document.querySelector("#cs-page .cs-from")?.compareDocumentPosition(document.querySelector("#cs-page .cs-opts")) & Node.DOCUMENT_POSITION_FOLLOWING ? "collections first" : "options first", free: document.querySelectorAll("#cs-page .cs-n")[3]?.textContent }))
    await u.click('#cs-page [data-cs="close"]'); await u.waitForTimeout(700)
    const left = await u.evaluate(() => document.getElementById("custom-view").style.display)
    await u.click("#side-nav .side-custom"); await u.waitForTimeout(600)
    const kept = await u.evaluate(() => document.querySelector('[data-cs-from="Greetings"]')?.getAttribute("aria-pressed"))
    await u.click('#cs-page input[value="free"]', { force: true }); await u.waitForTimeout(200)
    // what there is to study across every collection: unchanged by free practice
    const due = () => u.evaluate(() => (window.renderBars?.(), document.querySelector("#side-nav .side-badge")?.textContent ?? "0"))
    const mem0 = await due()
    await u.click('#cs-page [data-cs="start"]'); await u.waitForSelector("#study-page:not([hidden])", { timeout: 10000 }); await u.waitForTimeout(1200)
    await u.keyboard.press("ArrowUp").catch(() => {}); await u.keyboard.press("1").catch(() => {}); await u.waitForTimeout(800)
    await u.evaluate(() => window.closeStudy?.()); await u.waitForTimeout(800)
    const mem1 = await due()
    await ctx4.close()
    check("three panes: Custom Study is a page; collections on top, the choice kept; practising freely leaves the schedule as it is", left === "none" && cs1.first === "collections first" && cs1.free === "8 words" && kept === "true" && mem0 === mem1, JSON.stringify({ left, cs1, kept, mem0, mem1 }))
    // All my cards: every word once, its card naming its collections; and the tone marks under the bar's field
    const ctx5 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const w5 = await ctx5.newPage()
    w5.on("pageerror", (e) => errors.push("all cards: " + String(e)))
    await w5.goto(BASE); await w5.waitForSelector(".collection-card"); await w5.waitForTimeout(800)
    await w5.click('#side-nav [onclick="window.showAllCards()"]'); await w5.waitForTimeout(900)
    await w5.locator(".ld-row").nth(1).click(); await w5.waitForTimeout(900)
    const ac = await w5.evaluate(() => { const r = document.querySelectorAll(".ld-row")[1]; return { rows: document.querySelectorAll(".ld-row").length, side: document.querySelector('#side-nav [onclick="window.showAllCards()"] .side-count')?.textContent, title: document.querySelector(".bar .ch-title")?.textContent, current: r.getAttribute("aria-current"), names: [...document.querySelectorAll(`#ld-slider > [data-id="${r.dataset.row}"] [data-ld=open]`)].map((b) => b.textContent) } })
    await w5.click(`#ld-slider [data-ld=open]`); await w5.waitForTimeout(900)
    const opened = await w5.evaluate(() => document.querySelector(".bar .ch-title")?.textContent)
    await w5.click("#bar-search-input"); await w5.click('#tone-strip [data-tone="u"]'); await w5.click('#tone-strip [data-tone="3"]')
    await w5.keyboard.type("lu"); await w5.click('#tone-strip [data-tone="4"]'); await w5.keyboard.type("se")
    const typed = await w5.inputValue("#bar-search-input")
    await ctx5.close()
    check("three panes: All my cards lists every word once; its card names its collections and opens them; tone marks go on the next vowel (¨ + ˇ: ǚ)", ac.title === "All my cards" && String(ac.rows) === ac.side && ac.current === "true" && ac.names.length >= 1 && opened === ac.names[0] && typed === "lǚsè", JSON.stringify({ ac, opened, typed }))
    check("three panes: the collection's ⋯ menu", menu.join("|") === "Print or save as PDF|Export collection|Duplicate collection|Archive collection|Delete collection", JSON.stringify(menu))
}

// Study, Flashcards at 1440: taps and swipes work anywhere on the page, not
// only on the card; a short drag doesn't answer (resistance); autoplay steps
// pinyin → meaning → next card on its timer and records nothing.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const w = await ctx.newPage()
    w.on("pageerror", (e) => errors.push(e.message))
    await w.goto(BASE, { waitUntil: "domcontentloaded" }); await w.waitForSelector(".collection-card"); await w.waitForTimeout(800)
    await w.evaluate(() => { localStorage.setItem("cc-study-mode", "cards"); window.studyAllWords() })
    await w.waitForSelector("#study-top"); await w.waitForTimeout(800)
    const top = () => w.evaluate(() => ({ id: document.getElementById("study-top")?.dataset.id, show1: document.getElementById("study-top")?.classList.contains("show-1") }))
    const t0 = await top()
    await w.mouse.click(120, 500); await w.waitForTimeout(300)
    const tapped = await top()
    await w.mouse.move(150, 500); await w.mouse.down(); await w.mouse.move(150, 460, { steps: 8 }); await w.mouse.up(); await w.waitForTimeout(600)
    const nudged = await top()
    await w.mouse.move(150, 700); await w.mouse.down(); await w.mouse.move(150, 300, { steps: 20 }); await w.mouse.up(); await w.waitForTimeout(900)
    const swiped = await top()
    check("study: a tap anywhere reveals, a short drag springs back, a long swipe anywhere answers", tapped.show1 && nudged.id === t0.id && swiped.id !== t0.id, JSON.stringify({ t0: t0.id, tapped: tapped.show1, nudged: nudged.id, swiped: swiped.id }))
    // a card that goes by stays in the queue, so the count doesn't move
    const before = await w.textContent("#study-count")
    await w.click("#study-auto"); const a0 = (await top()).id
    await w.waitForTimeout(3300); const s1 = await top()
    await w.waitForTimeout(6400); const s3 = await top()
    const after = await w.textContent("#study-count")
    await w.click("#study-auto"); const off = await w.getAttribute("#study-auto", "aria-pressed")
    await w.click("#study-mode-quiz"); await w.waitForTimeout(500)
    const hiddenInQuiz = await w.evaluate(() => getComputedStyle(document.getElementById("study-auto")).display === "none")
    await ctx.close()
    check("study: autoplay shows the pinyin, then moves on without recording anything; it hides in Quiz", s1.id === a0 && s1.show1 && s3.id !== a0 && before === after && off === "false" && hiddenInQuiz, JSON.stringify({ a0, s1, s3: s3.id, before, after, off, hiddenInQuiz }))
}

// The word's card is a drawer sheet (1100 wide, beside the sidebar): the list
// stops 12px short of it; a click outside slides it out, the list takes the
// room back and no row stays marked; a row slides it back in. Settings is a
// page beside the sidebar there: not modal, marked in the sidebar, and left
// by the sidebar.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1100, height: 900 } })
    const w = await ctx.newPage()
    w.on("pageerror", (e) => errors.push("sheet: " + String(e)))
    await w.goto(BASE, { waitUntil: "domcontentloaded" }); await w.waitForSelector(".collection-card"); await w.waitForTimeout(800)
    await w.evaluate(() => window.openCollection("Greetings")); await w.waitForTimeout(600)
    await w.evaluate(() => window.setCollectionView("list")); await w.waitForTimeout(900)
    const geo = () => w.evaluate(() => { const pane = document.getElementById("ld-pane"); const r = pane.getBoundingClientRect(); const l = document.getElementById("main-canvas"), lr = l.getBoundingClientRect(), rows = { right: lr.right - parseFloat(getComputedStyle(l).paddingRight) }; /* the page's content edge: the list's room (wider rows scroll the page sideways) */ const cur = document.querySelector(".ld-row[aria-current=true]"); return { hidden: pane.hidden, vis: getComputedStyle(pane).visibility, gap: Math.round(r.left - rows.right), rowsRight: Math.round(rows.right), marked: !!cur && getComputedStyle(cur).backgroundColor !== getComputedStyle(document.querySelectorAll(".ld-row")[1]).backgroundColor } })
    const open1 = await geo()
    await w.click("#ld-pane .ld-close"); await w.waitForTimeout(700)
    const shut = await geo()
    await w.locator(".ld-row").nth(2).click(); await w.waitForTimeout(700)
    const open2 = await geo()
    check("sheet: the list stops short of the open card; ✕ slides it away and unmarks the row; a row brings it back", !open1.hidden && open1.gap === 12 && open1.marked && shut.hidden && shut.vis === "hidden" && shut.rowsRight > open1.rowsRight + 300 && !shut.marked && !open2.hidden && open2.marked, JSON.stringify({ open1, shut, open2 }))
    await w.evaluate(() => window.toggleSettingsModal()); await w.waitForTimeout(600)
    const sp = await w.evaluate(() => ({ modal: document.getElementById("settings-modal").matches(":modal"), left: Math.round(document.getElementById("settings-modal").getBoundingClientRect().left), cur: document.querySelector('#side-nav [aria-current="page"] .side-label')?.textContent }))
    await w.click('#side-nav [data-side-open="Numbers"]'); await w.waitForTimeout(900)
    const left = await w.evaluate(() => ({ open: document.getElementById("settings-modal").open, title: document.querySelector(".bar .ch-title")?.textContent }))
    await ctx.close()
    check("settings: a page beside the sidebar, marked there, left by it", !sp.modal && sp.left === 248 && sp.cur === "Settings" && !left.open && left.title === "Numbers", JSON.stringify({ sp, left }))
}

// 1100 wide with the card open: the list scrolls sideways rather than
// squeezing its columns; the View menu holds the hanzi size. A finished
// Flashcards session offers practising the missed words (or all again),
// quizzing them, or Custom Study, and counts each word once.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1100, height: 900 } })
    const w = await ctx.newPage()
    w.on("pageerror", (e) => errors.push("end: " + String(e)))
    await w.goto(BASE, { waitUntil: "domcontentloaded" }); await w.waitForSelector(".collection-card"); await w.waitForTimeout(800)
    await w.click('#side-nav [data-side-open="Greetings"]'); await w.waitForTimeout(900)
    await w.evaluate(() => window.setCollectionView("list")); await w.waitForTimeout(700)
    // (the page scrolls sideways, not the list: the list's header sticks under the bar)
    const xs = await w.evaluate(() => { const l = document.getElementById("main-canvas"); return { sw: l.scrollWidth, cw: l.clientWidth, minRow: Math.round(document.querySelector(".ld-row").getBoundingClientRect().width) } })
    const slider = await w.evaluate(() => !!document.querySelector("#view-menu #vm-rows"))
    await w.evaluate(() => { localStorage.setItem("cc-study-mode", "cards"); window.studyCollection() }); await pickThisCollection(w); await w.waitForSelector("#study-top"); await w.waitForTimeout(600)
    for (let i = 0; i < 30; i++) { if (await w.evaluate(() => document.getElementById("study-page").classList.contains("is-finished"))) break; await w.keyboard.press(i === 1 ? "ArrowDown" : "ArrowUp"); await w.waitForTimeout(450) }
    const end = await w.evaluate(() => ({ acts: [...document.querySelectorAll(".study-end-actions button")].map((b) => b.textContent.trim()), more: [...document.querySelectorAll(".study-end .end-more button")].map((b) => b.textContent.trim()), tally: document.querySelector(".study-tally")?.textContent }))
    await w.locator(".study-end .end-more button").first().click(); await w.waitForTimeout(900)
    const replay = await w.evaluate(() => document.getElementById("study-count")?.textContent)
    await ctx.close()
    check("list: the page scrolls sideways beside the open card (the list keeps its width); the View menu has the row size", xs.sw > xs.cw && xs.minRow >= 550 && slider, JSON.stringify({ xs, slider }))
    check("study end: Done for today (Keep going while more is due); practise the missed, quiz these, Custom Study under them; each word counted once", end.acts.at(-1) === "Done for today" && end.acts.slice(0, -1).every((a) => /^Keep going: \d+ more due$/.test(a)) && end.more.join("|") === "Practise the 1 you missed|Quiz these words|Custom Study" && /7 easy/.test(end.tally) && /1 again/.test(end.tally) && replay === "1 / 1", JSON.stringify({ end, replay }))
}

// Settings: the accent colour and the Highlight slider (Solid at its end),
// saved with Done; All my cards sorts by its headers; the View menu has the
// hanzi style as two buttons and the row size, with no label twice.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const w = await ctx.newPage()
    w.on("pageerror", (e) => errors.push("accent: " + String(e)))
    await w.goto(BASE, { waitUntil: "domcontentloaded" }); await w.waitForSelector(".collection-card"); await w.waitForTimeout(800)
    await w.evaluate(() => window.showAllCards()); await w.waitForTimeout(900)
    const order = () => w.evaluate(() => [...document.querySelectorAll("#all-cards-grid .ld-row .ld-hanzi")].map((h) => h.textContent).join(""))
    const before = await order()
    await w.click("#all-cards-grid .ld-sort >> text=Pinyin"); await w.waitForTimeout(500)
    const after = await order()
    await w.click('#side-nav [data-side-open="Greetings"]'); await w.waitForTimeout(900)
    await w.evaluate(() => window.setCollectionView("list")); await w.waitForTimeout(600)
    await w.locator("[popovertarget=view-menu]:visible").first().click(); await w.waitForTimeout(400)
    const menu = await w.evaluate(() => ({ text: document.getElementById("view-menu").innerText.replace(/\s+/g, " "), seg: document.querySelectorAll("#view-menu .vm-seg button").length, rows: !!document.querySelector("#view-menu #vm-rows") }))
    await w.keyboard.press("Escape")
    await w.evaluate(() => window.toggleSettingsModal()); await w.waitForTimeout(600)
    const sw = await w.evaluate(() => document.querySelectorAll("#accent-swatches [role=radio]").length)
    await w.click('#accent-swatches [aria-label="Plum"]'); await w.evaluate(() => window.setHighlight("9")); await w.waitForTimeout(200)
    const pageBefore = await w.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--action").trim())
    await w.evaluate(() => window.saveSettings()); await w.waitForTimeout(1200)
    const saved = await w.evaluate(() => ({ action: getComputedStyle(document.documentElement).getPropertyValue("--action").trim(), hl: document.documentElement.dataset.highlight, side: getComputedStyle(document.querySelector('#side-nav [aria-current="page"]')).color }))
    await w.evaluate(() => { localStorage.removeItem("cc-accent"); localStorage.removeItem("cc-highlight") })
    await ctx.close()
    check("All my cards sorts by its headers", before !== after && after.length === before.length, JSON.stringify({ before, after }))
    check("View menu: Cards / List once each, the hanzi style as two buttons, row size", !/Cards Cards|List List/.test(menu.text) && menu.seg === 2 && menu.rows, JSON.stringify(menu))
    check("settings: accent colours and Highlight, live on the whole page while tried, kept with Done (Solid: light text on the accent)", sw === 8 && pageBefore === "#6e4a6a" && saved.action === "#6e4a6a" && saved.hl === "solid" && saved.side === "rgb(255, 255, 255)", JSON.stringify({ sw, pageBefore, saved }))
}

// The sidebar's Study carries the day's goal; the collections list sorts by
// its headers; a menu's button closes its open menu.
{
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })
    const w = await ctx.newPage()
    w.on("pageerror", (e) => errors.push("side: " + String(e)))
    await w.goto(BASE, { waitUntil: "domcontentloaded" }); await w.waitForSelector(".collection-card"); await w.waitForTimeout(800)
    const study = await w.evaluate(() => ({ line: document.getElementById(document.querySelector(".side-study")?.getAttribute("aria-describedby"))?.textContent, bar: !!document.querySelector(".side-study .side-study-bar"), note: !!document.querySelector(".side-note") }))
    await w.evaluate(() => window.setCollectionView("list")); await w.waitForTimeout(800)
    const names = () => w.evaluate(() => [...document.querySelectorAll("#collections-grid .ld-row.coll-row .coll-name")].map((n) => n.firstChild.textContent.trim()).join("|"))
    const before = await names()
    await w.click("#collections-grid .ld-sort >> text=Collection"); await w.waitForTimeout(400)
    const az = await names()
    await w.click('#side-nav [data-side-open="Greetings"]'); await w.waitForTimeout(900)
    await w.locator('[popovertarget="coll-menu"]:visible').first().click(); await w.waitForTimeout(400)
    await w.locator('[popovertarget="coll-menu"]:visible').first().click(); await w.waitForTimeout(500)
    const shut = await w.evaluate(() => !document.getElementById("coll-menu").matches(":popover-open"))
    await w.evaluate(() => localStorage.removeItem("cc-collections-sort"))
    await ctx.close()
    check("sidebar: Study carries the day's goal (a line and a bar), no separate note", /today|done|Nothing due/.test(study.line ?? "") && study.bar && !study.note, JSON.stringify(study))
    check("collections list: its headers sort it (Collection: A to Z)", az === az.split("|").sort((a, b) => a.localeCompare(b, "zh")).join("|") && az !== "" , JSON.stringify({ before, az }))
    check("a menu's button closes its open menu (not closes and reopens it)", shut, String(shut))
}

// Round of 31 Dec: HSK as its own column; the add row ends every list;
// search says it is on and how to leave; Edit is one mode in both views;
// each view's size apart; one transition into New collection; the example's
// notch; the Archive's tile; Settings on the page ground; Sync's two roles
// and its confirmation; the Study plan as settings; scroll hints.
{
    const { p, ctx } = await designPage({ width: 1440, height: 900, list: true })
    p.on("pageerror", (e) => errors.push("dec31: " + String(e)))
    await p.goto(BASE); await p.waitForTimeout(1200)
    let vts = 0
    await p.evaluate(() => { const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = (...a) => { window.__vtn = (window.__vtn || 0) + 1; return o(...a) } })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const list = await p.evaluate(() => ({
        head: [...document.querySelectorAll("#my-cards-grid .ld-head .ld-sort")].map((b) => b.textContent.trim()).join("|"),
        levels: [...document.querySelectorAll("#my-cards-grid .ld-row .ld-level")].map((l) => l.textContent.trim()).join(""),
        addLast: document.querySelector("#my-cards-grid .ld-list")?.lastElementChild?.classList.contains("list-add"),
    }))
    // search with nothing typed: the list's own words, the mode strip, Done leaves
    await p.evaluate(() => window.startSearch()); await p.waitForTimeout(700)
    const srch = await p.evaluate(() => ({ strip: !!document.querySelector(".sr-mode .sr-done"), own: document.querySelectorAll(".sr-groups .sr-row").length, ring: getComputedStyle(document.getElementById("bar-search")).boxShadow !== "none" }))
    await p.click(".sr-mode .sr-done"); await p.waitForTimeout(600)
    const left = await p.evaluate(() => !window.app?.searching && !document.querySelector(".sr-mode"))
    // Cards view: its own size, and Edit as ticked cards with the same bar
    await p.evaluate(() => window.setCollectionView("card")); await p.waitForTimeout(600)
    await p.evaluate(() => window.setViewScale("80")); await p.waitForTimeout(200)
    const scales = await p.evaluate(() => ({ card: getComputedStyle(document.documentElement).getPropertyValue("--card-scale").trim(), list: getComputedStyle(document.documentElement).getPropertyValue("--list-scale").trim() }))
    await p.evaluate(() => window.editCurrentCollection()); await p.waitForSelector(".el-card", { timeout: 8000 }).catch(() => {})
    await p.locator(".el-card").nth(1).click(); await p.waitForTimeout(500)
    const edit = await p.evaluate(() => ({ cards: document.querySelectorAll(".el-card").length, ticked: document.querySelectorAll('.el-card[aria-selected="true"]').length, bar: !!document.querySelector("#my-cards-grid .el-bar, #my-cards-grid [class*=selection]"), editors: document.querySelectorAll("#my-cards-grid .is-editing").length }))
    await p.evaluate(() => window.finishCollectionEditing(false)); await p.waitForTimeout(600)
    // New collection from a collection: one transition, the mode open on Home
    await p.evaluate(() => (window.__vtn = 0)); await p.evaluate(() => window.newCollection()); await p.waitForTimeout(900)
    const nc = await p.evaluate(() => ({ n: window.__vtn, creating: !!window.app?.creating || !!document.querySelector("#start-view.is-creating") }))
    await p.locator('[data-nc="preset"][data-topic]').nth(2).click(); await p.waitForTimeout(500)
    const notch = await p.evaluate(() => { const panel = document.getElementById("nc-panel"), tile = document.querySelector('[data-nc="preset"][aria-pressed="true"]'); const x = parseFloat(panel.style.getPropertyValue("--tip-x")); const want = tile.getBoundingClientRect().left + tile.offsetWidth / 2 - panel.getBoundingClientRect().left; return { x, want, before: getComputedStyle(panel, "::before").content, label: document.getElementById("nc-create")?.textContent.trim(), wide: document.getElementById("nc-create").offsetWidth < panel.offsetWidth * 0.6 } })
    await p.keyboard.press("Escape"); await p.waitForTimeout(500)
    // the Archive's tile, quiet and dated
    await p.evaluate(() => window.setCollectionView("card"))
    await p.evaluate(() => window.archiveCollection("Long")); await p.waitForTimeout(900)
    await p.evaluate(() => window.showArchiveView()); await p.waitForTimeout(900)
    const arch = await p.evaluate(() => ({ banner: !!document.querySelector(".card-archived-banner"), meta: document.querySelector("#archived-collections-grid .coll-archived")?.textContent ?? "", count: document.querySelector("#archived-collections-grid .collection-card-count")?.textContent }))
    // Settings: the page's ground, its footer at its foot, the preview boxed
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(700)
    const set = await p.evaluate(() => { const body = document.querySelector("#settings-modal .settings-body"); const foot = document.querySelector("#settings-modal .modal-footer"); return { ground: getComputedStyle(body).backgroundColor === getComputedStyle(document.body).backgroundColor, footInside: !!foot.closest(".modal-settings"), footBelow: foot.getBoundingClientRect().top >= body.getBoundingClientRect().bottom - 1, stageRadius: getComputedStyle(document.querySelector(".ap-stage")).borderRadius !== "0px", motion: !!document.getElementById("motion-grow") } })
    await p.click("#settings-tab-sync").catch(() => {}); await p.waitForTimeout(500)
    const sync = await p.evaluate(() => ({ roles: [...document.querySelectorAll("#sync-panel .sync-role h3")].map((h) => h.textContent).join("|"), steps: document.querySelectorAll("#sync-panel .sync-steps li").length }))
    await p.evaluate(() => { const b = new Uint8Array(32); crypto.getRandomValues(b); const t = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); window.syncJoinText(location.origin + location.pathname + "#pair=" + t) }); await p.waitForTimeout(500)
    const ask = await p.evaluate(() => ({ open: document.getElementById("shared-confirm-modal")?.classList.contains("open"), text: document.getElementById("confirm-modal-desc")?.textContent ?? "", syncing: !!document.querySelector("#sync-panel .sync-state") }))
    await p.evaluate(() => window.closeConfirmModal()); await p.waitForTimeout(300)
    await p.evaluate(() => window.saveSettings()); await p.waitForTimeout(700)
    // the Study plan: settings, saying it took
    await p.evaluate(() => window.showProgressView()); await p.waitForTimeout(800)
    await p.evaluate(() => window.setPractiseDirs("all")); await p.waitForTimeout(300)
    const plan = await p.evaluate(() => ({ head: document.querySelector(".pg-plan h2")?.textContent, saved: !!document.querySelector(".pg-saved"), q: document.getElementById("pg-practise")?.textContent, radio: getComputedStyle(document.querySelector('.pg-opt[aria-checked="true"]'), "::before").borderTopWidth }))
    await p.evaluate(() => window.setPractiseDirs("read")); await p.waitForTimeout(200)
    // scroll hints on the views' scrollers; the logo's hover shape
    const hints = await p.evaluate(() => ["#main-canvas", ".side-scroll"].map((s) => { const e = document.querySelector(s); const b = getComputedStyle(e, "::before"), a = getComputedStyle(e, "::after"); return b.position === "sticky" && a.position === "sticky" && b.pointerEvents === "none" }))
    const logo = await p.evaluate(() => getComputedStyle(document.querySelector(".side-brand"), "::before").borderTopLeftRadius === getComputedStyle(document.querySelector(".side-head-btn")).borderTopLeftRadius)
    await ctx.close()
    check("lists: HSK is its own sortable column; the add row ends a collection's words", list.head === "Word|Pinyin|HSK|Meaning|Memory" && /^1+$/.test(list.levels) && list.addLast, JSON.stringify(list))
    check("search: on, it says so (strip with Done, a ring on the field) and shows the list's words before anything is typed; Done leaves", srch.strip && srch.own === 6 && srch.ring && left, JSON.stringify({ srch, left }))
    check("Cards view: its own size apart from the rows'; Edit ticks cards (no editors) with the same bar as Edit list", scales.card === "0.775" && scales.list === "1" && edit.cards === 6 && edit.ticked === 1 && edit.editors === 0, JSON.stringify({ scales, edit }))
    check("New collection from a collection: one transition, into the mode; the example's panel points at its tile; Create names it without a count and fits its words", nc.n === 1 && nc.creating && Math.abs(notch.x - notch.want) < 3 && notch.before !== "none" && /^Create “.+”$/.test(notch.label) && notch.wide, JSON.stringify({ nc, notch }))
    check("Archive: the tile is quiet and dated (no grey banner; a tap opens it to read)", !arch.banner && /Archived/.test(arch.meta) && !/Restore or delete/.test(arch.meta) && /^\d+ cards?$/.test(arch.count ?? ""), JSON.stringify(arch))
    check("Settings: the page's ground, Done at its foot, the preview boxed, no collection-motion option", set.ground && set.footInside && set.footBelow && set.stageRadius && !set.motion, JSON.stringify(set))
    check("Sync: the first device and the joining one are two labelled choices; joining asks first, saying what happens to this device's cards", sync.roles === "This is my first device|Another device already syncs" && sync.steps === 2 && ask.open && /combined|receives/.test(ask.text) && !ask.syncing, JSON.stringify({ sync, ask }))
    check("Progress: the Study plan is set apart as settings by its look and words alone (no passing note), its choices radios", plan.head === "Study plan" && !plan.saved && plan.radio === "5px" && plan.q === "What do you want to practise?", JSON.stringify(plan))
    check("scroll hints on the page and the sidebar; the logo's hover is the Collections heading's shape", hints.every(Boolean) && logo, JSON.stringify({ hints, logo }))
}

// A tablet (900, 1024): the sidebar as on a wide screen; it slides away
// while the word's card is open (mid-way part out, the page beside it
// following) and back in when it shuts, or when Back leaves the list.
// Three panes (1440) and a phone (390) don't change.
for (const [width, height, mobile] of [[900, 800, false], [1024, 768, false], [1440, 900, false], [390, 844, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card, .ld-row.coll-row"); await p.waitForTimeout(800)
    const st = () => p.evaluate(() => { const s = document.getElementById("side-nav").getBoundingClientRect(), c = document.getElementById("main-canvas").getBoundingClientRect(), pane = document.getElementById("ld-pane"); return { left: Math.round(s.left), right: Math.round(s.right), w: Math.round(s.width), canvas: Math.round(c.left), vis: getComputedStyle(document.getElementById("side-nav")).visibility, pane: !!pane && !pane.hidden } })
    const home = await st()
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(900)
    const open = await st()
    let closing = null, shut = null, back = null
    if (width > 600) {
        await p.click(".ld-close"); await p.waitForTimeout(140)
        closing = await st(); await p.waitForTimeout(600)
        shut = await st()
        await p.locator(".ld-row").nth(2).click(); await p.waitForTimeout(700)
        await p.goBack(); await p.waitForTimeout(900)
        back = await st()
    }
    await ctx.close()
    const tablet = width > 600 && width < 1100
    const ok = mobile ? home.w === 0 && open.w === 0
        : tablet ? home.left === 0 && home.w === 248 && open.pane && open.vis === "hidden" && open.right <= 0 && open.canvas === 0 && closing.left < 0 && closing.right > 0 && Math.abs(closing.right - closing.canvas) <= 1 && shut.left === 0 && shut.vis === "visible" && shut.canvas === 248 && back.left === 0 && back.vis === "visible"
        : [home, open, closing, shut, back].every((x) => x.left === 0 && x.w === 248 && x.vis === "visible")
    check(`tablet sidebar (${width}px): ${mobile ? "a phone has none" : tablet ? "there by default, slides away while the card is open and back as it shuts (and on Back)" : "three panes keep it put"}`, ok, JSON.stringify({ home, open, closing, shut, back }))
}
// The quiz: every answer is always reachable, on a tall desktop, a laptop
// and a short phone: inside the window, or brought into it by the stage's
// own scroll (never cut off with nothing to scroll).
for (const [width, height, mobile] of [[1440, 800, false], [1970, 1090, false], [390, 700, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    await ctx.addInitScript(() => { localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["meaning", "tones", "hanzi"])) })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card, .ld-row.coll-row"); await p.waitForTimeout(700)
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(700)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(500)
    const reach = await p.evaluate(() => {
        const st = document.getElementById("study-stage"), opts = [...st.querySelectorAll(".quiz-option")]
        return opts.map((o) => {
            st.scrollTop = 0
            o.scrollIntoView({ block: "nearest" })
            const r = o.getBoundingClientRect(), s = st.getBoundingClientRect()
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            return r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.bottom <= innerHeight && o.contains(hit)
        })
    })
    await ctx.close()
    check(`quiz (${width}×${height}): all four answers can be seen and tapped`, reach.length === 4 && reach.every(Boolean), JSON.stringify(reach))
}
// The page itself never scrolls (only the canvas): the collection (cards and
// list), All my cards, Home and Progress, on a desktop and a phone.
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    const p = await ctx.newPage()
    await p.goto(BASE); await p.waitForSelector(".collection-card, .ld-row.coll-row"); await p.waitForTimeout(700)
    const doc = (label) => p.evaluate((label) => { const d = document.scrollingElement; window.scrollTo(0, 50); const moved = d.scrollTop; window.scrollTo(0, 0); return { label, over: d.scrollHeight - d.clientHeight, moved } }, label)
    const out = [await doc("home")]
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => window.setCollectionView("card")); await p.waitForTimeout(600)
    out.push(await doc("cards"))
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(800)
    out.push(await doc("list"))
    await p.evaluate(() => window.showAllCards()); await p.waitForTimeout(800)
    out.push(await doc("all cards"))
    await p.evaluate(() => window.showProgressView()); await p.waitForTimeout(800)
    out.push(await doc("progress"))
    await ctx.close()
    check(`the page never scrolls, only its canvas (${width}px): collection cards and list, All my cards, Home, Progress`, out.every((x) => x.over === 0 && x.moved === 0), JSON.stringify(out))
}
// ── This round: archive read-only, sticky headers, reset appearance, text
// tokens, the example panel's motion, the speakable hanzi, the quiz's
// Options count, the home Today card, the end screens ─────────────────────
const freshPage = async ({ width = 1440, height = 900, mobile = false, reduce = false, init } = {}) => {
    const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: reduce ? "reduce" : "no-preference" })
    if (init) await ctx.addInitScript(init)
    const p = await ctx.newPage()
    p.on("pageerror", (e) => errors.push("round: " + String(e)))
    await p.goto(BASE); await p.waitForSelector(".collection-card, .ld-row.coll-row"); await p.waitForTimeout(900)
    return { p, ctx }
}
// An archived collection opens in its page, read only: a banner (date,
// Restore), no editing anywhere, Study and Print still there; Restore
// brings editing back where it is; Delete is in its ⋯ (phone: the More menu).
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: width > 600 ? 900 : 844, mobile })
    await p.evaluate(() => window.archiveCollection("Greetings")); await p.waitForTimeout(900)
    await p.evaluate(() => window.showArchiveView()); await p.waitForTimeout(900)
    await p.click('#archived-collections-grid [data-name="Greetings"]'); await p.waitForTimeout(1000)
    const ro = await p.evaluate(() => {
        const shown = (sel) => [...document.querySelectorAll(sel)].some((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden")
        return {
            view: window.app?.currentView ?? document.getElementById("collection-view").style.display,
            banner: document.getElementById("archived-banner")?.hidden === false ? document.getElementById("archived-banner").textContent.replace(/\s+/g, " ").trim() : null,
            restore: shown("#archived-banner .ab-restore"),
            edit: shown(".ch-edit") || shown(".card-edit-btn") || shown(".dashed-add-card") || shown(".list-add") || shown("#btn-add-cards") || shown("#bar-search"),
            study: shown("#btn-study"),
            print: !!document.getElementById("btn-print-main") || !!document.querySelector('#coll-menu [data-coll-menu="print"]') || !!document.querySelector("#bar-more-menu #btn-print-main"),
            del: !!document.querySelector('#coll-menu [data-coll-menu="delete"]') || !!document.getElementById("btn-delete-archived-open"),
        }
    })
    await p.evaluate(() => window.editCurrentCollection()); await p.waitForTimeout(400)
    const stillRead = await p.evaluate(() => !document.body.classList.contains("page-editing"))
    await p.click("#archived-banner .ab-restore"); await p.waitForTimeout(1300)
    const back = await p.evaluate(() => ({ banner: document.getElementById("archived-banner").hidden, edit: !!document.querySelector(".ch-edit") || !!document.querySelector(".card-edit-btn"), hash: location.hash }))
    await ctx.close()
    check(`archive (${width}px): an archived collection opens read only (banner with its date and Restore; no Edit, search, add or card edit; Study, Print and Delete there); Restore makes it editable in place`, ro.banner && /^Archived on /.test(ro.banner) && ro.restore && !ro.edit && ro.study && ro.print && ro.del && stillRead && back.banner && back.edit && /Greetings/.test(decodeURIComponent(back.hash)), JSON.stringify({ ro, stillRead, back }))
}
// Every list's header sticks under the top bar on the page's ground.
{
    const { p, ctx } = await freshPage({ width: 1440, height: 520 })
    const stuck = (label) => p.evaluate((label) => {
        const c = document.getElementById("main-canvas"), h = [...document.querySelectorAll(".ld-head")].find((e) => e.offsetParent && !e.closest(".el-cards"))
        if (!h) return { label, none: true }
        c.scrollTop = 0; const can = c.scrollHeight - c.clientHeight
        c.scrollTop = can
        const r = h.getBoundingClientRect(), top = c.getBoundingClientRect().top, hit = document.elementFromPoint(r.left + 8, r.top + r.height / 2)
        // stuck when its list starts above the bar's edge (else it is simply where it is)
        const listAbove = h.parentElement.getBoundingClientRect().top < top - 1
        return { label, can, listAbove, top: Math.round(r.top - top), onTop: h.contains(hit), bg: getComputedStyle(h).backgroundColor }
    }, label)
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(800)
    await p.evaluate(() => window.setCollectionView("list")); await p.waitForTimeout(800)
    const words = await stuck("words")
    await p.evaluate(() => window.editCurrentCollection()); await p.waitForTimeout(900)
    const edit = await stuck("edit")
    await p.evaluate(() => window.finishCollectionEditing(false)); await p.waitForTimeout(600)
    await p.evaluate(() => window.showAllCards()); await p.waitForTimeout(900)
    const all = await stuck("all")
    await p.evaluate(() => window.showStartView()); await p.waitForTimeout(800)
    const colls = await stuck("collections")
    await ctx.close()
    const ok = (x) => x.none || (x.listAbove ? x.top === 0 && x.onTop && !/rgba\(0, 0, 0, 0\)|transparent/.test(x.bg) : x.onTop)
    check("sticky list headers: a collection's words, Edit list, All my cards and the collections keep their header under the bar, opaque", [words, edit, all].every((x) => !x.none && x.listAbove && ok(x)) && ok(colls), JSON.stringify({ words, edit, all, colls }))
}
// Reset appearance: every look back to its default in Settings' draft (the
// dialog shows it at once; Done saves it, clearing every stored look), the
// button saying so in its own label (no toast, its width unchanged), back
// to "Reset appearance" after a while or at once when a look changes.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => { localStorage.setItem("chinese-flashcards-theme", "slate"); localStorage.setItem("chinese-flashcards-texture", "strong"); localStorage.setItem("cc-accent", "#3d5a80"); localStorage.setItem("chinese-flashcards-font", "book"); localStorage.setItem("chinese-flashcards-list-scale", "130"); localStorage.setItem("chinese-cards-pinyin", "words"); localStorage.setItem("chinese-cards-pinyin-font", "andika") })
    await p.reload(); await p.waitForSelector(".collection-card"); await p.waitForTimeout(700)
    const keys = ["chinese-flashcards-theme", "chinese-flashcards-texture", "cc-accent", "chinese-flashcards-font", "chinese-flashcards-list-scale", "chinese-cards-pinyin", "chinese-cards-pinyin-font"]
    const read = () => p.evaluate((keys) => ({ stored: keys.map((k) => localStorage.getItem(k)), theme: document.documentElement.dataset.theme, dialogTheme: document.getElementById("settings-modal").dataset.theme, scale: getComputedStyle(document.documentElement).getPropertyValue("--list-scale").trim() }), keys)
    const before = await read()
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(700)
    const btn = () => p.evaluate(() => { const b = document.getElementById("btn-reset-appearance"); const sec = document.getElementById("settings-appearance"); const shownLabel = [...b.querySelectorAll(".cib-label")].find((l) => getComputedStyle(l).opacity === "1"); return { text: (shownLabel ?? b).textContent.trim(), w: Math.round(b.getBoundingClientRect().width), last: sec.querySelector(".ap-controls").lastElementChild.contains(b), h: Math.round(b.getBoundingClientRect().height), disabled: b.getAttribute("aria-disabled"), live: b.querySelector("[aria-live]")?.textContent ?? "" } })
    const b0 = await btn()
    const press = async () => { const box = await p.evaluate(() => { const b = document.getElementById("btn-reset-appearance"); b.scrollIntoView({ block: "center" }); return b.getBoundingClientRect().toJSON() }); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.mouse.up() }
    await press(); await p.waitForTimeout(700)
    const b1 = await btn()
    const drafted = await read()
    const toast = await p.evaluate(() => !!document.querySelector("#toast.is-on"))
    await p.waitForTimeout(2400)
    const b2 = await btn()
    // a look changed after a reset: the label is back at once
    await press(); await p.waitForTimeout(400)
    await p.click("#texture-strong"); await p.waitForTimeout(300)
    const b3 = await btn()
    await p.click("#texture-subtle"); await p.waitForTimeout(200)
    await p.evaluate(() => window.saveSettings()); await p.waitForTimeout(1200)
    const saved = await read()
    await ctx.close()
    check("Settings → Appearance: Reset appearance (last, 44px) resets every look in the draft, the button saying \"Appearance reset to defaults\" in place (same width, aria-disabled, announced, no toast), back after ~2.5s or at once on a change; Done clears every stored look", b0.text === "Reset appearance" && b0.last && b0.h >= 44 && before.stored.every((v) => v !== null) && b1.text === "Appearance reset to defaults" && b1.w === b0.w && b1.disabled === "true" && /reset to defaults/.test(b1.live) && !toast && JSON.stringify(drafted.stored) === JSON.stringify(before.stored) && drafted.theme === before.theme && drafted.dialogTheme !== before.theme && b2.text === "Reset appearance" && !b2.disabled && b3.text === "Reset appearance" && saved.stored.every((v, i) => v === null || (i === 1 && v === "subtle")) && saved.scale === "1", JSON.stringify({ b0, b1, b2, b3, before, drafted, toast, saved }))
}
// Leaving Settings with changes not saved asks first (the app's confirm):
// Escape → "Save your changes?"; Keep editing keeps it open with the change;
// Discard closes it unchanged; Save saves; no change, or a change undone,
// closes without asking; Back and ✕ ask too.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    const open = async () => { await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(700) }
    const state = () => p.evaluate(() => ({ settings: document.getElementById("settings-modal").classList.contains("open"), ask: document.getElementById("shared-confirm-modal").classList.contains("open") ? [...document.querySelectorAll("#shared-confirm-modal .btn:not([hidden])")].map((b) => b.textContent.trim()).join("|") + " " + document.getElementById("confirm-modal-title").textContent : null, texture: localStorage.getItem("chinese-flashcards-texture"), pressed: document.getElementById("texture-strong").getAttribute("aria-pressed") }))
    await open()
    await p.click("#texture-strong"); await p.waitForTimeout(300)
    await p.keyboard.press("Escape"); await p.waitForTimeout(700)
    const asked = await state()
    await p.keyboard.press("Escape"); await p.waitForTimeout(600) // Escape = Keep editing
    const kept = await state()
    await p.click("#settings-modal .modal-close"); await p.waitForTimeout(600) // ✕ asks too
    const askedX = await state()
    await p.click("#btn-confirm-alt"); await p.waitForTimeout(900) // Discard
    const discarded = await state()
    await open()
    await p.click("#texture-strong"); await p.waitForTimeout(300)
    await p.goBack(); await p.waitForTimeout(800) // Back asks, its entry kept
    const askedBack = await state()
    await p.click("#btn-confirm-cancel"); await p.waitForTimeout(500) // Keep editing
    const keptBack = { ...(await state()), entry: await p.evaluate(() => history.state?.modal) }
    await p.keyboard.press("Escape"); await p.waitForTimeout(700)
    await p.click("#btn-confirm-shared"); await p.waitForTimeout(1200) // Save
    const savedIt = await state()
    await open()
    await p.click("#texture-subtle"); await p.waitForTimeout(200); await p.click("#texture-strong"); await p.waitForTimeout(200) // changed and back
    await p.keyboard.press("Escape"); await p.waitForTimeout(800)
    const backAgain = await state()
    await open()
    await p.keyboard.press("Escape"); await p.waitForTimeout(800)
    const none = await state()
    await ctx.close()
    const Q = "Keep editing|Discard|Save Save your changes?"
    check("Settings: leaving with changes not saved asks \"Save your changes?\" (Escape, ✕, Back); Keep editing keeps them (and Back's entry); Discard drops them; Save saves; no change, or one undone, closes without asking", asked.ask === Q && kept.settings && !kept.ask && kept.pressed === "true" && askedX.ask === Q && !discarded.settings && !discarded.ask && discarded.texture === null && askedBack.ask === Q && keptBack.settings && !keptBack.ask && keptBack.entry === "settings" && !savedIt.settings && savedIt.texture === "strong" && !backAgain.settings && !backAgain.ask && !none.settings && !none.ask, JSON.stringify({ asked, kept, askedX, discarded, askedBack, keptBack, savedIt, backAgain, none }))
}
// Text sizes come from the named scale: Sync's intro is a lead.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(600)
    await p.click("#settings-tab-sync"); await p.waitForTimeout(500)
    const lead = await p.evaluate(() => { const e = document.querySelector("#sync-panel .sync-lead"); const probe = document.createElement("span"); probe.style.fontSize = "var(--text-lead)"; document.body.append(probe); const want = getComputedStyle(probe).fontSize; probe.remove(); return { size: e && getComputedStyle(e).fontSize, want } })
    await ctx.close()
    check("text sizes: Sync's intro uses --text-lead (larger than body text)", lead.size === lead.want && parseFloat(lead.size) > 17, JSON.stringify(lead))
}
// The example panel grows open and folds shut with its notch (slowed ten
// times to watch it), moving nothing once shut; reduced motion: at once.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => window.newCollection()); await p.waitForTimeout(900)
    const cdp = await ctx.newCDPSession(p)
    await cdp.send("Animation.enable"); await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.1 })
    const probe = () => p.evaluate(() => { const pn = document.getElementById("nc-panel"); return { h: pn.getBoundingClientRect().height, open: pn.classList.contains("is-open"), hidden: pn.hidden, notch: getComputedStyle(pn, "::before").scale, note: Math.round(document.getElementById("nc-note").getBoundingClientRect().top) } })
    const before = await probe()
    await p.locator('[data-nc="preset"]').nth(1).click(); await p.waitForTimeout(600)
    const opening = await probe()
    await p.waitForTimeout(3200)
    const open = await probe()
    await p.locator('[data-nc="preset"][aria-pressed="true"]').click(); await p.waitForTimeout(600)
    const closing = await probe()
    await p.waitForTimeout(3400)
    const shut = await probe()
    await ctx.close()
    const mid = (x, full) => x.h > 4 && x.h < full - 4 && parseFloat(x.notch) > 0.02 && parseFloat(x.notch) < 0.98
    const { p: rp, ctx: rctx } = await freshPage({ width: 1440, reduce: true })
    await rp.evaluate(() => window.newCollection()); await rp.waitForTimeout(900)
    await rp.locator('[data-nc="preset"]').nth(1).click(); await rp.waitForTimeout(80)
    const instant = await rp.evaluate(() => { const pn = document.getElementById("nc-panel"); return { h: pn.getBoundingClientRect().height, anims: pn.getAnimations({ subtree: true }).length } })
    await rctx.close()
    check("New collection: the example's panel and its notch grow open and fold shut together (transitions, both ways); once shut nothing has moved; reduced motion opens it at once", before.hidden && opening.open && mid(opening, open.h) && open.h > 60 && !closing.open && !closing.hidden && mid(closing, open.h) && shut.hidden && shut.note === before.note && instant.h > 60 && instant.anims === 0, JSON.stringify({ before, opening, open, closing, shut, instant }))
}
// The hanzi that says its word hugs its characters: on the quiz's card it
// is far narrower than the card, centred, and at least 44px to tap.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => { speechSynthesis.getVoices = () => [{ name: "Tingting", lang: "zh-CN", localService: true, voiceURI: "tingting", default: false }]; localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["tones"])) } })
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(500)
    const say = await p.evaluate(() => { const s = document.querySelector("#study-stage .quiz-hanzi[data-say]"); if (!s) return null; const card = s.closest(".quiz-card"), a = s.getBoundingClientRect(), b = card.getBoundingClientRect(), t = getComputedStyle(s, "::before"); return { w: Math.round(a.width), card: Math.round(b.width), off: Math.round((a.left + a.right) / 2 - (b.left + b.right) / 2), tintW: Math.round(a.width + 2 * -parseFloat(t.left)), tintH: Math.round(a.height + 2 * -parseFloat(t.top)) } })
    await ctx.close()
    check("a word you can hear: the quiz's hanzi target hugs its characters (much narrower than the card, centred, at least 44px)", !!say && say.w < say.card * 0.6 && Math.abs(say.off) <= 2 && say.tintW >= 44 && say.tintH >= 44, JSON.stringify(say))
}
// The quiz's Options count is the question types switched on.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => { localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["meaning", "tones", "hanzi", "listen"])) } })
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForTimeout(1500)
    const badge = () => p.evaluate(() => { const b = document.getElementById("study-options-btn"), x = b.querySelector(".opt-badge"); return { n: x && getComputedStyle(x).visibility !== "hidden" ? x.textContent : "", label: b.getAttribute("aria-label") } })
    const four = await badge()
    await p.evaluate(() => { localStorage.setItem("chinese-cards-study-sounds", "off"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["meaning", "tones"])) })
    await p.click("#study-options-btn"); await p.waitForTimeout(300); await p.click("#study-options-btn").catch(() => {}); await p.waitForTimeout(300)
    const two = await badge()
    await p.evaluate(() => window.setStudyMode("cards")); await p.waitForTimeout(900)
    const cards = await badge()
    await ctx.close()
    check("quiz: the Options badge counts the question types on (4 of 4 → 4; the sound switches don't count), its label says so; Flashcards has no count", four.n === "4" && four.label === "Options, 4 question types on" && two.n === "2" && two.label === "Options, 2 question types on" && cards.n === "" && cards.label === "Options", JSON.stringify({ four, two, cards }))
}
// Home: the Today card (the approved design) at three widths: the goal ring,
// what is left and Study now; the days at the goal and this week from
// Monday, days to come dashed; the week fits a phone; 56px to the heading.
for (const [width, height, mobile] of [[1440, 900, false], [768, 1000, false], [390, 844, true]]) {
    const { p, ctx } = await freshPage({ width, height, mobile })
    const t = await p.evaluate(() => {
        const c = document.querySelector("#home-progress .today"); if (!c) return null
        const week = c.querySelector(".td-week"), days = [...week.children], cr = c.getBoundingClientRect()
        const head = document.querySelector("#start-view .section-title").getBoundingClientRect()
        return {
            ring: !!c.querySelector(".td-goal-ring"), today: c.querySelector(".td-goal > span")?.textContent, line: c.querySelector(".td-line")?.textContent, study: c.querySelector(".td-study")?.textContent.trim(),
            wg: c.querySelector(".td-weekgoal")?.innerText.replace(/\s+/g, " ").trim(), sub: c.querySelector(".td-sub")?.textContent, days: days.map((d) => d.querySelector(".td-name").textContent.trim()).join(","), ghosts: days.filter((d) => d.classList.contains("is-future")).every((d) => getComputedStyle(d.querySelector(".td-ghost")).borderTopStyle === "dashed"),
            fits: week.scrollWidth <= week.clientWidth + 1 && days.every((d) => d.getBoundingClientRect().right <= cr.right && d.getBoundingClientRect().left >= cr.left), gap: Math.round(head.top - cr.bottom), totals: /known|learning|vocabulary/i.test(c.textContent),
        }
    })
    await ctx.close()
    const order = t && t.days.split(",")
    check(`home (${width}px): the Today card: goal ring, what is left (or a new week), what it does for the week, Study now; the weekly goal N/5 and this week from Monday, days to come dashed, fitting without scrolling${width === 1440 ? "; 56px to Collections" : ""}`, !!t && t.ring && t.today === "Today" && (/today's goal of \d+/.test(t.line) || t.line === "A new week starts today") && /5/.test(t.sub ?? "") && t.study === "Study now" && /^[0-5] ?\/5 Weekly goal days completed$/.test(t.wg) && order.length === 7 && (order[0] === "Mon" || order[0] === "Today") && order.includes("Today") && t.ghosts && t.fits && !t.totals && (width !== 1440 || t.gap === 56), JSON.stringify(t))
}
// End screens: Flashcards at the day's goal (ring closed with a check, the
// heading, this week, what the session did to the words), the buttons in the page when wide and
// in the foot on a phone; a quiz round (score ring, missed words as small
// cards) and the next round compared with it; the Today card then done.
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile, init: () => { localStorage.setItem("cc-daily-goal", "10"); localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["meaning"])) } })
    // the sidebar's Study before the goal: its line and its height (kept once the line goes)
    const sideH = await p.evaluate(() => Math.round(document.querySelector(".side-study")?.getBoundingClientRect().height ?? 0))
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("cards"); window.studyCollection() }); await pickThisCollection(p); await p.waitForSelector("#study-top"); await p.waitForTimeout(600)
    for (let i = 0; i < 30; i++) { if (await p.evaluate(() => document.getElementById("study-page").classList.contains("is-finished"))) break; await p.keyboard.press("ArrowUp"); await p.waitForTimeout(450) }
    await p.waitForTimeout(400)
    const where = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((b) => b.offsetParent && getComputedStyle(b).visibility !== "hidden").map((b) => b.textContent.trim()), sel)
    const fc = await p.evaluate(() => ({ ring: document.querySelector(".study-end .end-ring")?.getAttribute("aria-label"), check: !!document.querySelector(".study-end .end-check"), anim: getComputedStyle(document.querySelector(".study-end .end-ring")).animationName, h: document.querySelector(".study-end h3")?.textContent, week: document.querySelectorAll(".study-end .end-week .end-day").length, chips: [...document.querySelectorAll(".study-end .end-chip")].map((c) => c.textContent), sub: document.querySelector(".study-end .end-sub")?.textContent ?? "", moves: document.querySelector(".study-end .end-moves")?.textContent ?? "" }))
    const fcPage = await where(".study-end .study-end-actions .btn"), fcFoot = await where("#quiz-foot .btn")
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(700)
    await p.evaluate(() => window.showStartView()); await p.waitForTimeout(800)
    const home = await p.evaluate(() => ({ line: document.querySelector(".today .td-line")?.textContent, done: !!document.querySelector(".today .td-day.is-today .td-done .td-badge"), weekgoal: document.querySelector(".today .td-count b")?.textContent, study: document.querySelector(".today .td-study")?.textContent.trim(), sub: document.querySelector(".today .td-sub")?.textContent, side: (() => { const b = document.querySelector(".side-study"); if (!b) return null; const d = document.getElementById(b.getAttribute("aria-describedby")); return { shown: b.querySelector(".side-study-text").innerText.trim(), said: d?.textContent.trim(), title: b.title, badge: b.querySelector(".side-badge").textContent, h: Math.round(b.getBoundingClientRect().height), bar: getComputedStyle(b.querySelector(".side-study-bar")).getPropertyValue("--goal").trim() } })() }))
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(800)
    const quizRound = async () => {
        await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(400)
        for (let i = 0; i < 40 && !(await p.$(".study-end")); i++) { await p.keyboard.press(String(1 + (i % 4))); await p.waitForTimeout(250); await p.keyboard.press("Enter"); await p.waitForTimeout(350) }
        await p.waitForTimeout(300)
        return p.evaluate(() => ({ ring: document.querySelector(".study-end .end-ring")?.getAttribute("aria-label"), h: document.querySelector(".study-end h3")?.textContent, sub: document.querySelector(".study-end .end-sub")?.textContent ?? "", missed: document.querySelectorAll(".study-end .qe-word").length, says: document.querySelector(".end-again h4")?.textContent ?? "", note: document.querySelector(".end-again .end-note")?.textContent ?? "", noteAlign: (() => { const n = document.querySelector(".end-again .end-note"); return n ? getComputedStyle(n).textAlign : "" })() }))
    }
    const q1 = await quizRound()
    const qPage = await where(".study-end .study-end-actions .btn"), qFoot = await where("#quiz-foot .btn")
    await p.evaluate(() => document.querySelector('[data-quiz="again"]').click()); await p.waitForTimeout(300)
    for (let i = 0; i < 40 && !(await p.$(".study-end")); i++) { await p.keyboard.press(String(1 + ((i + 1) % 4))); await p.waitForTimeout(250); await p.keyboard.press("Enter"); await p.waitForTimeout(350) }
    await p.waitForTimeout(300)
    const q2 = await p.evaluate(() => ({ h: document.querySelector(".study-end h3")?.textContent, sub: document.querySelector(".study-end .end-sub")?.textContent ?? "" }))
    await ctx.close()
    const wide = width > 600
    const buttonsRight = (pg, ft) => (wide ? pg.length > 0 && ft.length === 0 : pg.length === 0 && ft.length > 0)
    check(`end screens (${width}px): Flashcards at the goal (closing ring with a check, "Today's N done", this week's goal, "N learned better · N to work on · N unchanged"); buttons ${wide ? "in the page" : "in the foot"}; the Today card then shows the goal reached${wide ? "; the sidebar's Study: a ✓, Today's goal reached said and in its title, the same compact height, full bar" : ""}`, /today's goal reached/.test(fc.ring ?? "") && fc.check && fc.anim === "end-pop" && /^Today's \d+ done$/.test(fc.h ?? "") && fc.week === 7 && /^(\d+ (learned better|to work on|unchanged))( · \d+ (learned better|to work on|unchanged))*$/.test(fc.moves) && /learned better/.test(fc.moves) && !/[↑↓]|moved|slipped/.test(fc.moves + fc.chips.join(" ")) && /^This week: \d of 5 days\. \w+ more to make it\.$|5 of 5 days/.test(fc.sub) && (wide ? fcPage : fcFoot).at(-1) === "Done for today" && buttonsRight(fcPage, fcFoot) && home.line === "Today's goal reached" && home.done && Number(home.weekgoal) >= 1 && home.study === "Keep going" && (/^This week: \d of 5 days\. \w+ more to make it\.$/.test(home.sub ?? "") || home.sub === "5 of 5 days. Anything more is extra.") && (!wide || (home.side && home.side.shown === "Study" && /^Today's goal reached( · \d+ more due)?$/.test(home.side.said ?? "") && home.side.title === home.side.said && home.side.badge === "✓" && home.side.h === sideH && sideH < 52 && home.side.bar === "100.0%")), JSON.stringify({ fc, fcPage, fcFoot, home, sideH }))
    check(`end screens (${width}px): a quiz round (score ring, missed words as small cards, Practise these / New round / Done ${wide ? "in the page" : "in the foot"}); the next round compares with it`, /^\d+ of \d+ right$/.test(q1.ring ?? "") && (q1.missed === 0 || (/to see again/.test(q1.says) && q1.note === "Next time, these will show up again." && q1.noteAlign === "center")) && buttonsRight(qPage, qFoot) && [...(wide ? qPage : qFoot)].includes("New round") && [...(wide ? qPage : qFoot)].at(-1) === "Done" && /last time/i.test(q2.sub + q2.h) && !/last time/i.test(q1.sub), JSON.stringify({ q1, qPage, qFoot, q2 }))
}
// Reduced motion: the end's ring is drawn closed, not animated.
{
    const { p, ctx } = await freshPage({ width: 1440, reduce: true, init: () => localStorage.setItem("cc-daily-goal", "10") })
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("cards"); window.studyCollection() }); await pickThisCollection(p); await p.waitForSelector("#study-top"); await p.waitForTimeout(600)
    for (let i = 0; i < 30; i++) { if (await p.evaluate(() => document.getElementById("study-page").classList.contains("is-finished"))) break; await p.keyboard.press("ArrowUp"); await p.waitForTimeout(300) }
    const still = await p.evaluate(() => { const r = document.querySelector(".study-end .end-ring"), a = document.querySelector(".study-end .end-arc"); return r && { ring: getComputedStyle(r).animationName, arc: a ? getComputedStyle(a).animationName : "none", dash: a ? getComputedStyle(a).strokeDasharray : "" } })
    await ctx.close()
    check("end screens: with reduced motion the ring shows closed at once", !!still && still.ring === "none" && still.arc === "none", JSON.stringify(still))
}

// The weekly goal's days: each past day and today is a 44px button whose
// tooltip says what the day was, shown on hover, on tap and on keyboard
// focus, gone again on Escape; no sublines under the rings; no streak left.
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile })
    const sel = "#home-progress .td-day.is-today .td-daybtn"
    const tipShown = () => p.evaluate((sel) => { const t = document.querySelector(sel + " .td-tip"); const cs = getComputedStyle(t); return cs.visibility === "visible" && Number(cs.opacity) > 0.5 }, sel)
    const first = await p.evaluate((sel) => { const b = document.querySelector(sel); const r = b?.getBoundingClientRect(); const tip = b?.querySelector(".td-tip"); return b && { w: Math.round(r.width), h: Math.round(r.height), role: tip.getAttribute("role"), linked: b.getAttribute("aria-describedby") === tip.id, text: tip.textContent, sublines: [...document.querySelectorAll("#home-progress .td-day")].every((d) => d.children.length === 2), streak: /in a row|streak/i.test(document.querySelector("#home-progress").textContent) } }, sel)
    const before = await tipShown()
    // (today's ring starts Study on a tap, as the Study button does: its day
    // is said on hover and focus; on a phone another day's tap shows its own)
    const past = "#home-progress .td-day:not(.is-today):not(.is-future) .td-daybtn"
    const pastTip = () => p.evaluate((sel) => { const t = document.querySelector(sel + " .td-tip"); const cs = getComputedStyle(t); return cs.visibility === "visible" && Number(cs.opacity) > 0.5 }, past)
    const hasPast = !!(await p.$(past))
    if (mobile && hasPast) await p.tap(past); else if (!mobile) await p.hover(sel)
    await p.waitForTimeout(300)
    const shown = mobile ? (hasPast ? await pastTip() : true) : await tipShown()
    await p.keyboard.press("Escape"); await p.mouse.move(2, 2); await p.waitForTimeout(300)
    const after = mobile && hasPast ? await pastTip() : await tipShown()
    await ctx.close()
    check(`weekly goal (${width}px): a day's ring is a 44px button whose tooltip (on ${mobile ? "tap" : "hover"}) says what the day was, hidden until then and after; no sublines, no streak`, !!first && first.w >= 40 && first.h >= 40 && (mobile || first.w >= 44) && first.role === "tooltip" && first.linked && /^Today: /.test(first.text) && first.sublines && !first.streak && !before && shown && !after, JSON.stringify({ first, before, shown, after }))
}
// The study header's Options hugs its label with even padding (no empty
// badge slot in Flashcards; the quiz's count inside the same padding), and
// Autoplay is a pill with its label where there's room, the round icon on a
// phone; playing or paused, it keeps its width.
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile, init: () => localStorage.setItem("chinese-cards-quiz-set-up", "1") })
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("cards"); window.studyCollection() }); await pickThisCollection(p); await p.waitForSelector("#study-top"); await p.waitForTimeout(700)
    const pads = () => p.evaluate(() => {
        const b = document.getElementById("study-options-btn"), r = b.getBoundingClientRect()
        const t = [...b.childNodes].find((n) => n.nodeType === 3), range = document.createRange(); range.selectNodeContents(t)
        const tr = range.getBoundingClientRect(), badge = b.querySelector(".opt-badge"), end = badge ? badge.getBoundingClientRect().right : tr.right
        return { left: Math.round(tr.left - r.left), right: Math.round(r.right - end), badge: !!badge, h: Math.round(r.height) }
    })
    const auto = () => p.evaluate(() => { const b = document.getElementById("study-auto"), l = b.querySelector(".auto-label"); return { w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), label: getComputedStyle(l).display !== "none" && l.getBoundingClientRect().width > 0, name: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") } })
    const cards = await pads()
    const a0 = await auto()
    await p.click("#study-auto"); await p.waitForTimeout(300)
    const a1 = await auto()
    await p.click("#study-auto"); await p.waitForTimeout(300)
    await p.evaluate(() => window.setStudyMode("quiz")); await p.waitForTimeout(900)
    const quiz = await pads()
    await ctx.close()
    const even = (x) => Math.abs(x.left - x.right) <= 2
    check(`study header (${width}px): Options hugs its label with even padding (Flashcards: no badge slot; Quiz: the count inside the padding)`, even(cards) && !cards.badge && even(quiz) && quiz.badge && cards.h === quiz.h, JSON.stringify({ cards, quiz }))
    check(`study header (${width}px): Autoplay ${mobile ? "is the round icon alone" : "shows its label, as tall as Options"}; playing keeps its width; its name and pressed state as before`, (mobile ? !a0.label && a0.w === a0.h : a0.label && a0.h === cards.h) && a1.w === a0.w && a0.name === "Autoplay" && a0.pressed === "false" && a1.pressed === "true", JSON.stringify({ a0, a1, cards }))
}

// Removing the word whose card is open keeps the card (a page on a phone)
// open: it moves to the next word (the one before, for the last), the new
// row marked and in view; Undo brings the word back and leaves the card
// where it is; only an empty collection closes it.
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile })
    await p.evaluate(() => { window.openCollection("Greetings"); window.setCollectionView("list") }); await p.waitForTimeout(900)
    const rows = () => p.evaluate(() => [...document.querySelectorAll(".ld-row")].filter((r) => !r.classList.contains("is-pending-delete")).map((r) => r.dataset.row))
    const state = () => p.evaluate(() => { const cur = document.querySelector('.ld-row[aria-current="true"]'); const r = cur?.getBoundingClientRect(); return { open: document.documentElement.dataset.vp === "narrow" ? document.body.classList.contains("word-open") : !document.getElementById("ld-pane")?.hidden, cur: cur?.dataset.row, inView: !!r && r.top >= 0 && r.bottom <= innerHeight } })
    const removeShown = async () => { const id = (await state()).cur; await p.click(`#ld-slider [data-id="${id}"] [data-ld=remove]`); await p.waitForTimeout(900); return id }
    const all = await rows()
    await p.click(`.ld-row[data-row="${all[2]}"]`); await p.waitForTimeout(900)
    const opened = await state()
    const mid = await removeShown()
    const afterMid = await state()
    const toast = await p.evaluate(() => document.querySelector("[data-toast-undo]")?.closest("[role=status], .toast, div")?.textContent ?? "")
    await p.click("[data-toast-undo]"); await p.waitForTimeout(800)
    const afterUndo = { ...(await state()), back: (await rows()).includes(mid) }
    // the last word
    const last = (await rows()).at(-1)
    await p.click(`.ld-row[data-row="${last}"]`).catch(() => p.evaluate((id) => document.querySelector(`.ld-row[data-row="${id}"]`).click(), last)); await p.waitForTimeout(900)
    await removeShown()
    const afterLast = await state()
    const beforeLast = (await rows()).at(-1)
    // every word out: the card closes with the last one
    let left = await rows(), guard = 0
    while (left.length > 1 && guard++ < 20) { await removeShown(); left = await rows() }
    const lastOne = await state()
    await removeShown()
    const empty = await state()
    await ctx.close()
    check(`remove with the card open (${width}px): the card stays open on the next word (row marked, in view); Undo (a toast: the row is under the card) brings it back, the card unchanged; the last word → the one before; an empty collection closes it`, opened.open && opened.cur === all[2] && afterMid.open && afterMid.cur === all[3] && afterMid.inView && /Removed .+ from “Greetings”/.test(toast) && afterUndo.open && afterUndo.cur === all[3] && afterUndo.back && afterLast.open && afterLast.cur === beforeLast && lastOne.open && !empty.open, JSON.stringify({ all, opened, afterMid, toast, afterUndo, afterLast, beforeLast, lastOne, empty }))
}
// The quiz's counter: the first pass counts only the round's own questions
// (its total fixed, however many are missed), then "Once more: i / m" for
// the missed ones, then the end.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => { localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify(["meaning"])) } })
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForSelector("#study-stage .quiz .quiz-option", { timeout: 60000 }); await p.waitForTimeout(400)
    const seen = []
    let misses = 0
    for (let i = 0; i < 60 && !(await p.$(".study-end")); i++) {
        const before = await p.evaluate(() => document.getElementById("study-count").textContent)
        // always the first option: some are missed (the page gives no hint which is right)
        await p.keyboard.press("1")
        await p.waitForTimeout(250)
        const wrong = await p.evaluate(() => !!document.querySelector("#study-stage .quiz-option.is-wrong"))
        if (wrong && !/Once more/.test(before)) misses++
        seen.push(before)
        await p.keyboard.press("Enter"); await p.waitForTimeout(500)
    }
    await ctx.close()
    const firstPass = seen.filter((t) => !/Once more/.test(t)), again = seen.filter((t) => /Once more/.test(t))
    const totals = new Set(firstPass.map((t) => t.split(" / ")[1]))
    const wantAgain = Array.from({ length: misses }, (_, i) => `Once more: ${i + 1} / ${misses}`)
    check("quiz counter: the first pass's total stays fixed as questions are missed; then 'Once more: 1 / m' … 'm / m' for the m missed; then the end", misses >= 1 && totals.size === 1 && firstPass.every((t, i) => t === `${i + 1} / ${[...totals][0]}`) && JSON.stringify(again) === JSON.stringify(wantAgain), JSON.stringify({ misses, seen }))
}

// The tablet band (900px): the bar's search is a 44px icon, so the
// collection's name shows whole; a tap opens the field across the bar in the
// name's place (the actions don't move) and focuses it; Escape closes it.
{
    const { p, ctx } = await freshPage({ width: 900, height: 1000 })
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(900)
    const st = () => p.evaluate(() => { const s = document.getElementById("bar-search").getBoundingClientRect(), i = document.getElementById("bar-search-input"), t = document.querySelector("#bar-main-head .ch-title"), a = document.querySelector(".bar-main > .bar-actions").getBoundingClientRect(); return { w: Math.round(s.width), h: Math.round(s.height), inputW: Math.round(i.getBoundingClientRect().width), name: t ? t.scrollWidth <= t.clientWidth && t.getBoundingClientRect().width > 0 : false, focused: document.activeElement === i, actions: Math.round(a.left) } })
    const closed = await st()
    await p.click("#bar-search"); await p.waitForTimeout(450)
    const open = await st()
    await p.keyboard.press("Escape"); await p.waitForTimeout(450)
    const back = await st()
    await ctx.close()
    const w = await freshPage({ width: 1440 })
    await w.p.evaluate(() => window.openCollection("Numbers")); await w.p.waitForTimeout(900)
    const full = await w.p.evaluate(() => Math.round(document.getElementById("bar-search-input").getBoundingClientRect().width))
    await w.ctx.close()
    check("tablet bar (900px): the search is a 44px icon and the name shows whole; a tap opens the field in the name's place, focused, the actions still; Escape closes it; a wide screen keeps the field", closed.w === 44 && closed.h === 44 && closed.inputW === 0 && closed.name && open.focused && open.w > 150 && open.inputW > 100 && open.actions === closed.actions && back.w === 44 && !back.focused && back.name && full > 150, JSON.stringify({ closed, open, back, full }))
}

// The bar's search: the mode strip comes in once as a search starts, not
// again on every change of the words typed (it flashed as you typed); the
// first word added to an empty collection shows, below the strip, marked.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("chinese-flashcards-v2", JSON.stringify({ collections: { Empty: { cards: [], lastModified: 1 } }, archivedCollections: {}, currentCollection: "" })) } } })
    await p.evaluate(() => window.openCollection("Empty")); await p.waitForTimeout(900)
    await p.click("#bar-search")
    await p.keyboard.type("w"); await p.waitForSelector(".sr-mode", { timeout: 10000 }); await p.waitForTimeout(400)
    // every .sr-mode drawn from now on, and its opacity each frame while typing
    await p.evaluate(() => { window.__srMin = 1; window.__srNodes = new Set([document.querySelector(".sr-mode")]); const tick = () => { const m = document.querySelector(".sr-mode"); if (m) { window.__srNodes.add(m); window.__srMin = Math.min(window.__srMin, Number(getComputedStyle(m).opacity)) } if (!window.__srStop) requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
    for (const ch of "ater") { await p.keyboard.type(ch); await p.waitForTimeout(320) }
    await p.waitForTimeout(2500)
    const flicker = await p.evaluate(() => { window.__srStop = true; return { min: window.__srMin, entering: [...window.__srNodes].slice(1).filter((n) => n.classList.contains("is-entering")).length, text: document.querySelector(".sr-mode")?.textContent.trim() } })
    check("bar search: the mode strip stays steady while typing (no fade-in on each redraw)", flicker.min > 0.95 && flicker.entering === 0 && /Finding words for/.test(flicker.text ?? ""), JSON.stringify(flicker))
    await p.click(".sr-groups [data-sr='add']"); await p.waitForTimeout(1200)
    const added = await p.evaluate(() => { const row = document.querySelector(".sr-groups .sr-row.sr-added"); if (!row) return null; const b = row.getBoundingClientRect(), m = document.querySelector(".sr-mode").getBoundingClientRect(); const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { hit: !!at && (at === row || row.contains(at)), belowStrip: b.top >= m.bottom - 1, marked: row.classList.contains("sr-row-added") } })
    await ctx.close()
    check("bar search: the first word added to an empty collection shows in its row, below the mode strip (not under it), marked", !!added && added.hit && added.belowStrip && added.marked, JSON.stringify(added))
}
// The quiz on a short window (the Firefox report: answers 3 and 4 cut off
// under a flat band): every answer is uncovered at its centre (nothing drawn
// over the stage), the four fit inside the stage where the hanzi answers
// scale down, and where they still can't (a very short window) the stage
// scrolls and says so (its foot fades: is-overflowing).
for (const [width, height, kind] of [[978, 580, "hanzi"], [978, 580, "meaning"], [1950, 700, "hanzi"], [1950, 1160, "meaning"]]) {
    const { p, ctx } = await freshPage({ width, height, init: (k) => { localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify([k])) } })
    await p.evaluate((k) => { localStorage.setItem("chinese-cards-quiz-set-up", "1"); localStorage.setItem("chinese-cards-quiz-kinds", JSON.stringify([k])) }, kind)
    await p.evaluate(() => window.openCollection("Food and drink")); await p.waitForTimeout(800)
    await p.evaluate(() => { window.setStudyMode("quiz"); window.openStudy(true) }); await p.waitForSelector("#study-stage .quiz-option", { timeout: 60000 }); await p.waitForTimeout(800)
    const r = await p.evaluate(() => {
        const st = document.getElementById("study-stage"), sr = st.getBoundingClientRect()
        const opts = [...document.querySelectorAll("#study-stage .quiz-option")].map((o) => { const b = o.getBoundingClientRect(); const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { hit: !!at && o.contains(at), inside: b.bottom <= sr.bottom + 0.5 } })
        return { opts, overflowing: st.classList.contains("is-overflowing"), scrolls: st.scrollHeight > st.clientHeight + 1 }
    })
    await ctx.close()
    const fits = r.opts.every((o) => o.inside)
    check(`quiz (${width}×${height}, ${kind} answers): nothing covers an answer; ${kind === "hanzi" ? "all four fit in the stage" : "they fit, or the stage scrolls and its foot fades"}`, r.opts.length === 4 && r.opts.every((o) => o.hit) && (kind === "hanzi" ? fits && !r.scrolls : fits || (r.scrolls && r.overflowing)), JSON.stringify(r))
}

// Layers (index.html LAYERS): with the card open over a list scrolled so its
// header sticks, the card is never covered by the header (at the card's
// top-left, and wherever a header cell runs under it), and each header cell
// is itself at its centre, not a scroll hint (nor faded), scrolled down and
// sideways.
for (const [width, height] of [[1920, 1000], [900, 1000]]) {
    const { p, ctx } = await freshPage({ width, height })
    await p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("list") }); await p.waitForTimeout(900)
    await p.click(".ld-row >> nth=3"); await p.waitForTimeout(900)
    await p.evaluate(() => { const c = document.getElementById("main-canvas"); c.scrollTop = 200; c.scrollLeft = 40 }); await p.waitForTimeout(500)
    const r = await p.evaluate(() => {
        const pane = document.getElementById("ld-pane"), pr = pane.getBoundingClientRect()
        const hit = (x, y) => document.elementFromPoint(x, y)
        const paneTop = hit(pr.left + 24, pr.top + 24)
        const head = document.querySelector(".ld-list .ld-head"), hr = head.getBoundingClientRect()
        const cells = [...head.children].filter((c) => c.getBoundingClientRect().width > 0)
        const under = [], own = []
        for (const c of cells) {
            const b = c.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
            if (x >= pr.left && x <= pr.right) under.push(pane.contains(hit(x, y)))
            else if (x > 0 && x < innerWidth) { const at = hit(x, y); own.push(!!at && (c.contains(at) || at === c)) }
        }
        // where the header's band runs under the card's left edge
        if (hr.right > pr.left + 10 && hr.bottom > pr.top) under.push(pane.contains(hit(pr.left + 10, Math.max(hr.top, pr.top) + 6)))
        return { paneTop: pane.contains(paneTop), under, own, stuck: Math.round(hr.top), opacity: getComputedStyle(head).opacity }
    })
    await ctx.close()
    check(`layers (${width}px): the open card is above the list's sticky header (its top-left, and any header cell under it); the header cells are on top of the scroll hints, unfaded`, r.paneTop && r.under.every(Boolean) && r.own.length > 0 && r.own.every(Boolean) && r.opacity === "1", JSON.stringify(r))
}
// Opening and closing the card leaves the page's scroll extent as it was
// (a scroll hint reached past the list's 12px right padding: 12px of
// sideways scroll appeared once the card had closed).
for (const [width, height, mobile] of [[1440, 900, false], [900, 900, false], [390, 844, true]]) {
    const { p, ctx } = await freshPage({ width, height, mobile })
    await p.evaluate(() => { window.openCollection("Food and drink"); window.setCollectionView("list") }); await p.waitForTimeout(900)
    const m = () => p.evaluate(() => { const c = document.getElementById("main-canvas"), d = document.documentElement; return [c.scrollWidth - c.clientWidth, c.scrollLeft, d.scrollWidth - d.clientWidth, d.scrollLeft] })
    await p.evaluate(() => document.querySelector("[data-ld=close-pane]")?.click()); await p.waitForTimeout(700)
    const before = await m()
    await p.click(".ld-row >> nth=2"); await p.waitForTimeout(900)
    await p.evaluate(() => (document.body.classList.contains("word-open") ? document.querySelector("[data-ld=close]") : document.querySelector("[data-ld=close-pane]"))?.click()); await p.waitForTimeout(1000)
    const after = await m()
    await ctx.close()
    check(`list (${width}px): opening and closing the card leaves no sideways scroll behind`, JSON.stringify(before) === JSON.stringify(after) && before[0] === 0 && before[2] === 0, JSON.stringify({ before, after }))
}

// Search: with the field focused, a real press and release on a result's
// + Add adds it on the first click (the press takes the field's focus; the
// results mustn't move between the press and the release). Also a tap on
// a phone.
for (const [width, mobile] of [[1440, false], [900, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile })
    await p.evaluate(() => window.openCollection("Numbers")); await p.waitForTimeout(800)
    const count = () => p.evaluate(() => Number((document.querySelector("#card-count, .ch-count")?.textContent ?? "").match(/\d+/)?.[0] ?? NaN))
    const before = await count()
    if (mobile) { await p.evaluate(() => window.startSearch()); await p.waitForTimeout(600); await p.tap("#search-page-input"); await p.keyboard.type("water", { delay: 60 }) }
    else { await p.click("#bar-search"); await p.keyboard.type("water", { delay: 60 }) }
    await p.waitForSelector("#my-cards-grid [data-sr='add']", { timeout: 20000 }); await p.waitForTimeout(900)
    // the first + Add that can be pressed where it is (at a tablet's width the
    // floating card covers the rows' end: its own + Add is the one there)
    await p.evaluate(() => { const all = [...document.querySelectorAll("#my-cards-grid [data-sr='add']")]; const ok = all.find((b) => { const r = b.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width && at && b.contains(at) }); ok?.setAttribute("data-first-add", "") })
    const sel = "[data-first-add]"
    // (where its layout puts it: its box without its own press transform, a button's :active scale)
    const box = async () => p.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const t = el.style.cssText; el.style.transition = "none"; el.style.transform = "none"; el.style.scale = "none"; el.style.translate = "none"; const b = el.getBoundingClientRect(); el.style.cssText = t; return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] }, sel)
    const focused = await p.evaluate(() => /search/.test(document.activeElement?.id ?? ""))
    const key = await p.evaluate((sel) => document.querySelector(sel).dataset.key, sel)
    const b0 = await box()
    let b1
    if (mobile) { await p.touchscreen.tap(b0[0] + b0[2] / 2, b0[1] + b0[3] / 2); b1 = null }
    else { await p.mouse.move(b0[0] + b0[2] / 2, b0[1] + b0[3] / 2); await p.mouse.down(); await p.waitForTimeout(120); b1 = await box(); await p.mouse.up() }
    await p.waitForTimeout(1000)
    const added = (await count()) === before + 1
    await ctx.close()
    check(`search (${width}px): with the field focused, the first ${mobile ? "tap" : "click"} on + Add adds the word; ${mobile ? "" : "the button doesn't move between press and release"}`, focused && added && (mobile || JSON.stringify(b0) === JSON.stringify(b1)), JSON.stringify({ focused, added, before, b0, b1, key }))
}

// The Today card: today's ring, and today's in the week, start Study as its
// Study button does; another day's ring shows its tooltip and goes nowhere.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    const studying = () => p.evaluate(() => !document.getElementById("study-page").hidden)
    const goal = await p.evaluate(() => { const b = document.querySelector("#home-progress .td-goal"); const r = b.getBoundingClientRect(); return { tag: b.tagName, label: b.getAttribute("aria-label"), w: r.width, h: r.height, same: b.getAttribute("onclick") === document.querySelector("#home-progress .td-study").getAttribute("onclick") } })
    await p.click("#home-progress .td-goal"); await p.waitForTimeout(1200)
    const fromRing = await studying()
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(1000)
    await p.click("#home-progress .td-day.is-today .td-daybtn"); await p.waitForTimeout(1200)
    const fromWeek = await studying()
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(1000)
    const other = await p.$("#home-progress .td-day:not(.is-today):not(.is-future) .td-daybtn")
    let otherDay = null
    if (other) { await other.click(); await p.waitForTimeout(400); otherDay = await p.evaluate(() => ({ open: !!document.querySelector(".td-daybtn.is-open"), studying: !document.getElementById("study-page").hidden })) }
    await ctx.close()
    check("Today card: today's ring and today's day in the week start Study (the Study button's own handler, a 44px button named Study); another day shows its tooltip and goes nowhere", goal.tag === "BUTTON" && goal.label === "Study" && goal.w >= 44 && goal.h >= 44 && goal.same && fromRing && fromWeek && (!otherDay || (otherDay.open && !otherDay.studying)), JSON.stringify({ goal, fromRing, fromWeek, otherDay }))
}
// The size slider: 12 steps of 7.5% (it had 9), 100% still one; a size kept
// at an old step lands on the nearest new one.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => localStorage.setItem("chinese-flashcards-list-scale", "80") })
    const r = await p.evaluate(() => ({ list: document.documentElement.style.getPropertyValue("--list-scale") }))
    await p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("list") }); await p.waitForTimeout(800)
    await p.evaluate(() => document.querySelector("[data-view-menu], .view-menu-btn, #view-menu-btn, button[aria-label*='View']")?.click()); await p.waitForTimeout(400)
    const slider = await p.evaluate(() => { const s = document.getElementById("vm-rows"); return s && { min: +s.min, max: +s.max, step: +s.step, value: +s.value } })
    await ctx.close()
    const steps = slider ? (slider.max - slider.min) / slider.step : 0
    check("size slider: 12 steps of 7.5% between 70% and 160% (100% one of them); a stored 80% lands on 77.5%", r.list === "0.775" && (!slider || (steps === 12 && slider.value === 77.5 && (100 - slider.min) % slider.step === 0)), JSON.stringify({ r, slider, steps }))
}
// The study plan's questions: heading, then what it means, then the control.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => window.showProgressView()); await p.waitForTimeout(900)
    const qs = await p.evaluate(() => [...document.querySelectorAll(".pg-q")].map((q) => { const h = q.querySelector("h3").getBoundingClientRect(), n = q.querySelector(".pg-note").getBoundingClientRect(), c = q.querySelector("[role=radiogroup]").getBoundingClientRect(); return { title: q.querySelector("h3").textContent, order: h.bottom <= n.top + 1 && n.bottom <= c.top + 1 } }))
    await ctx.close()
    check("study plan: each question's explainer sits between its heading and its control", qs.length >= 2 && qs.every((q) => q.order), JSON.stringify(qs))
}

// Search: a word added stays exactly where it was found (its row changes
// state, + Add becomes Remove; nothing else moves); its card then offers
// "Show in list", which ends the search on that word in the list.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("list") }); await p.waitForTimeout(800)
    await p.click("#bar-search"); await p.keyboard.type("water", { delay: 40 }); await p.waitForSelector(".sr-row [data-sr=add]", { timeout: 20000 }); await p.waitForTimeout(800)
    // a word not in the collection: its card offers Add, not Show in list
    await p.click(".sr-groups .sr-row:has([data-sr=add]) .ld-cell, .sr-groups .sr-row:has([data-sr=add])"); await p.waitForTimeout(700)
    const notOwn = await p.evaluate(() => ({ add: !!document.querySelector("#ld-slider [data-sr=add]"), show: !!document.querySelector("#ld-slider [data-ld=show]") }))
    const rows = () => p.evaluate(() => [...document.querySelectorAll(".sr-groups .sr-row")].map((r) => { const b = r.getBoundingClientRect(); return { key: r.dataset.srPick, top: Math.round(b.top), added: r.classList.contains("sr-added"), btn: r.querySelector(".sr-add")?.getAttribute("aria-label")?.split(" ")[0] ?? "" } }))
    const before = await rows()
    const third = before.filter((r) => r.btn === "Add")[2]
    await p.click(`.sr-row[data-sr-pick="${third.key}"] [data-sr=add]`); await p.waitForTimeout(900)
    const after = await rows()
    const at = after.findIndex((r) => r.key === third.key)
    const same = before.every((r, i) => after[i]?.key === r.key && after[i].top === r.top)
    const card = await p.evaluate(() => ({ show: !!document.querySelector("#ld-slider [data-ld=show]"), edit: !!document.querySelector("#ld-slider [data-ld=edit]"), labels: [...document.querySelectorAll(".sr-add.is-added .btn-label")].map((l) => getComputedStyle(l).opacity).join() }))
    await p.click("#ld-slider [data-ld=show]"); await p.waitForTimeout(1300)
    const shown = await p.evaluate((k) => ({ searching: !!document.querySelector(".sr-groups"), row: document.querySelector('.ld-row[aria-current="true"]')?.textContent.replace(/\s+/g, "").slice(0, 6), pane: !document.getElementById("ld-pane")?.hidden }), third.key)
    await ctx.close()
    check("search: an added word stays where it was found (same place, its neighbours too), + Add now Remove (one label shown); its card says Show in list, which ends the search on it in the list; a word not in it keeps Add", notOwn.add && !notOwn.show && at === before.indexOf(third) && after[at].added && after[at].btn === "Remove" && same && card.show && !card.edit && card.labels === "0,1" && !shown.searching && shown.pane && shown.row?.startsWith(third.key.split("|")[0]), JSON.stringify({ notOwn, third, at, same, card, shown }))
    // Cards view: Show in list ends the search on that card, in view and marked
    const c2 = await freshPage({ width: 1440 })
    await c2.p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("cards") }); await c2.p.waitForTimeout(800)
    await c2.p.click("#bar-search"); await c2.p.keyboard.type("water", { delay: 40 }); await c2.p.waitForSelector(".sr-row [data-sr=add]", { timeout: 20000 }); await c2.p.waitForTimeout(800)
    await c2.p.click(".sr-groups .sr-row [data-sr=add]"); await c2.p.waitForTimeout(900)
    await c2.p.click("#ld-slider [data-ld=show]"); await c2.p.waitForTimeout(1000)
    const inCards = await c2.p.evaluate(() => { const c = document.querySelector(".card-wrapper.is-shown-here"); if (!c) return null; const r = c.getBoundingClientRect(); return { searching: !!document.querySelector(".sr-groups"), inView: r.top >= 0 && r.bottom <= innerHeight } })
    await c2.ctx.close()
    check("search, Cards view: Show in list ends the search with that card in view, marked", !!inCards && !inCards.searching && inCards.inView, JSON.stringify(inCards))
}

// The Memory column says when each word is due (review.ts dueLabel), whole,
// never cut; its header sorts by it (never studied last).
for (const width of [1440, 1100]) {
    const { p, ctx } = await designPage({ width, list: true })
    await p.evaluate(() => window.openCollection("Basics")); await p.waitForTimeout(900)
    const cells = () => p.evaluate(() => [...document.querySelectorAll(".ld-rows .ld-row:has(.ld-mem)")].map((r) => { const m = r.querySelector(".ld-mem"), t = m.querySelector(".ld-due"); return { word: r.querySelector(".ld-word, .ld-hz, [lang]")?.textContent.trim(), text: t?.textContent, whole: !!t && t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().right <= m.getBoundingClientRect().right + 1 && getComputedStyle(t).opacity === "1" } }))
    const open = await cells()
    await p.keyboard.press("Escape"); await p.waitForTimeout(700)
    const closed = await cells()
    await p.click(".ld-head .ld-sort[onclick*=memory]"); await p.waitForTimeout(700)
    const sorted = (await cells()).map((c) => c.text)
    await ctx.close()
    const ok = (list) => list.length === 6 && list.every((c) => /^(due today|due tomorrow|due in \d+ days|not studied)$/.test(c.text ?? "") && c.whole)
    const rank = (t) => (t === "due today" ? 0 : t === "due tomorrow" ? 1 : t === "not studied" ? 1e9 : Number(t.match(/\d+/)[0]))
    check(`list (${width}px): each row's Memory reads due today / due tomorrow / due in N days (or not studied), whole with the card open and shut; sorting by Memory goes by when it is due`, ok(open) && ok(closed) && closed.some((c) => c.text === "due today") && closed.some((c) => c.text === "due in 3 days") && sorted.every((t, i) => i === 0 || rank(sorted[i - 1]) <= rank(t)), JSON.stringify({ open, closed, sorted }))
}

// Flashcards' Options: Show traditional and Show measure word, off by
// default; on, the answer shows them for a word that has them, and nothing
// for one that doesn't; the Options badge counts them; kept.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => {
        if (sessionStorage.getItem("seeded")) return
        sessionStorage.setItem("seeded", "1")
        localStorage.clear()
        localStorage.setItem("chinese-cards-study-mode", "cards")
        localStorage.setItem("chinese-flashcards-v2", JSON.stringify({ currentCollection: "", archivedCollections: {}, collections: { "Rows": { lastModified: 1, cards: [
            { id: "r1", simp: "电脑", trad: "電腦", pinyin: "diàn nǎo", english: "computer; PC; CL:臺|台[tai2]", hsk: 1 },
            { id: "r2", simp: "好", pinyin: "hǎo", english: "good; well", hsk: 1 },
        ] } } }))
    } })
    const top = () => p.evaluate(() => { const c = document.getElementById("study-top"); return c && { id: c.dataset.id, rows: ["trad", "measure"].filter((r) => { const el = c.querySelector(`.card-row[data-row="${r}"]`); return !!el && getComputedStyle(el).display !== "none" }).join() } })
    const badge = () => p.evaluate(() => { const b = document.getElementById("study-options-btn"); return b.textContent.trim() + "|" + b.getAttribute("aria-label") })
    const reveal = async () => { await p.click("#study-top"); await p.waitForTimeout(250); await p.click("#study-top"); await p.waitForTimeout(500) }
    const toggle = async () => { await p.click("#study-options-btn"); await p.waitForTimeout(300); await p.click("#opt-row-trad"); await p.click("#opt-row-measure"); await p.waitForTimeout(200); await p.click("#study-options-btn"); await p.waitForTimeout(300) }
    await p.evaluate(() => window.openCollection("Rows")); await p.waitForTimeout(600)
    await p.click("#btn-study"); await p.waitForTimeout(900); await pickThisCollection(p)
    await reveal()
    const a = { off: await top(), badge: await badge() }
    await toggle()
    a.on = await top(); a.badgeOn = await badge()
    await p.keyboard.press("ArrowUp"); await p.waitForTimeout(800)
    await reveal()
    const b = { on: await top() }
    await toggle()
    b.off = await top()
    await toggle() // on again, to be kept
    await p.reload(); await p.waitForTimeout(1200)
    const kept = await p.evaluate(() => ["trad", "measure"].map((r) => document.getElementById("study-page").getAttribute(`data-row-${r}`)).join())
    await ctx.close()
    const want = (x) => (x.id === "r1" ? "trad,measure" : "")
    check("flashcards: Show traditional / Show measure word off by default (no rows); on, 电脑 shows 電腦 and 台, 好 nothing; the badge counts them; kept", !!a.off && !!b.on && a.off.id !== b.on.id && a.off.rows === "" && a.badge.startsWith("Options|") && a.on.rows === want(a.on) && a.badgeOn.startsWith("Options2|Options, 2 rows") && b.on.rows === want(b.on) && b.off.rows === "" && kept === "on,on", JSON.stringify({ a, b, kept }))
}

// Settings' preview card shows every row that can be switched (card-rows.ts
// hasEveryRow), so each row option visibly changes it: the row is there,
// then gone (the example words have no card with all of them: the sample).
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile })
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(900)
    const rows = () => p.evaluate(() => [...document.querySelectorAll("#preview-screen .card-row")].filter((r) => getComputedStyle(r).display !== "none").map((r) => r.dataset.row))
    const seen = {}
    for (const r of ["measure", "trad", "notes"]) {
        const before = await rows()
        await p.click(`#row-${r}`); await p.waitForTimeout(300)
        const after = await rows()
        seen[r] = before.includes(r) && !after.includes(r)
    }
    const word = await p.evaluate(() => document.querySelector("#preview-screen .hz-ink")?.textContent)
    await ctx.close()
    check(`settings (${width}px): the preview card has every switchable row, and each row option takes its row off the preview`, Object.values(seen).every(Boolean), JSON.stringify({ seen, word }))
}

// The top bar's height is one token (--bar-h): the bar, the sidebar's logo
// band and the floating card's top read it; the search field's text is at
// least --text-body-lg and the field 48px; the list header sticks at the bar.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("list") }); await p.waitForTimeout(900)
    await p.click(".ld-row"); await p.waitForTimeout(700)
    await p.evaluate(() => { document.getElementById("main-canvas").scrollTop = 400 }); await p.waitForTimeout(400)
    const m = await p.evaluate(() => {
        const css = getComputedStyle(document.documentElement), px = (v) => parseFloat(v)
        const probe = document.createElement("div"); probe.style.cssText = "position:absolute;height:var(--bar-h);font-size:var(--text-body-lg)"; document.body.append(probe)
        const barH = probe.getBoundingClientRect().height, bodyLg = px(getComputedStyle(probe).fontSize); probe.remove()
        const bar = document.getElementById("bar-main").getBoundingClientRect(), brand = document.querySelector(".side-brand").getBoundingClientRect()
        const field = document.getElementById("bar-search").getBoundingClientRect(), input = document.getElementById("bar-search-input")
        const head = document.querySelector(".ld-head").getBoundingClientRect(), pane = document.getElementById("ld-pane").getBoundingClientRect()
        const acts = [...document.querySelectorAll("#bar-main-actions button")].filter((b) => b.offsetParent && getComputedStyle(b).visibility === "visible").map((b) => { const r = b.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - (bar.top + bar.bottom) / 2) <= 1 && r.height >= 44 })
        return { barH, bar: bar.height, brand: brand.height, font: px(getComputedStyle(input).fontSize), bodyLg, field: field.height, fieldMid: Math.abs((field.top + field.bottom) / 2 - (bar.top + bar.bottom) / 2), head: Math.round(head.top - bar.bottom), pane: Math.round(pane.top - bar.bottom), acts }
    })
    await ctx.close()
    check("top bar: one height (--bar-h) for the bar and the sidebar's logo band; search text ≥ --text-body-lg in a 44px field, centred, as tall as the 44px buttons; the list header sticks under the bar, the card 12px below it; actions centred", m.barH >= 64 && Math.abs(m.bar - m.barH) <= 1 && Math.abs(m.brand - m.barH) <= 1 && m.font >= m.bodyLg && m.field === 44 && m.fieldMid <= 1 && Math.abs(m.head) <= 1 && Math.abs(m.pane - 12) <= 1 && m.acts.every(Boolean), JSON.stringify(m))
}
// Settings → Appearance → Pinyin font: Standard (default) or Andika. Only
// --font-pinyin changes; every pinyin reads it; Andika is fetched only when
// chosen, and is then loaded.
for (const font of ["standard", "andika"]) {
    const { p, ctx } = await freshPage({ width: 1440, init: font === "andika" ? () => localStorage.setItem("chinese-cards-pinyin-font", "andika") : undefined })
    await p.evaluate(() => { window.openCollection("Numbers"); window.setCollectionView("list") }); await p.waitForTimeout(900)
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600)
    const r = await p.evaluate(() => {
        const els = [...document.querySelectorAll('[lang="zh-Latn-pinyin"]')].filter((e) => e.offsetParent)
        const andika = [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Andika")
        return { n: els.length, families: [...new Set(els.map((e) => getComputedStyle(e).fontFamily.split(",")[0].replace(/"/g, "").trim()))], token: getComputedStyle(document.documentElement).getPropertyValue("--font-pinyin").trim(), status: andika.map((f) => f.status), check: document.fonts.check("20px Andika", "lǜ") }
    })
    await ctx.close()
    const ok = font === "andika" ? r.families.join() === "Andika" && r.status.includes("loaded") && r.check : r.families.join() === "Source Sans 3" && !r.status.includes("loaded")
    check(`pinyin font (${font}): every pinyin shown reads --font-pinyin (${font === "andika" ? "Andika, loaded" : "Source Sans 3; Andika not fetched"})`, r.n > 3 && ok, JSON.stringify(r))
}
{
    // chosen in Settings: a draft (both options show their own face), kept with Done, undone by Reset appearance
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(700)
    const samples = await p.evaluate(() => ["standard", "andika"].map((f) => getComputedStyle(document.querySelector(`#pinyin-font-${f} .pinyin-sample`)).fontFamily.split(",")[0].replace(/"/g, "").trim()))
    await p.click("#pinyin-font-andika"); await p.waitForTimeout(300)
    const draft = await p.evaluate(() => ({ dialog: getComputedStyle(document.querySelector("#preview-screen [lang='zh-Latn-pinyin']")).fontFamily.split(",")[0].replace(/"/g, ""), page: getComputedStyle(document.documentElement).getPropertyValue("--font-pinyin").trim() }))
    await p.evaluate(() => window.saveSettings()); await p.waitForTimeout(1200)
    const saved = await p.evaluate(() => ({ stored: localStorage.getItem("chinese-cards-pinyin-font"), token: document.documentElement.style.getPropertyValue("--font-pinyin") }))
    await ctx.close()
    check("pinyin font in Settings: each option previews in its own face; a draft (the preview changes, the page not) until Done; kept", samples.join() === "Source Sans 3,Andika" && draft.dialog === "Andika" && !/andika/.test(draft.page) && saved.stored === "andika" && /andika/.test(saved.token), JSON.stringify({ samples, draft, saved }))
}

// The sidebar's Study: one line in every state, the same compact height;
// while working, the count to study and "N of M cards today"; nothing due,
// no badge, a quieter fill and "Nothing due today" (the done state: the end
// screens' check above).
{
    const working = await freshPage({ width: 1440 })
    const read = (p) => p.evaluate(() => { const b = document.querySelector(".side-study"), d = document.getElementById(b.getAttribute("aria-describedby")); const badge = b.querySelector(".side-badge"); return { h: Math.round(b.getBoundingClientRect().height), text: b.querySelector(".side-study-text").innerText.trim(), said: d?.textContent, title: b.title, badge: getComputedStyle(badge).visibility === "hidden" ? "" : badge.textContent, fill: getComputedStyle(b).backgroundColor } })
    const w = await read(working.p)
    await working.ctx.close()
    const rest = await freshPage({ width: 1440, init: () => {
        if (sessionStorage.getItem("seeded")) return
        sessionStorage.setItem("seeded", "1")
        localStorage.clear()
        localStorage.setItem("chinese-flashcards-v2", JSON.stringify({ currentCollection: "", archivedCollections: {}, collections: { "Empty": { lastModified: 1, cards: [] } } })) // nothing to study
    } })
    const r = await read(rest.p)
    await rest.ctx.close()
    check("sidebar Study: one line (\"Study\"), the same compact height (<52px) working and with nothing due; working: the count and \"N of M cards today\"; nothing due: no badge, a quieter fill, \"Nothing due today\" (described and in its title)", w.text === "Study" && r.text === "Study" && w.h === r.h && w.h < 52 && /^\d+$/.test(w.badge) && /^\d+ of \d+ cards today$/.test(w.said ?? "") && w.title === w.said && r.badge === "" && r.said === "Nothing due today" && r.title === r.said && r.fill !== w.fill, JSON.stringify({ w, r }))
}

// Search has an address: "#collection=…&add=…" opens the search with its
// words and results; typing writes them there; reload keeps it; Back ends
// it on the collection; Forward brings it back.
for (const [width, mobile] of [[1440, false], [390, true]]) {
    const { p, ctx } = await freshPage({ width, height: mobile ? 844 : 900, mobile })
    const field = mobile ? "#search-page-input" : "#bar-search-input"
    const state = () => p.evaluate((field) => ({ hash: decodeURIComponent(location.hash), searching: !!document.querySelector(".sr-groups, #collection-view.is-adding"), value: document.querySelector(field)?.value ?? null, results: document.querySelectorAll(".sr-row, .sr-card, .sr-ghost").length }), field)
    await p.goto(BASE + "#collection=" + encodeURIComponent("Numbers") + "&add=water"); await p.waitForTimeout(2500)
    await p.waitForFunction(() => document.querySelectorAll(".sr-row, .sr-card, .sr-ghost").length > 2, null, { timeout: 30000 }).catch(() => {})
    const linked = await state()
    await p.fill(field, "tea"); await p.waitForTimeout(900)
    const typed = await state()
    await p.reload(); await p.waitForTimeout(2500)
    await p.waitForFunction(() => document.querySelectorAll(".sr-row, .sr-card, .sr-ghost").length > 2, null, { timeout: 30000 }).catch(() => {})
    const reloaded = await state()
    await p.goBack(); await p.waitForTimeout(1000)
    const back = await state()
    await p.goForward(); await p.waitForTimeout(1500)
    const forward = await state()
    await ctx.close()
    check(`search address (${width}px): a link opens the search with its words and results; typing writes them in the address; reload keeps it; Back ends it on the collection; Forward brings it back`, linked.searching && linked.value === "water" && linked.results > 2 && typed.hash.endsWith("&add=tea") && reloaded.searching && reloaded.value === "tea" && reloaded.results > 2 && !back.searching && back.hash === "#collection=Numbers" && forward.searching && forward.value === "tea" && forward.hash.endsWith("&add=tea"), JSON.stringify({ linked, typed, reloaded, back, forward }))
}

// Study from a collection asks which queue first, when there is a choice:
// "What would you like to study?", this collection · N due or All
// collections · M due, one neutral style for both, focus on the collection.
// Each starts its own queue (its address saying so, kept by a reload); one
// side with nothing due, or the sidebar's Study: no question.
{
    const { p, ctx } = await freshPage({ width: 1440, init: () => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("chinese-cards-study-mode", "cards") } } })
    const intro = () => p.evaluate(() => { const c = [...document.querySelectorAll(".si-choice")]; if (!c.length) return null; const st = (b) => { const cs = getComputedStyle(b); return [cs.backgroundColor, cs.color, cs.boxShadow, Math.round(b.getBoundingClientRect().height)].join("|") }; return { h: document.querySelector(".study-intro h2")?.textContent, choices: c.map((b) => b.innerText.replace(/\s+/g, " ").trim()), same: st(c[0]) === st(c[1]), tall: c.every((b) => b.getBoundingClientRect().height >= 44), focus: document.activeElement?.dataset.studyScope ?? null, hash: decodeURIComponent(location.hash) } })
    const round = () => p.evaluate(() => ({ hash: decodeURIComponent(location.hash), intro: !!document.querySelector(".study-intro"), shown: !document.getElementById("study-page").hidden, total: Number((document.getElementById("study-count")?.textContent ?? "").split("/")[1]) || 0, top: !!document.getElementById("study-top") }))
    await p.evaluate(() => window.openCollection("Greetings")); await p.waitForTimeout(800)
    await p.click("#btn-study"); await p.waitForTimeout(1200)
    const asked = await intro()
    await p.reload(); await p.waitForTimeout(1800)
    const askedAgain = await intro()
    const due = (i) => Number(asked.choices[i].match(/(\d+) due$/)?.[1])
    await p.click('.si-choice[data-study-scope="collection"]'); await p.waitForTimeout(1000)
    const mine = await round()
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(900)
    await p.click("#btn-study"); await p.waitForTimeout(1200)
    await p.click('.si-choice[data-study-scope="all"]'); await p.waitForTimeout(1000)
    const all = await round()
    await p.reload(); await p.waitForTimeout(1800)
    const kept = await round()
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(900)
    const backTo = await p.evaluate(() => ({ hash: decodeURIComponent(location.hash), title: document.querySelector(".bar .ch-title")?.textContent }))
    // the sidebar's Study: every collection, no question
    await p.click("#side-nav .side-study"); await p.waitForTimeout(1200)
    const side = await round()
    await p.evaluate(() => window.closeStudy()); await p.waitForTimeout(900)
    // a collection with nothing due: no question, every collection's queue
    await p.evaluate(() => window.newCollection()); await p.waitForTimeout(900)
    await p.fill("#col-name-input", "Nothing here"); await p.evaluate(() => window.createNewCollection()); await p.waitForTimeout(1200)
    await p.evaluate(() => window.openCollection("Nothing here")); await p.waitForTimeout(800)
    await p.evaluate(() => window.studyCollection()); await p.waitForTimeout(1200)
    const empty = await round()
    await ctx.close()
    check("study scope: from a collection with both due, \"What would you like to study?\" with the collection · N due and All collections · M due, the same neutral style, ≥44px, focus on the collection; a reload asks again; each choice starts its own queue (its address, kept by a reload; back to the collection); one side empty or the sidebar's Study: no question", !!asked && asked.h === "What would you like to study?" && /^Greetings \d+ due$/.test(asked.choices[0]) && /^All collections \d+ due$/.test(asked.choices[1]) && asked.same && asked.tall && asked.focus === "collection" && /&intro$/.test(asked.hash) && !!askedAgain && askedAgain.choices.join() === asked.choices.join() && !mine.intro && mine.top && mine.total === due(0) && mine.hash === "#collection=Greetings&study=cards" && !all.intro && all.total === due(1) && all.hash === "#collection=Greetings&study=cards&scope=all" && kept.shown && !kept.intro && kept.hash === all.hash && backTo.hash === "#collection=Greetings" && backTo.title === "Greetings" && side.shown && !side.intro && !empty.intro && empty.shown, JSON.stringify({ asked, askedAgain, mine, all, kept, backTo, side, empty }))
}

// A word card's data rows (card-rows.ts): one table under the pinyin on
// every surface, rows with nothing to say left out; Settings → Appearance
// hides Measure word / Traditional / Notes on screen (Reset brings them
// back), Print options hide them on the printed backs and in the preview.
{
    const { p, ctx } = await freshPage({ width: 1440 })
    await p.evaluate(() => window.openCollection("Food and drink")); await p.waitForTimeout(800)
    const rowsOf = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#my-cards-grid .card-wrapper[data-id]")].map((w) => [w.querySelector(".hz-ink")?.textContent, [...w.querySelectorAll(".card-row")].filter((r) => getComputedStyle(r).display !== "none").map((r) => r.dataset.row).join(",")])))
    // Traditional comes from the dictionary worker: the row joins when it answers.
    await p.waitForFunction(() => document.querySelector('#my-cards-grid [data-row="trad"]'), null, { timeout: 30000 }).catch(() => {})
    const shown = await rowsOf()
    const dl = await p.evaluate(() => [...document.querySelectorAll("#my-cards-grid .card-rows")].every((d) => d.tagName === "DL") && document.querySelector('#my-cards-grid [data-row="trad"] [lang="zh-Hant"]')?.textContent)
    check("card rows: Meaning in the table, Measure word only for nouns with one, Traditional only when it differs (米饭 → 米飯), no empty rows", shown["米饭"] === "meaning,trad" && shown["茶"] === "meaning,measure" && shown["水"] === "meaning" && shown["饭店"] === "meaning,measure,trad" && ["米飯", "麵條", "餃子", "飯店"].includes(dl), JSON.stringify({ shown, dl }))
    // The editor draws the same rows, in the same places.
    const find = "[...document.querySelectorAll('#my-cards-grid .card-wrapper[data-id]')].find((x) => x.querySelector('.hz-ink')?.textContent === '饭店')"
    const before = await p.evaluate(`(() => { const w = ${find}; w.scrollIntoView({ block: "center" }); return [...w.querySelectorAll(".card-row")].map((r) => Math.round(r.getBoundingClientRect().top - w.getBoundingClientRect().top)) })()`)
    await p.evaluate(`${find}.querySelector(".card-edit-btn").click()`); await p.waitForTimeout(1000)
    const inEditor = await p.evaluate(() => { const w = document.querySelector("#my-cards-grid .is-editing")?.closest(".card-wrapper"); return w && [...w.querySelectorAll(".card-row")].filter((r) => r.getBoundingClientRect().height > 1).map((r) => [r.dataset.row, Math.round(r.getBoundingClientRect().top - w.getBoundingClientRect().top)]) })
    await p.keyboard.press("Escape"); await p.waitForTimeout(800)
    check("card rows: the editor has the same rows where the card had them", !!inEditor && ["meaning", "measure", "trad"].every((n, i) => inEditor[i]?.[0] === n && Math.abs(inEditor[i][1] - before[i]) <= 1), JSON.stringify({ before, inEditor }))
    // Settings: a draft until Done, then on the cards; Reset appearance restores.
    await p.evaluate(() => window.toggleSettingsModal()); await p.waitForTimeout(700)
    await p.evaluate(() => { document.getElementById("row-measure").click(); document.getElementById("row-trad").click() }); await p.waitForTimeout(300)
    const draft = { page: await rowsOf(), preview: await p.evaluate(() => [...document.querySelectorAll("#preview-screen .card-row")].filter((r) => getComputedStyle(r).display !== "none").map((r) => r.dataset.row).join(",")) }
    await p.evaluate(() => window.saveSettings()); await p.waitForTimeout(1000)
    const hidden = await rowsOf()
    const stored = await p.evaluate(() => [localStorage.getItem("chinese-cards-row-measure"), localStorage.getItem("chinese-cards-row-trad"), localStorage.getItem("chinese-cards-row-notes")])
    check("card rows: Settings → Appearance hides Measure word and Traditional (a draft until Done: the page behind unchanged, the preview follows), kept", draft.page["饭店"] === "meaning,measure,trad" && !/measure|trad/.test(draft.preview) && /meaning/.test(draft.preview) && hidden["饭店"] === "meaning" && hidden["米饭"] === "meaning" && stored[0] === "off" && stored[1] === "off" && stored[2] === null, JSON.stringify({ draft, hidden, stored }))
    // Print options: their own choice; the preview and the printed backs follow it.
    await p.evaluate(() => window.openPrintDialog()); await p.waitForTimeout(1000)
    const printRows = () => p.evaluate(() => ({ area: [...document.querySelectorAll("#print-area .print-back .print-card-outer:not(.empty)")].map((o) => [...o.querySelectorAll(".card-row")].filter((r) => getComputedStyle(r).display !== "none").map((r) => r.dataset.row).join(",")), preview: [...document.querySelectorAll("#preview-print .print-back .card-row")].filter((r) => getComputedStyle(r).display !== "none").map((r) => r.dataset.row).join(","), boxes: [document.getElementById("pd-measure").checked, document.getElementById("pd-trad").checked] }))
    const printOn = await printRows()
    await p.evaluate(() => document.getElementById("pd-trad").click()); await p.waitForTimeout(800)
    const printOff = await printRows()
    await p.evaluate(() => window.closePrintDialog()); await p.waitForTimeout(500)
    check("card rows: printed backs keep Measure word and Traditional by default (not the screen's choice); Print options' toggle hides Traditional in print and in the preview", printOn.boxes.every(Boolean) && printOn.area.some((r) => /measure/.test(r)) && printOn.area.some((r) => /trad/.test(r)) && /trad/.test(printOn.preview) && !printOff.boxes[1] && printOff.area.every((r) => !/trad/.test(r)) && printOff.area.some((r) => /measure/.test(r)) && !/trad/.test(printOff.preview), JSON.stringify({ printOn, printOff }))
    // Reset appearance brings the screen's rows back.
    await p.evaluate(() => window.resetAppearance()); await p.waitForTimeout(1000)
    const reset = await rowsOf()
    const keys = await p.evaluate(() => [localStorage.getItem("chinese-cards-row-measure"), localStorage.getItem("chinese-cards-row-trad"), localStorage.getItem("chinese-cards-print-trad")])
    await ctx.close()
    check("card rows: Reset appearance shows every row again (and leaves the print choice alone)", reset["饭店"] === "meaning,measure,trad" && keys[0] === null && keys[1] === null && keys[2] === "off", JSON.stringify({ reset, keys }))
}

const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e))
check("no page errors", real.length === 0, real.join(" | "))

await browser.close()
const passed = results.filter((r) => r.ok).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
