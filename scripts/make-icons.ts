// Renders the app icons (app-icons/) from scripts/icon-svg.ts in the app's
// default accent (accent.ts DEFAULT_ACCENT):
//
//   bun scripts/make-icons.ts            (OUT=dir to write somewhere else)
//
// Chromium draws them (playwright-core, with CHROME_PATH or
// /usr/bin/google-chrome), so the character is set in the Noto Sans CJK this
// machine has. Netlify's build has no Chrome: the PNGs are committed, and
// tests/icons.test.ts fails when their accent line no longer matches the
// default, so a new default means running this again.
import { chromium } from "playwright-core"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DEFAULT_ACCENT } from "../accent.ts"
import { iconSvg } from "./icon-svg.ts"

const root = join(import.meta.dir, "..")
const out = process.env.OUT || join(root, "app-icons")
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-proxy-server"] })
const page = await browser.newPage({ deviceScaleFactor: 1 })
async function png(size: number, maskable: boolean): Promise<Buffer> {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${iconSvg(DEFAULT_ACCENT, { maskable, size })}`)
    await page.evaluate(() => document.fonts.ready)
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
}
const files: [string, number, boolean][] = [
    ["icon-512.png", 512, false],
    ["icon-192.png", 192, false],
    ["icon-512-maskable.png", 512, true],
    ["icon-192-maskable.png", 192, true],
    ["apple-touch-icon.png", 180, true], // iOS rounds the corners itself
]
for (const [name, size, maskable] of files) writeFileSync(join(out, name), await png(size, maskable))

// favicon.ico: PNG images of 16, 32 and 48 in one ICO (Vista+ reads PNG entries).
const icos = [16, 32, 48]
const images = await Promise.all(icos.map((s) => png(s, false)))
await browser.close()
const header = Buffer.alloc(6 + 16 * icos.length)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2) // an icon
header.writeUInt16LE(icos.length, 4)
let offset = header.length
icos.forEach((s, i) => {
    const e = 6 + 16 * i
    header.writeUInt8(s, e)
    header.writeUInt8(s, e + 1)
    header.writeUInt8(0, e + 2) // no palette
    header.writeUInt8(0, e + 3)
    header.writeUInt16LE(1, e + 4) // planes
    header.writeUInt16LE(32, e + 6) // bits per pixel
    header.writeUInt32LE(images[i]!.length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += images[i]!.length
})
writeFileSync(join(out, "favicon.ico"), Buffer.concat([header, ...images]))
console.log(`Icons in ${out}, accent ${DEFAULT_ACCENT}`)
