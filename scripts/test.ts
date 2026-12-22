// Builds the site into dist/test, serves it under a sub-path the way GitHub
// Pages does, and runs the browser tests in tests/ against it.
//
//   bun run test
//
// The tests drive Chromium through playwright-core. They use Playwright's
// own Chromium (bunx playwright install chromium), or the browser at
// CHROME_PATH if that is set.
import { $ } from "bun"
import { join } from "node:path"
import { startTestRelay } from "../tests/test-relay.ts"

const root = join(import.meta.dir, "..")
const outdir = join(root, "dist/test")
const prefix = "/chinese-flashcard-print-app/"

await $`bun scripts/build.ts`.cwd(root).env({ ...process.env, OUTDIR: "dist/test" })

const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
        const url = new URL(req.url)
        if (!url.pathname.startsWith(prefix)) return new Response("Not found", { status: 404 })
        let path = decodeURIComponent(url.pathname.slice(prefix.length)) || "index.html"
        if (path.endsWith("/")) path += "index.html"
        if (path.split("/").includes("..")) return new Response("Bad path", { status: 400 })
        const file = Bun.file(join(outdir, path))
        return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 })
    },
})
const base = `http://127.0.0.1:${server.port}${prefix}`

let failed = false
console.log("\n▸ tests/*.test.ts")
if ((await $`bun test tests/`.cwd(root).nothrow()).exitCode !== 0) failed = true
for (const suite of ["tests/pwa-check.mjs", "tests/fixes-check.mjs", "tests/print-fit-check.mjs"]) {
    console.log(`\n▸ ${suite}`)
    const run = await $`node ${suite} ${base}`.cwd(root).nothrow()
    if (run.exitCode !== 0) failed = true
}
// Sync: two devices and a relay on this machine.
const relay = startTestRelay()
const relay2 = startTestRelay()
console.log("\n▸ tests/migrate-check.mjs")
if ((await $`node tests/migrate-check.mjs ${base}`.cwd(root).nothrow()).exitCode !== 0) failed = true

console.log("\n▸ tests/sync-check.mjs")
if ((await $`node tests/sync-check.mjs ${base} ${relay.url} ${relay2.url}`.cwd(root).nothrow()).exitCode !== 0) failed = true
relay.stop()
relay2.stop()
server.stop(true)
process.exit(failed ? 1 : 0)
