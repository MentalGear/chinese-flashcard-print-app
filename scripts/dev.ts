// Development server. Same as `bun index.html`, but also serves sw.js, which
// the plain HTML dev server answers with the page itself (so the service
// worker failed to register).
import index from "../index.html"
import { join } from "node:path"

const root = join(import.meta.dir, "..")
const port = Number(process.env.PORT || 3000)
let workerJs: Promise<string> | undefined

const server = Bun.serve({
    port,
    development: true,
    routes: {
        "/": index,
        "/index.html": index,
        // The dictionary worker (dictionary.ts), built on first request.
        "/dictionary-worker.js": async () => {
            workerJs ??= Bun.build({ entrypoints: [join(root, "dictionary-worker.ts")], target: "browser" }).then((r) => r.outputs[0]!.text())
            return new Response(await workerJs, { headers: { "Content-Type": "text/javascript; charset=utf-8" } })
        },
        "/sw.js": () =>
            new Response(Bun.file(join(root, "sw.js")), {
                headers: {
                    "Content-Type": "text/javascript; charset=utf-8",
                    "Cache-Control": "no-cache",
                },
            }),
    },
})

console.log(`Dev server: ${server.url}`)
