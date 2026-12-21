// A minimal Nostr relay for tests: keeps events in memory, replaces
// parameterized-replaceable ones (kinds 30000–39999) by (pubkey, kind, d),
// checks signatures, answers REQ with stored events then EOSE, and passes
// new events to matching subscriptions.
//
//   const relay = startTestRelay()   // relay.url is ws://127.0.0.1:PORT
//   relay.stop()
import { verifyEvent } from "nostr-tools/pure"
import type { ServerWebSocket } from "bun"

interface Filter {
    kinds?: number[]
    authors?: string[]
    since?: number
}

export function startTestRelay(opts: { maxEventBytes?: number } = {}) {
    const events = new Map<string, any>()
    const subs = new Map<ServerWebSocket<unknown>, Map<string, Filter>>()
    const matches = (f: Filter, e: any) =>
        (!f.kinds || f.kinds.includes(e.kind)) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.since || e.created_at >= f.since)
    const keyOf = (e: any) =>
        e.kind >= 30000 && e.kind < 40000 ? `${e.pubkey}:${e.kind}:${e.tags.find((t: string[]) => t[0] === "d")?.[1] ?? ""}` : e.id
    let received = 0

    const server = Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(req, srv) {
            // For tests: GET /count, POST /wipe (forget everything and drop
            // every connection, like a relay that lost its data).
            const path = new URL(req.url).pathname
            if (path === "/count") return new Response(String(events.size))
            if (path === "/wipe" && req.method === "POST") {
                events.clear()
                for (const ws of subs.keys()) ws.close()
                return new Response("wiped")
            }
            return srv.upgrade(req) ? undefined : new Response("relay", { status: 426 })
        },
        websocket: {
            open(ws) {
                subs.set(ws, new Map())
            },
            close(ws) {
                subs.delete(ws)
            },
            message(ws, raw) {
                const msg = JSON.parse(String(raw))
                if (msg[0] === "EVENT") {
                    const e = msg[1]
                    received++
                    const refuse = (why: string) => void ws.send(JSON.stringify(["OK", e.id, false, why]))
                    if (opts.maxEventBytes && String(raw).length > opts.maxEventBytes) return refuse("invalid: too large")
                    if (!verifyEvent(e)) return refuse("invalid: bad signature")
                    const key = keyOf(e)
                    const old = events.get(key)
                    if (!old || old.created_at < e.created_at || (old.created_at === e.created_at && old.id > e.id)) {
                        events.set(key, e)
                        for (const [other, list] of subs) for (const [id, f] of list) if (matches(f, e)) other.send(JSON.stringify(["EVENT", id, e]))
                    }
                    ws.send(JSON.stringify(["OK", e.id, true, ""]))
                } else if (msg[0] === "REQ") {
                    const [, id, ...filters] = msg
                    subs.get(ws)!.set(id, filters[0] ?? {})
                    for (const e of events.values()) if (filters.some((f: Filter) => matches(f, e))) ws.send(JSON.stringify(["EVENT", id, e]))
                    ws.send(JSON.stringify(["EOSE", id]))
                } else if (msg[0] === "CLOSE") subs.get(ws)?.delete(msg[1])
            },
        },
    })
    return {
        url: `ws://127.0.0.1:${server.port}`,
        events: () => [...events.values()],
        received: () => received,
        stop: () => server.stop(true),
    }
}
