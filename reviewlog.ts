// ── The review log: how much was studied, day by day ───────────────────────
// Each answer adds one to its day's count: again, hard, good, easy, and new
// for a word studied for the first time. A rated answer (one that moved its
// word's schedule) is also kept on its own, in the part's history (`ans`),
// so the schedule can be rebuilt from both devices' answers (history.ts).
//
// Kept in parts of one month for one device (log-<device>-<YYYY-MM>), in the
// database's meta store, and synced as such. Only its own device writes a
// part, and its counts only grow, so two copies of a part merge by taking
// the larger count of each (a grow-only counter): no conflict is possible.
// Two windows on one device both write the same part; each answer is added
// inside one database transaction, so their counts add up rather than one
// overwriting the other.
import type { Answer } from "./review.ts"

export type Counts = [again: number, hard: number, good: number, easy: number, fresh: number]
/** One rated answer (it moved its word's schedule): when (seconds since
 *  1970), the word (memory.ts wordKey), the grade (0 again … 3 easy), and
 *  whether it was the word's first sight. The history the schedule is
 *  rebuilt from (history.ts), so two devices' answers both count. */
export type Entry = [second: number, word: string, grade: number, fresh: 0 | 1]
export type LogPart = { device: string; month: string; days: Record<string, Counts>; ans?: Entry[] }
export type Log = Record<string, LogPart>

const ANSWER_INDEX: Record<Answer, number> = { again: 0, hard: 1, good: 2, easy: 3 }
const FRESH = 4
const DEVICE_KEY = "chinese-cards-device"
const FALLBACK_KEY = "chinese-cards-log" // when IndexedDB is unavailable

export const isLogId = (id: string) => /^log-[a-z0-9]{4,32}-\d{4}-\d{2}$/.test(id)
export const logId = (device: string, month: string) => `log-${device}-${month}`

/** This device's id (random, kept in localStorage; shared by its windows). */
export function deviceId(): string {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id || !/^[a-z0-9]{4,32}$/.test(id)) {
        id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12)
        localStorage.setItem(DEVICE_KEY, id)
    }
    return id
}

const pad = (n: number) => String(n).padStart(2, "0")
/** The local study day (from 04:00): month "YYYY-MM" and day "DD". */
export function dayOf(d: Date): { month: string; day: string } {
    // the study day (review.ts DAY_STARTS_AT): before 04:00 is still yesterday
    const s = new Date(d.getTime() - 4 * 3600e3)
    return { month: `${s.getFullYear()}-${pad(s.getMonth() + 1)}`, day: pad(s.getDate()) }
}

const count = (v: any) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.floor(v) : 0)
/** A part in the shape this app writes, or null. */
export function cleanPart(raw: any, id?: string): LogPart | null {
    if (!raw || typeof raw !== "object" || typeof raw.device !== "string" || typeof raw.month !== "string") return null
    if (!/^[a-z0-9]{4,32}$/.test(raw.device) || !/^\d{4}-\d{2}$/.test(raw.month)) return null
    if (id && id !== logId(raw.device, raw.month)) return null
    const days: Record<string, Counts> = {}
    for (const [d, v] of Object.entries(raw.days ?? {})) {
        if (!/^\d{2}$/.test(d) || !Array.isArray(v)) continue
        days[d] = [0, 1, 2, 3, 4].map((i) => count(v[i])) as Counts
    }
    const ans = Array.isArray(raw.ans) ? raw.ans.filter(isEntry) : []
    return ans.length ? { device: raw.device, month: raw.month, days, ans } : { device: raw.device, month: raw.month, days }
}
const isEntry = (e: any): e is Entry =>
    Array.isArray(e) && e.length === 4 && Number.isInteger(e[0]) && e[0] > 0 && typeof e[1] === "string" && e[1].length < 200 && [0, 1, 2, 3].includes(e[2]) && (e[3] === 0 || e[3] === 1)
const entryKey = (e: Entry) => `${e[0]}|${e[1]}|${e[2]}`
/** Two copies' histories: every answer either holds, once, in time order. */
export function unionEntries(a: Entry[] = [], b: Entry[] = []): Entry[] {
    const seen = new Map<string, Entry>()
    for (const e of [...a, ...b]) if (!seen.has(entryKey(e))) seen.set(entryKey(e), e)
    return [...seen.values()].sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0))
}
/** Two copies of a part: the larger count of each day and kind. */
export function mergePart(a: LogPart, b: LogPart): LogPart {
    const days: Record<string, Counts> = { ...a.days }
    for (const [d, v] of Object.entries(b.days)) {
        const had = days[d]
        days[d] = had ? (had.map((x, i) => Math.max(x, v[i]!)) as Counts) : [...v]
    }
    const ans = unionEntries(a.ans, b.ans)
    return ans.length ? { device: a.device, month: a.month, days, ans } : { device: a.device, month: a.month, days }
}
const samePart = (a: LogPart | undefined, b: LogPart) => !!a && JSON.stringify(a.days) === JSON.stringify(b.days) && (a.ans?.length ?? 0) === (b.ans?.length ?? 0)

// ── Held here, stored in the database ──────────────────────────────────────
let log: Log = {}
export const currentLog = (): Log => log
const listeners = new Set<() => void>()
/** Called after the log changes (an answer, or a part from elsewhere). */
export function onLogChange(f: () => void) {
    listeners.add(f)
}
const changed = () => listeners.forEach((f) => f())
// Other windows of this device hear of each change and read the log again.
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("chinese-cards-log") : null
channel?.addEventListener("message", () => {
    void loadLog().then(changed)
})
const tellOtherWindows = () => channel?.postMessage("changed")

let dbPromise: Promise<IDBDatabase | null> | null = null
function database(): Promise<IDBDatabase | null> {
    dbPromise ??= new Promise((resolve) => {
        try {
            const req = indexedDB.open("chinese-flashcards", 1)
            // The database is created and upgraded by storage.ts; opened here
            // only once it exists.
            req.onupgradeneeded = () => {
                req.transaction?.abort()
                resolve(null)
            }
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => resolve(null)
        } catch {
            resolve(null)
        }
    })
    return dbPromise
}
const META = "meta"
const range = () => IDBKeyRange.bound("log-", "log-\uffff")

function readFallback(): Log {
    try {
        const raw = JSON.parse(localStorage.getItem(FALLBACK_KEY) || "{}")
        const out: Log = {}
        for (const [id, p] of Object.entries(raw)) {
            const part = cleanPart(p, id)
            if (part) out[id] = part
        }
        return out
    } catch (err) {
        console.warn("Review log: the stored copy could not be read", err)
        return {}
    }
}

/** Reads every part stored (after storage.ts has opened the database). */
export async function loadLog(): Promise<Log> {
    const d = await database()
    if (!d) return (log = readFallback())
    log = await new Promise<Log>((resolve) => {
        const tx = d.transaction(META, "readonly")
        const keys = tx.objectStore(META).getAllKeys(range())
        const values = tx.objectStore(META).getAll(range())
        tx.oncomplete = () => {
            const out: Log = {}
            keys.result.forEach((k, i) => {
                const part = cleanPart(values.result[i], String(k))
                if (part) out[String(k)] = part
            })
            resolve(out)
        }
        tx.onerror = () => {
            console.warn("Review log: reading failed", tx.error)
            resolve({})
        }
    })
    return log
}

// One part, changed by `update` inside one transaction (so two windows'
// changes both land), then held here.
async function changePart(id: string, empty: () => LogPart, update: (p: LogPart) => LogPart): Promise<void> {
    const d = await database()
    if (!d) {
        const all = readFallback()
        all[id] = update(all[id] ?? empty())
        localStorage.setItem(FALLBACK_KEY, JSON.stringify(all))
        log = all
        changed()
        return
    }
    await new Promise<void>((resolve) => {
        const tx = d.transaction(META, "readwrite")
        const store = tx.objectStore(META)
        const req = store.get(id)
        req.onsuccess = () => {
            const before = cleanPart(req.result, id) ?? empty()
            const after = update(before)
            if (!samePart(cleanPart(req.result, id) ?? undefined, after)) store.put(after, id)
            log = { ...log, [id]: after }
        }
        tx.oncomplete = () => {
            tellOtherWindows()
            resolve()
        }
        tx.onerror = () => {
            console.warn("Review log: writing failed", tx.error)
            resolve()
        }
    })
    changed()
}

/** Counts an answer on this device's day. `fresh`: the word's first study. */
export function logAnswer(answer: Answer, fresh: boolean, now = new Date(), word?: string): Promise<void> {
    const device = deviceId()
    const { month, day } = dayOf(now)
    return changePart(
        logId(device, month),
        () => ({ device, month, days: {} }),
        (p) => {
            const c = [...(p.days[day] ?? [0, 0, 0, 0, 0])] as Counts
            const i = ANSWER_INDEX[answer]
            c[i] = (c[i] ?? 0) + 1
            if (fresh) c[FRESH] += 1
            // a rated answer (word given) joins the history
            const ans = word ? unionEntries(p.ans, [[Math.floor(now.getTime() / 1000), word, ANSWER_INDEX[answer], fresh ? 1 : 0]]) : p.ans
            return { ...p, days: { ...p.days, [day]: c }, ...(ans?.length ? { ans } : {}) }
        },
    )
}

/** A part from another device or a backup, merged into the stored one. */
export async function mergeIncomingPart(raw: any, id: string): Promise<boolean> {
    const part = cleanPart(raw, id)
    if (!part || samePart(log[id], mergePart(log[id] ?? part, part))) return false
    await changePart(id, () => ({ device: part.device, month: part.month, days: {} }), (p) => mergePart(p, part))
    return true
}
