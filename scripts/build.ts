// Builds the static site into docs/ (served by GitHub Pages from main:/docs)
// and writes a service worker that precaches every built file, so the app
// opens offline after the first visit. Set OUTDIR to build somewhere else.
//
// Paths are relative, so the output works at a domain root or in a
// sub-folder (such as a GitHub Pages project site).
import { $ } from "bun"
import { createHash } from "node:crypto"
import { readdir, readFile, writeFile, rm } from "node:fs/promises"
import { join, relative } from "node:path"

const root = join(import.meta.dir, "..")
const outdir = join(root, process.env.OUTDIR || "docs")

// Consistency check: every theme listed in appearance.ts must have its colors in
// index.html, and the "Automatic" themes named in index.html must exist.
{
    const html = await readFile(join(root, "index.html"), "utf8")
    const app = await readFile(join(root, "appearance.ts"), "utf8")
    const start = app.indexOf("= [", app.indexOf("const THEMES"))
    const list = app.slice(start, app.indexOf("\n]", start))
    const ids = [...list.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]!).filter((id) => id !== "system")
    const auto = [...html.matchAll(/(light|dark): "([^"]+)"/g)].map((m) => m[2]!)
    const missing = [...new Set([...ids, ...auto])].filter((id) => !html.includes(`[data-theme="${id}"]`))
    if (ids.length === 0 || missing.length) {
        throw new Error(`Themes without colors in index.html: ${missing.join(", ") || "(none found)"}`)
    }
}

// The install colors (manifest.json, <meta name="theme-color">) must match
// the default Linen background, so the splash screen and title bar fit.
{
    const html = await readFile(join(root, "index.html"), "utf8")
    const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"))
    const linenBg = html.match(/\[data-theme="linen"\][^{]*\{[^}]*?--bg:\s*(#[0-9a-fA-F]{3,8})/)?.[1]
    const meta = html.match(/<meta name="theme-color" content="([^"]+)"/)?.[1]
    const wrong = [["manifest background_color", manifest.background_color], ["manifest theme_color", manifest.theme_color], ["meta theme-color", meta]]
        .filter(([, v]) => v?.toLowerCase() !== linenBg?.toLowerCase())
    if (!linenBg || wrong.length) throw new Error(`Install colors differ from Linen's background ${linenBg}: ${wrong.map(([k, v]) => `${k} ${v}`).join(", ")}`)
}

await rm(outdir, { recursive: true, force: true })
// The dictionary worker, its own file next to the page: the dictionary is
// parsed and searched there, off the page's main thread. Its name carries a
// content hash, like every built file, so the service worker keeps it across
// versions until it changes; the page learns the name from the build.
await $`bun build dictionary-worker.ts --outdir ${outdir} --minify --target browser --entry-naming dictionary-worker-[hash].[ext]`.cwd(root)
const workerFile = (await readdir(outdir)).find((f) => /^dictionary-worker-[a-z0-9]+\.js$/.test(f))
if (!workerFile) throw new Error("dictionary worker not built")
// Kokoro, the voice on trial (kokoro.ts): its browser build and its pinyin
// table, copied as they are under content-hashed names, loaded on the first
// press only and kept out of the precache (2 MB nobody else needs).
const hashed = async (src: string, stem: string, ext: string) => {
    const data = await readFile(join(root, src))
    const name = `${stem}-${createHash("sha256").update(data).digest("hex").slice(0, 10)}.${ext}`
    await writeFile(join(outdir, name), data)
    return name
}
const kokoroFile = await hashed("node_modules/kokoro-js/dist/kokoro.web.js", "kokoro", "js")
const kokoroTable = await hashed("kokoro-zh-v11.json", "kokoro-zh", "json")
await $`bun build index.html --outdir ${outdir} --minify --splitting --define ${`__DICT_WORKER__=${JSON.stringify(workerFile)}`} --define ${`__KOKORO__=${JSON.stringify(kokoroFile)}`} --define ${`__KOKORO_TABLE__=${JSON.stringify(kokoroTable)}`}`.cwd(root)
await $`cp manifest.json ${outdir}/ && cp -r app-icons ${outdir}/`.cwd(root)
// Tell GitHub Pages to serve the files as they are (no Jekyll processing).
await writeFile(join(outdir, ".nojekyll"), "")

async function listFiles(dir: string): Promise<string[]> {
    const out: string[] = []
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) out.push(...(await listFiles(full)))
        else out.push(full)
    }
    return out
}

const files = (await listFiles(outdir))
    .map((f) => relative(outdir, f).split("\\").join("/"))
    .filter((f) => f !== "sw.js" && f !== ".nojekyll" && !f.endsWith(".map") && !/^kokoro(-zh)?-[0-9a-f]+\.(js|json)$/.test(f))
    .sort()

const hash = createHash("sha256")
for (const f of files) {
    hash.update(f)
    hash.update(await readFile(join(outdir, f)))
}
const version = hash.digest("hex").slice(0, 12)
const precache = ["./", ...files.map((f) => `./${f}`)]

// The fonts address is written once, in index.html; the service worker
// gets the same one so it caches exactly what the page loads.
const pageHtml = await readFile(join(root, "index.html"), "utf8")
const fontsHref = pageHtml.match(/href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)"/)?.[1]
if (!fontsHref) throw new Error("index.html: Google Fonts stylesheet link not found")
const fontsUrl = fontsHref.replaceAll("&amp;", "&")

const source = await readFile(join(root, "sw.js"), "utf8")
const versionLine = /^const VERSION = .*;$/m
const precacheLine = /^const PRECACHE = .*;$/m
const fontsLine = /^const FONTS_CSS =\s*\n?\s*".*";$/m
if (!versionLine.test(source) || !precacheLine.test(source) || !fontsLine.test(source)) {
    throw new Error("sw.js: VERSION / PRECACHE / FONTS_CSS lines not found")
}
const built = source
    .replace(versionLine, `const VERSION = ${JSON.stringify(version)};`)
    .replace(precacheLine, `const PRECACHE = ${JSON.stringify(precache)};`)
    .replace(fontsLine, `const FONTS_CSS = ${JSON.stringify(fontsUrl)};`)
await writeFile(join(outdir, "sw.js"), built)

console.log(`Service worker ${version}: ${precache.length} files precached`)
