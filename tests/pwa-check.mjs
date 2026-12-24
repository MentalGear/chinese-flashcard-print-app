// End-to-end check of the built site: legacy migration, IndexedDB persistence,
// service worker offline load, backup export/import. Served under a sub-path
// like GitHub Pages.
import { chromium } from "playwright-core"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const tmp = mkdtempSync(join(tmpdir(), "cards-test-"))

const BASE = process.argv[2] // e.g. http://127.0.0.1:4321/chinese-flashcard-print-app/
const results = []
const check = (name, ok, extra = "") => {
    results.push({ name, ok })
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`)
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] })
const context = await browser.newContext({ acceptDownloads: true })
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
page.on("dialog", async (d) => { console.log("  dialog:", d.message().slice(0, 140)); await d.accept() })

// 1. Seed data the way the old version stored it, then open the app.
await page.goto(BASE + "manifest.json")
await page.evaluate(() => {
    localStorage.setItem("chinese-flashcards-v2", JSON.stringify({
        collections: {
            "HSK1 Basics": { cards: [{ simp: "你好", pinyin: "nǐ hǎo", english: "hello", hsk: 1 }], lastModified: 1 },
            "Old Array Format": [{ simp: "谢谢", pinyin: "xiè xie", english: "thanks", hsk: 1 }],
        },
        archivedCollections: { "Archived One": { cards: [], lastModified: 1 } },
        currentCollection: "",
    }))
    localStorage.setItem("chinese-flashcards-theme", "antique")
})
await page.goto(BASE, { waitUntil: "domcontentloaded" })
await page.waitForFunction(() => document.body.innerText.includes("HSK1 Basics"), null, { timeout: 15000 }).catch(() => {})
check("legacy collections shown after upgrade", (await page.innerText("body")).includes("HSK1 Basics"))

const idb = async () => page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open("chinese-flashcards")
    r.onsuccess = () => {
        const tx = r.result.transaction(["collections", "meta"], "readonly")
        const all = tx.objectStore("collections").getAll()
        const meta = tx.objectStore("meta").get("state")
        tx.oncomplete = () => { r.result.close(); res({ recs: all.result.map((x) => ({ key: x.key, n: x.data.cards.length, ids: x.data.cards.every((c) => !!c.id) })), meta: meta.result }) }
    }
    r.onerror = () => rej(r.error)
}))
let db = await idb()
check("migrated into IndexedDB (3 collections)", db.recs.length === 3, JSON.stringify(db.recs))
check("cards got ids", db.recs.every((r) => r.ids))
const ls = await page.evaluate(() => ({
    v2: localStorage.getItem("chinese-flashcards-v2"),
    backup: !!localStorage.getItem("chinese-flashcards-v2-backup-before-indexeddb"),
    theme: localStorage.getItem("chinese-flashcards-theme"),
}))
check("old localStorage key moved to backup key", ls.v2 === null && ls.backup)
check("settings stay in localStorage", ls.theme === "antique")

// 2. Service worker installs and precaches.
const sw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    await new Promise((r) => setTimeout(r, 1500))
    const keys = await caches.keys()
    const own = keys.find((k) => k.startsWith("chinese-cards-") && k !== "chinese-cards-fonts")
    const n = own ? (await (await caches.open(own)).keys()).length : 0
    return { scope: reg.scope, active: !!reg.active, keys, n }
})
check("service worker active", sw.active, `scope ${sw.scope}`)
check("files precached", sw.n >= 10, `${sw.n} entries in ${sw.keys.join(", ")}`)

// 3. Reload: still there (read from IndexedDB, not localStorage).
await page.reload({ waitUntil: "domcontentloaded" })
await page.waitForFunction(() => document.body.innerText.includes("HSK1 Basics"), null, { timeout: 15000 }).catch(() => {})
check("collections survive reload", (await page.innerText("body")).includes("HSK1 Basics"))
check("page is controlled by the service worker", await page.evaluate(() => !!navigator.serviceWorker.controller))

// 4. Offline load.
await context.setOffline(true)
await page.reload({ waitUntil: "domcontentloaded" }).catch((e) => console.log("  offline reload error:", e.message))
await page.waitForFunction(() => document.body.innerText.includes("HSK1 Basics"), null, { timeout: 15000 }).catch(() => {})
check("app opens offline with data", (await page.innerText("body")).includes("HSK1 Basics"))
await context.setOffline(false)

// 5. Export backup.
await page.evaluate(() => { window.toggleSettingsModal(); window.showSettingsTab("backup") })
await page.waitForTimeout(300)
const status = await page.innerText("#storage-status")
check("storage status shown in settings", status.includes("IndexedDB"), status)
// The version the service worker in charge reports (update.ts askVersion).
await page.waitForFunction(() => /^Version \S/.test(document.getElementById("app-version")?.textContent ?? ""), null, { timeout: 3000 }).catch(() => {})
const version = await page.innerText("#app-version")
check("settings name the version in charge", /^Version [0-9a-f]{12}$/.test(version), version)
const [download] = await Promise.all([page.waitForEvent("download"), page.click("text=Export backup")])
const path = await download.path()
const backup = JSON.parse(readFileSync(path, "utf8"))
check("export downloads a backup file", download.suggestedFilename().startsWith("chinese-cards-backup-") && Object.keys(backup.collections).length === 2,
    `${download.suggestedFilename()}, ${Object.keys(backup.collections).length} active / ${Object.keys(backup.archivedCollections).length} archived`)

// 6. Import a backup: merged card by card, so importing the same backup adds
// nothing, and a card added in the backup is added to its collection.
writeFileSync(join(tmp, "backup.json"), JSON.stringify(backup))
await page.setInputFiles("#backup-file-input", join(tmp, "backup.json"))
await page.waitForTimeout(800)
db = await idb()
check("importing the same backup adds nothing", db.recs.length === 3, db.recs.map((r) => r.key).join(" | "))
const hsk1 = backup.collections["HSK1 Basics"]
check("exported collections carry ids and change times", !!hsk1.id && hsk1.cards.every((c) => typeof c.updatedAt === "number"))
hsk1.cards.push({ id: "added-in-backup", simp: "谢谢", pinyin: "xiè xie", english: "thanks", updatedAt: Date.now() })
writeFileSync(join(tmp, "backup2.json"), JSON.stringify(backup)) // another name, or no change event
await page.setInputFiles("#backup-file-input", join(tmp, "backup2.json"))
await page.waitForTimeout(800)
db = await idb()
check("a card new in the backup joins its collection", db.recs.length === 3 && db.recs.find((r) => r.key === "active:HSK1 Basics")?.n === 2, JSON.stringify(db.recs))

// 7. Bad file is rejected without changing data.
writeFileSync(join(tmp, "bad.json"), JSON.stringify({ hello: 1 }))
await page.setInputFiles("#backup-file-input", join(tmp, "bad.json"))
await page.waitForTimeout(500)
check("non-backup file rejected", (await idb()).recs.length === 3)

// 8. Imported data survives a reload.
await page.reload({ waitUntil: "domcontentloaded" })
await page.waitForFunction(() => document.body.innerText.includes("HSK1 Basics"), null, { timeout: 15000 }).catch(() => {})
db = await idb()
check("imported cards survive reload", db.recs.find((r) => r.key === "active:HSK1 Basics")?.n === 2)

check("no page errors", errors.length === 0, errors.join(" | "))
await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
