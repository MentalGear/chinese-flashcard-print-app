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

await rm(outdir, { recursive: true, force: true })
await $`bun build index.html --outdir ${outdir}`.cwd(root)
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
    .filter((f) => f !== "sw.js" && f !== ".nojekyll" && !f.endsWith(".map"))
    .sort()

const hash = createHash("sha256")
for (const f of files) {
    hash.update(f)
    hash.update(await readFile(join(outdir, f)))
}
const version = hash.digest("hex").slice(0, 12)
const precache = ["./", ...files.map((f) => `./${f}`)]

const source = await readFile(join(root, "sw.js"), "utf8")
const versionLine = /^const VERSION = .*;$/m
const precacheLine = /^const PRECACHE = .*;$/m
if (!versionLine.test(source) || !precacheLine.test(source)) {
    throw new Error("sw.js: VERSION / PRECACHE lines not found")
}
const built = source
    .replace(versionLine, `const VERSION = ${JSON.stringify(version)};`)
    .replace(precacheLine, `const PRECACHE = ${JSON.stringify(precache)};`)
await writeFile(join(outdir, "sw.js"), built)

console.log(`Service worker ${version}: ${precache.length} files precached`)
