// A small Nostr relay client: one WebSocket per relay, reconnecting with
// backoff, one subscription, and publishing with the relay's OK awaited.
// (nostr-tools' pool does more than sync needs; this keeps the status of
// each relay easy to show.)

export interface NostrEvent {
    id: string
    pubkey: string
    created_at: number
    kind: number
    tags: string[][]
    content: string
    sig: string
}

export type RelayStatus = "connecting" | "connected" | "offline"

export interface RelayHandlers {
    /** Each event the subscription delivers (from any relay; may repeat). */
    onEvent(event: NostrEvent, relay: string): void
    /** A relay has sent everything it had stored ("EOSE"). */
    onStored(relay: string): void
    onStatus(relay: string, status: RelayStatus, detail?: string): void
}

const SUB_ID = "cards"

class Relay {
    ws: WebSocket | null = null
    status: RelayStatus = "offline"
    detail = ""
    private retry = 0
    private timer: ReturnType<typeof setTimeout> | null = null
    private waiting = new Map<string, (ok: boolean, msg: string) => void>()
    private closed = false

    constructor(
        readonly url: string,
        private filter: object,
        private h: RelayHandlers,
    ) {}

    open() {
        if (this.closed) return
        this.set("connecting")
        let ws: WebSocket
        try {
            ws = new WebSocket(this.url)
        } catch (err) {
            this.set("offline", (err as Error).message)
            this.later()
            return
        }
        this.ws = ws
        ws.onopen = () => {
            this.retry = 0
            this.set("connected")
            ws.send(JSON.stringify(["REQ", SUB_ID, this.filter]))
        }
        ws.onmessage = (e) => this.message(e.data)
        ws.onclose = () => {
            if (this.ws !== ws) return
            this.ws = null
            for (const done of this.waiting.values()) done(false, "connection closed")
            this.waiting.clear()
            this.set("offline", this.detail || "connection closed")
            this.later()
        }
        ws.onerror = () => {
            this.detail = "could not connect"
        }
    }

    private later() {
        if (this.closed || this.timer) return
        // 2 s, 4 s, ... up to 5 minutes; sooner when the browser comes online.
        const wait = Math.min(300000, 2000 * 2 ** this.retry++)
        this.timer = setTimeout(() => {
            this.timer = null
            this.open()
        }, wait)
    }

    reconnectNow() {
        if (this.closed || this.status !== "offline") return
        if (this.timer) clearTimeout(this.timer)
        this.timer = null
        this.retry = 0
        this.open()
    }

    private set(status: RelayStatus, detail = "") {
        this.status = status
        this.detail = detail
        this.h.onStatus(this.url, status, detail)
    }

    private message(data: unknown) {
        let msg: any
        try {
            msg = JSON.parse(String(data))
        } catch (err) {
            console.warn("Sync: unreadable message from", this.url, err)
            return
        }
        if (!Array.isArray(msg)) return
        const [type, a, b, c] = msg
        if (type === "EVENT" && a === SUB_ID && b && typeof b === "object") this.h.onEvent(b, this.url)
        else if (type === "EOSE" && a === SUB_ID) this.h.onStored(this.url)
        else if (type === "OK" && typeof a === "string") {
            this.waiting.get(a)?.(!!b, String(c ?? ""))
            this.waiting.delete(a)
        } else if (type === "CLOSED" && a === SUB_ID) this.set(this.status, `subscription closed: ${b}`)
        else if (type === "NOTICE") console.info("Sync: relay notice from", this.url, a)
    }

    publish(event: NostrEvent): Promise<{ ok: boolean; message: string }> {
        const ws = this.ws
        if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve({ ok: false, message: "not connected" })
        return new Promise((resolve) => {
            const t = setTimeout(() => {
                this.waiting.delete(event.id)
                resolve({ ok: false, message: "no answer" })
            }, 10000)
            this.waiting.set(event.id, (ok, message) => {
                clearTimeout(t)
                resolve({ ok, message })
            })
            ws.send(JSON.stringify(["EVENT", event]))
        })
    }

    close() {
        this.closed = true
        if (this.timer) clearTimeout(this.timer)
        const ws = this.ws
        this.ws = null
        try {
            ws?.close()
        } catch (err) {
            console.warn("Sync: closing", this.url, err)
        }
        this.status = "offline"
    }
}

export class RelaySet {
    private relays: Relay[]
    // Back online, or back from the background (phones close sockets there):
    // try at once rather than wait out the backoff.
    private online = () => this.relays.forEach((r) => r.reconnectNow())
    private visible = () => {
        if (document.visibilityState === "visible") this.online()
    }

    constructor(urls: string[], filter: object, handlers: RelayHandlers) {
        this.relays = urls.map((u) => new Relay(u, filter, handlers))
        this.relays.forEach((r) => r.open())
        globalThis.addEventListener?.("online", this.online)
        globalThis.document?.addEventListener("visibilitychange", this.visible)
    }

    status(): { url: string; status: RelayStatus; detail: string }[] {
        return this.relays.map((r) => ({ url: r.url, status: r.status, detail: r.detail }))
    }

    /** Sends to every connected relay (or only `to`); returns the relays that stored it. */
    async publish(event: NostrEvent, to?: string[]): Promise<string[]> {
        const targets = to ? this.relays.filter((r) => to.includes(r.url)) : this.relays
        const results = await Promise.all(targets.map((r) => r.publish(event)))
        results.forEach((r, i) => {
            if (!r.ok && r.message !== "not connected") console.warn("Sync: relay refused an event:", targets[i]!.url, r.message)
        })
        return targets.filter((_, i) => results[i]!.ok).map((r) => r.url)
    }

    close() {
        globalThis.removeEventListener?.("online", this.online)
        globalThis.document?.removeEventListener("visibilitychange", this.visible)
        this.relays.forEach((r) => r.close())
    }
}
