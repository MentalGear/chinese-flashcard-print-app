import { SHARDS, cleanMemory, dropHidden, liftReviews, shardId, shards, type Memory } from "./memory.ts"
// Persistent storage for collections.
//
// Collections live in IndexedDB: one record per collection, all written in a
// single transaction so a failed save never leaves half-written data behind.
// Small UI preferences (theme, font, print options) stay in localStorage.
//
// Data saved by older versions under the localStorage key
// "chinese-flashcards-v2" is migrated on first load, then kept under
// LEGACY_BACKUP_KEY in case it is ever needed for manual recovery.

import { STARTER_COLLECTIONS } from "./starters.ts"

export interface Collection {
    cards: any[]
    lastModified: number
    createdAt?: number
    /** Permanent; names can change. */
    id?: string
    /** When the name or archived state last changed. */
    metaUpdatedAt?: number
    /** Deleted card id -> when (kept a year, changes.ts, so merging doesn't bring it back). */
    deleted?: Record<string, number>
}

export interface AppState {
    collections: Record<string, Collection>
    archivedCollections: Record<string, Collection>
    currentCollection: string
    /** Deleted collection id -> when. */
    removedCollections?: Record<string, number>
    /** Study progress per word (memory.ts). */
    memory?: Memory
}

export type StorageBackend = "indexeddb" | "localstorage"

const DB_NAME = "chinese-flashcards"
const DB_VERSION = 1
const STORE_COLLECTIONS = "collections"
const STORE_META = "meta"
const META_KEY = "state"

const LEGACY_KEY = "chinese-flashcards-v2"
const LEGACY_KEY_V1 = "chinese-flashcards"
const LEGACY_BACKUP_KEY = "chinese-flashcards-v2-backup-before-indexeddb"

interface CollectionRecord {
    key: string
    name: string
    archived: boolean
    data: Collection
}

let db: IDBDatabase | null = null
let backend: StorageBackend | null = null
// Set when stored data could not be read, or another tab upgraded the
// database: saving would then overwrite data we never loaded, so it stops.
let saveBlockedReason: string | null = null

export function getBackend(): StorageBackend | null {
    return backend
}

// Maps without a prototype, so collection names like "constructor" or
// "__proto__" are ordinary keys.
const emptyMap = (): Record<string, Collection> => Object.create(null)
export function emptyState(): AppState {
    return { collections: emptyMap(), archivedCollections: emptyMap(), currentCollection: "", removedCollections: {}, memory: Object.create(null) }
}

const isTime = (v: any) => typeof v === "number" && isFinite(v) && v >= 0
// id -> time maps (deletion markers): anything else is dropped.
function cleanMarkers(v: any): Record<string, number> {
    if (!v || typeof v !== "object" || Array.isArray(v)) return {}
    return Object.fromEntries(Object.entries(v).filter(([k, t]) => CARD_ID.test(k) && isTime(t))) as Record<string, number>
}

// Card ids end up in HTML attributes and selectors: only simple ids are kept.
const CARD_ID = /^[A-Za-z0-9_-]{1,64}$/
const TEXT_FIELDS = ["pinyin", "english", "notes", "customPinyin", "customEnglish"]
function cleanCard(c: any): any | null {
    if (!c || typeof c !== "object" || typeof c.simp !== "string" || !c.simp.trim()) return null
    const card = { ...c }
    if (typeof card.id !== "string" || !CARD_ID.test(card.id)) card.id = crypto.randomUUID()
    if (card.updatedAt != null && !isTime(card.updatedAt)) delete card.updatedAt
    const hsk = Number(card.hsk)
    if (Number.isInteger(hsk) && hsk >= 1 && hsk <= 9) card.hsk = hsk
    else delete card.hsk
    for (const k of TEXT_FIELDS) if (card[k] != null && typeof card[k] !== "string") delete card[k]
    // Which dictionary meanings show, and reworded ones: kept only in the
    // shapes the editor reads (a list of indexes; index -> text).
    if (card.selectedDefs != null && !(Array.isArray(card.selectedDefs) && card.selectedDefs.every((i: any) => Number.isInteger(i) && i >= 0))) delete card.selectedDefs
    // The person's own meanings (editor.ts): a list of texts.
    if (card.ownMeanings != null) {
        if (!Array.isArray(card.ownMeanings)) delete card.ownMeanings
        else card.ownMeanings = card.ownMeanings.filter((m: any) => typeof m === "string" && m.trim())
    }
    // The card's lines in the person's order (meanings.ts): dictionary
    // indexes and own texts.
    if (card.meaningLines != null && !(Array.isArray(card.meaningLines) && card.meaningLines.every((l: any) => (Number.isInteger(l) && l >= 0) || (typeof l === "string" && l.trim())))) delete card.meaningLines
    const o = card.definitionOverrides
    if (o != null) {
        if (typeof o !== "object" || Array.isArray(o)) delete card.definitionOverrides
        else card.definitionOverrides = Object.fromEntries(Object.entries(o).filter(([k, v]) => /^\d+$/.test(k) && typeof v === "string"))
    }
    return card
}
export function cleanCollection(value: any, report = { dropped: 0 }): Collection | null {
    const cards = Array.isArray(value) ? value : Array.isArray(value?.cards) ? value.cards : null
    if (!cards) return null
    const clean = cards.map(cleanCard).filter(Boolean)
    report.dropped += cards.length - clean.length
    const num = (v: any) => (typeof v === "number" && isFinite(v) ? v : 0)
    const col: Collection = {
        ...(Array.isArray(value) ? {} : value),
        cards: clean,
        lastModified: num(value?.lastModified),
        ...(value?.createdAt ? { createdAt: num(value.createdAt) } : {}),
        deleted: cleanMarkers(value?.deleted),
    }
    if (typeof col.id !== "string" || !CARD_ID.test(col.id)) delete col.id
    if (col.metaUpdatedAt != null && !isTime(col.metaUpdatedAt)) delete col.metaUpdatedAt
    return col
}

// Accepts every shape this app has saved over time: collections as plain
// card arrays (oldest), or as { cards, lastModified, createdAt } objects.
// Every card is checked; ones that can't be used are dropped and counted.
export function normalizeState(raw: any, report = { dropped: 0 }): AppState {
    const state = emptyState()
    const convert = (src: any, dest: Record<string, Collection>) => {
        if (!src || typeof src !== "object") return
        for (const name of Object.keys(src)) {
            if (!name.trim()) continue
            const col = cleanCollection(src[name], report)
            if (col) dest[name] = col
        }
    }
    convert(raw?.collections, state.collections)
    convert(raw?.archivedCollections, state.archivedCollections)
    if (typeof raw?.currentCollection === "string") {
        state.currentCollection = raw.currentCollection
    }
    state.removedCollections = cleanMarkers(raw?.removedCollections)
    state.memory = cleanMemory(raw?.memory)
    // Progress kept on cards (older data) moves to the word (memory.ts).
    const all = [...Object.values(state.collections), ...Object.values(state.archivedCollections)]
    liftReviews(all, state.memory)
    // Hidden cards (older data) leave, keeping their edits with the word.
    dropHidden(all, state.memory)
    return state
}

function readLegacy(): AppState | null {
    try {
        const saved = localStorage.getItem(LEGACY_KEY)
        if (saved) return normalizeState(JSON.parse(saved))
        const old = localStorage.getItem(LEGACY_KEY_V1)
        if (old) {
            const state = emptyState()
            state.collections["Default"] = {
                cards: JSON.parse(old),
                lastModified: Date.now(),
            }
            return state
        }
    } catch (e) {
        console.error("Could not read saved cards from localStorage", e)
    }
    return null
}

// An open that never answers (another tab holding an old version open, a
// stuck browser) fails after this long, with a message, rather than leaving
// the page waiting for good.
const OPEN_TIMEOUT_MS = 10000
function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("IndexedDB is not available"))
            return
        }
        const timer = setTimeout(() => reject(new Error("the saved cards took too long to open")), OPEN_TIMEOUT_MS)
        const req = indexedDB.open(DB_NAME, DB_VERSION)
        req.onblocked = () => console.warn("IndexedDB open is waiting for another tab to close an older version")
        req.onupgradeneeded = () => {
            const d = req.result
            if (!d.objectStoreNames.contains(STORE_COLLECTIONS)) {
                d.createObjectStore(STORE_COLLECTIONS, { keyPath: "key" })
            }
            if (!d.objectStoreNames.contains(STORE_META)) {
                d.createObjectStore(STORE_META)
            }
        }
        req.onsuccess = () => {
            const d = req.result
            // Let a newer version of the app (in another tab) upgrade the DB.
            d.onversionchange = () => {
                d.close()
                db = null
                saveBlockedReason = "The app was updated in another tab. Reload this page to keep saving."
            }
            clearTimeout(timer)
            resolve(d)
        }
        req.onerror = () => {
            clearTimeout(timer)
            reject(req.error)
        }
    })
}

// Reads everything stored. `track` (the default) also records it as what
// is stored, for the next save's comparison; a read whose data may be
// applied later passes false and calls adoptRead() when it applies it.
function readFromDb(d: IDBDatabase, track = true): Promise<AppState | null> {
    return new Promise((resolve, reject) => {
        const tx = d.transaction([STORE_COLLECTIONS, STORE_META], "readonly")
        const metaReq = tx.objectStore(STORE_META).get(META_KEY)
        const allReq = tx.objectStore(STORE_COLLECTIONS).getAll()
        const memReqs = Array.from({ length: SHARDS }, (_, i) => tx.objectStore(STORE_META).get(shardId(i)))
        tx.oncomplete = () => {
            const meta = metaReq.result
            if (!meta) {
                resolve(null) // never written: first run with IndexedDB
                return
            }
            const raw: any = {
                collections: {},
                archivedCollections: {},
                currentCollection: meta.currentCollection || "",
                removedCollections: meta.removedCollections,
                memory: Object.assign({}, ...memReqs.map((r) => r.result ?? {})),
            }
            const seen = new Map<string, string>()
            for (const rec of allReq.result as CollectionRecord[]) {
                ;(rec.archived ? raw.archivedCollections : raw.collections)[rec.name] = rec.data
                seen.set(rec.key, JSON.stringify(rec.data))
            }
            const seenMemory = memReqs.map((r) => JSON.stringify(r.result ?? {}))
            if (track) {
                written = seen
                writtenMemory = seenMemory
            } else {
                lastRead = seen
                lastReadMemory = seenMemory
            }
            resolve(normalizeState(raw))
        }
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
    })
}

// Writes the whole state in one transaction. The value is copied when put()
// is called, so later changes to the in-memory objects don't leak in.
// What each stored record held when last read or written (key -> JSON), so
// a save writes only the collections that changed and deletes the ones that
// are gone, still in one transaction.
let written = new Map<string, string>()
let lastRead = new Map<string, string>()
// The same for the memory's parts (index = shard), in the meta store.
let writtenMemory: string[] = []
let lastReadMemory: string[] = []

function writeToDb(d: IDBDatabase, state: AppState): Promise<void> {
    return new Promise((resolve, reject) => {
        const tx = d.transaction([STORE_COLLECTIONS, STORE_META], "readwrite")
        const store = tx.objectStore(STORE_COLLECTIONS)
        const next = new Map<string, string>()
        const add = (map: Record<string, Collection>, archived: boolean) => {
            for (const name of Object.keys(map)) {
                const key = (archived ? "archived:" : "active:") + name
                const json = JSON.stringify(map[name])
                next.set(key, json)
                if (written.get(key) === json) continue
                const record: CollectionRecord = { key, name, archived, data: map[name]! }
                store.put(record)
            }
        }
        add(state.collections, false)
        add(state.archivedCollections, true)
        for (const key of written.keys()) if (!next.has(key)) store.delete(key)
        // Only the memory's parts that changed are written.
        const parts = shards(state.memory ?? {}).map((m) => JSON.stringify(m))
        parts.forEach((json, i) => {
            if (writtenMemory[i] !== json) tx.objectStore(STORE_META).put(JSON.parse(json), shardId(i))
        })
        tx.objectStore(STORE_META).put(
            {
                schema: 1,
                currentCollection: state.currentCollection,
                removedCollections: state.removedCollections ?? {},
                savedAt: Date.now(),
            },
            META_KEY,
        )
        tx.oncomplete = () => {
            written = next
            writtenMemory = parts
            announceSave()
            resolve()
        }
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
    })
}

// ── Several windows at once ─────────────────────────────────────────────
// The installed app and a browser tab can be open together. After each
// save the others are told, and reload from the database.
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("chinese-cards-data") : null
function announceSave() {
    channel?.postMessage({ type: "saved" })
}
// apply() may run later (after an edit in progress); it must call adopt()
// when it swaps the data in, so the next save compares against that data.
// Until then this window still saves against what it had loaded itself.
export function onOtherWindowSaved(apply: (state: AppState, adopt: () => void) => void) {
    channel?.addEventListener("message", async (e) => {
        if (e.data?.type !== "saved" || !db) return
        const state = await readFromDb(db, false).catch(() => null)
        if (!state) return
        const seen = lastRead
        const seenMemory = lastReadMemory
        apply(state, () => {
            written = seen
            writtenMemory = seenMemory
        })
    })
}

export async function loadState(): Promise<AppState> {
    // No IndexedDB in this browser at all: localStorage, as the app always
    // has there. IndexedDB that exists but failed to open is a failure to
    // load, not a fresh start: starting on the starter collections would
    // hide the person's cards, and what they did would be saved elsewhere.
    if (typeof indexedDB === "undefined") {
        console.warn("IndexedDB not available, using localStorage")
        backend = "localstorage"
        return readLegacy() ?? starterState()
    }
    try {
        db = await openDb()
    } catch (e) {
        saveBlockedReason = "Your saved cards could not be opened, so nothing is saved, to protect them. Reload the page to try again."
        throw e
    }
    backend = "indexeddb"

    let stored: AppState | null
    try {
        stored = await readFromDb(db)
    } catch (e) {
        saveBlockedReason = "Your saved cards could not be read, so saving is paused to protect them. Reload the page to try again."
        throw e
    }
    if (stored) return stored

    // First run with IndexedDB: bring over anything saved in localStorage.
    // A brand-new user starts with a few small collections instead.
    const legacy = readLegacy()
    const state = legacy ?? starterState()
    try {
        await writeToDb(db, state)
        if (legacy) {
            const raw = localStorage.getItem(LEGACY_KEY)
            if (raw) {
                localStorage.setItem(LEGACY_BACKUP_KEY, raw)
                localStorage.removeItem(LEGACY_KEY)
            }
            localStorage.removeItem(LEGACY_KEY_V1)
        }
    } catch (e) {
        // Keep the localStorage copy; migration is retried on next load.
        console.error("Could not move saved cards to IndexedDB", e)
    }
    return state
}

// The collections a new user finds on first start (starters.ts). Only used
// when nothing was ever saved, so deleting them doesn't bring them back.
export function starterState(now = Date.now()): AppState {
    const state = emptyState()
    STARTER_COLLECTIONS.forEach(({ name, cards }, i) => {
        // The start page lists newest first, so later ones get earlier times.
        const created = now - i
        // Fixed ids and an early change time: every device starts with the
        // same starters, so sync merges them instead of doubling them, and
        // any change made to them wins.
        state.collections[name] = {
            id: `starter-${i + 1}`,
            cards: cards.map((c, j) => ({ ...c, id: `starter-${i + 1}-${j + 1}`, addedAt: created, updatedAt: 1 })),
            lastModified: created,
            createdAt: created,
            metaUpdatedAt: 1,
            deleted: {},
        }
    })
    return state
}

export class SaveBlockedError extends Error {}

export async function saveState(state: AppState): Promise<void> {
    // Saving before the stored data is loaded would replace it with an
    // incomplete copy, so it is refused (the app is not usable until then).
    if (!backend) throw new SaveBlockedError("Not loaded yet")
    if (saveBlockedReason) throw new SaveBlockedError(saveBlockedReason)
    if (backend === "indexeddb" && db) {
        return writeToDb(db, state)
    }
    localStorage.setItem(LEGACY_KEY, JSON.stringify(state))
}

// Small records beside the cards (sync's pairing). In the meta store, so
// they live and go with the cards; in localStorage where IndexedDB isn't used.
export function readRecord<T>(key: string): Promise<T | undefined> {
    if (backend !== "indexeddb" || !db) {
        const raw = localStorage.getItem("chinese-cards-" + key)
        return Promise.resolve(raw ? JSON.parse(raw) : undefined)
    }
    const d = db
    return new Promise((resolve, reject) => {
        const req = d.transaction(STORE_META, "readonly").objectStore(STORE_META).get(key)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

/** Writes a record; undefined deletes it. */
export function writeRecord(key: string, value: unknown): Promise<void> {
    if (key === META_KEY) return Promise.reject(new Error("Reserved key"))
    if (backend !== "indexeddb" || !db) {
        if (value === undefined) localStorage.removeItem("chinese-cards-" + key)
        else localStorage.setItem("chinese-cards-" + key, JSON.stringify(value))
        return Promise.resolve()
    }
    const d = db
    return new Promise((resolve, reject) => {
        const tx = d.transaction(STORE_META, "readwrite")
        const store = tx.objectStore(STORE_META)
        if (value === undefined) store.delete(key)
        else store.put(value, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
    })
}

// Asks the browser not to clear this site's data when disk space runs low.
// Chrome grants this for installed apps; Safari on macOS currently always
// says no; Firefox would show a permission prompt, so it is only requested
// when running as an installed app.
export async function requestPersistence(): Promise<boolean> {
    try {
        if (!navigator.storage?.persist) return false
        if (await navigator.storage.persisted()) return true
        const standalone =
            window.matchMedia?.("(display-mode: standalone)").matches ||
            (navigator as any).standalone === true
        if (!standalone) return false
        return await navigator.storage.persist()
    } catch {
        return false
    }
}

export async function isPersisted(): Promise<boolean> {
    try {
        return (await navigator.storage?.persisted?.()) ?? false
    } catch {
        return false
    }
}

// ── Backup file ──────────────────────────────────────────────────────────────

const BACKUP_FORMAT = "chinese-flashcards-backup"

export function buildBackup(state: AppState, log: Record<string, unknown> = {}): string {
    return JSON.stringify(
        {
            format: BACKUP_FORMAT,
            version: 1,
            exportedAt: new Date().toISOString(),
            collections: state.collections,
            archivedCollections: state.archivedCollections,
            memory: state.memory ?? {},
            log,
        },
        null,
        2,
    )
}

export function parseBackup(text: string): { state: AppState; dropped: number; log: Record<string, unknown> } {
    const raw = JSON.parse(text)
    if (raw?.format !== BACKUP_FORMAT && !raw?.collections) {
        throw new Error("This file is not a Chinese Cards backup.")
    }
    if (typeof raw.version === "number" && raw.version > 1) {
        throw new Error("This backup was made by a newer version of the app. Update the app first.")
    }
    const report = { dropped: 0 }
    const state = normalizeState(raw, report)
    state.currentCollection = ""
    // The review log is checked part by part where it is merged (reviewlog.ts).
    const log = raw.log && typeof raw.log === "object" && !Array.isArray(raw.log) ? raw.log : {}
    return { state, dropped: report.dropped, log }
}

