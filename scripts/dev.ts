// Development server. Same as `bun index.html`, but also serves sw.js, which
// the plain HTML dev server answers with the page itself (so the service
// worker failed to register).
import index from "../index.html"
import { join } from "node:path"

const root = join(import.meta.dir, "..")
const port = Number(process.env.PORT || 3000)

const server = Bun.serve({
    port,
    development: true,
    routes: {
        "/": index,
        "/index.html": index,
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
