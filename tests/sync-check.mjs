// Sync between two devices (two browser contexts, separate storage) through
// a local relay:  node tests/sync-check.mjs BASE_URL RELAY_URL
// (scripts/test.ts starts the relay and passes both.)
import { chromium } from "playwright-core"

const [BASE, RELAY, RELAY2] = process.argv.slice(2)
const RELAYS = [RELAY, RELAY2].filter(Boolean)
const count = async (r) => Number(await (await fetch(r.replace("ws:", "http:") + "/count")).text())
const results = []
const check = (name, ok, extra = "") => {
    results.push({ name, ok })
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`)
}
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] })
const errors = []

async function device(label) {
    const context = await browser.newContext({ serviceWorkers: "block" })
    await context.addInitScript((relays) => localStorage.setItem("chinese-cards-sync-relays", JSON.stringify(relays)), RELAYS)
    const page = await context.newPage()
    page.on("pageerror", (e) => errors.push(`${label}: ${e}`))
    page.on("console", (m) => {
        if (m.type() === "error") errors.push(`${label} console: ${m.text()}`)
    })
    page.on("dialog", (d) => d.accept())
    return page
}
// Names and card counts, from the app's own storage.
const snapshot = (page) =>
    page.evaluate(
        () =>
            new Promise((res) => {
                const r = indexedDB.open("chinese-flashcards")
                r.onsuccess = () => {
                    const all = r.result.transaction("collections").objectStore("collections").getAll()
                    all.onsuccess = () => {
                        r.result.close()
                        res(Object.fromEntries(all.result.map((x) => [x.key, x.data.cards.map((c) => c.simp).sort().join(" ")])))
                    }
                }
            }),
    )
const same = async (a, b) => JSON.stringify(await snapshot(a)) === JSON.stringify(await snapshot(b))
async function until(f, ms = 8000) {
    const end = Date.now() + ms
    while (Date.now() < end) {
        if (await f()) return true
        await new Promise((r) => setTimeout(r, 200))
    }
    return false
}
const openSync = async (page) => {
    await page.evaluate(() => {
        window.toggleSettingsModal()
        window.showSettingsTab("sync")
    })
    await page.waitForSelector("#sync-panel button")
}

// 1. Device A starts syncing and shows a pairing code.
const a = await device("A")
await a.goto(BASE, { waitUntil: "domcontentloaded" })
await a.waitForSelector(".collection-card, .coll-row:not(.list-head)")
await openSync(a)
await a.click("button:has-text(\"Start syncing\")")
await a.waitForSelector(".sync-qr svg", { timeout: 8000 })
const link = await a.inputValue(".sync-link input")
check("A shows a pairing code and link", /#pair=[A-Za-z0-9_-]{43}$/.test(link), link.replace(/=.*/, "=…"))
check("A is syncing", await until(async () => (await a.textContent(".sync-state"))?.startsWith("Syncing")), await a.textContent(".sync-state"))

// 2. Device B has its own cards, then opens the link and joins.
const b = await device("B")
await b.goto(BASE, { waitUntil: "domcontentloaded" })
await b.waitForSelector(".collection-card, .coll-row:not(.list-head)")
// (once the app has drawn its first page: New collection is a mode of it)
await b.waitForTimeout(500)
await b.evaluate(() => window.newCollection())
await b.waitForSelector("#start-view.is-creating #col-name-input:not([inert] *)")
await b.fill("#col-name-input", "From B")
await b.press("#col-name-input", "Enter")
await b.waitForTimeout(600)
await b.goto(link, { waitUntil: "domcontentloaded" })
await b.waitForSelector("#shared-confirm-modal[open]")
check("the link asks before pairing, and leaves the address", (await b.textContent("#confirm-modal-title")) === "Join the other device?" && !b.url().includes("pair="), b.url())
await b.click("#btn-confirm-shared")
check("A gets B's collection", await until(async () => Object.hasOwn(await snapshot(a), "active:From B")))
check("both devices end up the same, starters not doubled", await until(() => same(a, b)), JSON.stringify(Object.keys(await snapshot(b))))

// 3. A deletes a card; B loses it. B renames a collection; A follows.
await a.evaluate(() => window.toggleSettingsModal())
await a.evaluate(() => window.openCollection("Greetings"))
await a.waitForTimeout(500)
const id = await a.getAttribute("#collection-view [data-id]", "data-id")
// Delete asks nothing; the card goes when the collection is left.
await a.evaluate((id) => window.removeCard(id), id)
await a.evaluate(() => window.showStartView())
const greetings = async (p) => (await snapshot(p))["active:Greetings"] ?? ""
const before = (await greetings(b)).split(" ").length
check("a deleted card goes on the other device", await until(async () => (await greetings(b)).split(" ").length === before - 1))

await b.evaluate(() => window.renameCollection("From B"))
await b.waitForSelector("#collection-name-modal[open]")
await b.fill("#col-rename-input", "From B, renamed")
await b.press("#col-rename-input", "Enter")
check("a rename reaches the other device", await until(async () => Object.hasOwn(await snapshot(a), "active:From B, renamed")))
check("still the same on both", await until(() => same(a, b)))

// Once both agree, nothing more is published (no echo between devices).
await new Promise((r) => setTimeout(r, 4000)) // the last change's 2 s publishing delay
const quiet = await new Promise((resolve) => {
    const ws = new WebSocket(RELAY)
    let n = 0
    ws.onopen = () => ws.send(JSON.stringify(["REQ", "watch", { kinds: [30078], since: Math.floor(Date.now() / 1000) }]))
    ws.onmessage = (e) => {
        if (JSON.parse(e.data)[0] === "EVENT") n++
    }
    setTimeout(() => {
        ws.close()
        resolve(n)
    }, 8000)
})
check("devices go quiet once they agree", quiet === 0, `${quiet} events in 8 s`)

// 3b. Study progress travels per word: A answers in a quiz, B has it.
const memoryOf = (p) => p.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const store = r.result.transaction("meta").objectStore("meta")
        const keys = store.getAllKeys(), vals = store.getAll()
        vals.onsuccess = () => res(Object.assign({}, ...keys.result.map((k, i) => (String(k).startsWith("memory-") ? vals.result[i] : {}))))
    }
}))
await a.evaluate(() => window.openCollection("Numbers")); await a.waitForTimeout(400)
await a.evaluate(() => { localStorage.setItem("chinese-cards-study-mode", "quiz"); localStorage.setItem("chinese-cards-quiz-set-up", "1"); window.studyCollection() })
// (the question which queue, when there is a choice: this collection)
await a.waitForTimeout(700); if (await a.$(".study-intro")) await a.click('.si-choice[data-study-scope="collection"]')
await a.waitForSelector(".quiz-option", { timeout: 15000 })
await a.keyboard.press("1"); await a.waitForTimeout(400)
await a.evaluate(() => window.closeStudy()); await a.waitForTimeout(300)
const aMem = await memoryOf(a)
const word = Object.keys(aMem)[0]
check("progress on one device reaches the other, per word", !!word && (await until(async () => JSON.stringify((await memoryOf(b))[word]) === JSON.stringify(aMem[word]), 15000)), String(word))

// 3c. The review log (reviewlog.ts): A's day count reaches B, as A's own part.
const logOf = (p) => p.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const store = r.result.transaction("meta").objectStore("meta")
        const keys = store.getAllKeys(), vals = store.getAll()
        vals.onsuccess = () => res(Object.fromEntries(keys.result.map((k, i) => [String(k), vals.result[i]]).filter(([k]) => k.startsWith("log-"))))
    }
}))
const aLog = await logOf(a)
const aPart = Object.keys(aLog)[0]
const answered = aPart ? Object.values(aLog[aPart].days).flat().slice(0, 4).reduce((x, y) => x + y, 0) : 0
check("the day's answer count reaches the other device", !!aPart && answered >= 1 && (await until(async () => JSON.stringify((await logOf(b))[aPart]) === JSON.stringify(aLog[aPart]), 15000)), String(aPart))

// 4. A relay loses everything: the devices give it the newest versions again.
if (RELAY2) {
    const before = await count(RELAY)
    await fetch(RELAY2.replace("ws:", "http:") + "/wipe", { method: "POST" })
    const refilled = await until(async () => (await count(RELAY2)) >= before, 15000)
    check("a relay that lost its data is refilled by the devices", refilled && before > 0, `${await count(RELAY2)} of ${before} events`)
}

// 5. B stops syncing: its cards stay, and changes no longer travel.
await openSync(b)
await b.click("text=Stop syncing on this device")
await b.click("#btn-confirm-shared")
await b.waitForSelector("button:has-text(\"Start syncing\")")
const keptOnB = Object.keys(await snapshot(b)).length
check("stopping keeps the cards", keptOnB > 3, String(keptOnB))

// 6. Passkeys are switched off for now (passkey.ts): no passkey buttons.
{
    const page = await device("P")
    await page.goto(BASE, { waitUntil: "domcontentloaded" })
    await page.waitForSelector(".collection-card, .coll-row:not(.list-head)")
    await openSync(page)
    check("passkey options are hidden while switched off", (await page.locator("text=/passkey/i").count()) === 0)
    await page.context().close()
}

// Web fonts can't load in the test sandbox.
const real = errors.filter((e) => !e.includes("ERR_NAME_NOT_RESOLVED"))
check("no page errors", real.length === 0, real.join(" | "))
await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
