// Persistent storage for collections.
//
// Collections live in IndexedDB: one record per collection, all written in a
// single transaction so a failed save never leaves half-written data behind.
// Small UI preferences (theme, font, print options) stay in localStorage.
//
// Data saved by older versions under the localStorage key
// "chinese-flashcards-v2" is migrated on first load, then kept under
// LEGACY_BACKUP_KEY in case it is ever needed for manual recovery.

export interface Collection {
    cards: any[]
    lastModified: number
    createdAt?: number
}

export interface AppState {
    collections: Record<string, Collection>
    archivedCollections: Record<string, Collection>
    currentCollection: string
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
let resolveReady!: () => void
const ready = new Promise<void>((r) => (resolveReady = r))

export function getBackend(): StorageBackend | null {
    return backend
}

export function emptyState(): AppState {
    return { collections: {}, archivedCollections: {}, currentCollection: "" }
}

// Accepts every shape this app has saved over time: collections as plain
// card arrays (oldest), or as { cards, lastModified, createdAt } objects.
export function normalizeState(raw: any): AppState {
    const state = emptyState()
    const convert = (src: any, dest: Record<string, Collection>) => {
        if (!src || typeof src !== "object") return
        for (const name of Object.keys(src)) {
            const value = src[name]
            if (Array.isArray(value)) {
                dest[name] = { cards: value, lastModified: 0 }
            } else if (value && Array.isArray(value.cards)) {
                dest[name] = value
            }
        }
    }
    convert(raw?.collections, state.collections)
    convert(raw?.archivedCollections, state.archivedCollections)
    if (typeof raw?.currentCollection === "string") {
        state.currentCollection = raw.currentCollection
    }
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

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("IndexedDB is not available"))
            return
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION)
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
            d.onversionchange = () => d.close()
            resolve(d)
        }
        req.onerror = () => reject(req.error)
    })
}

function readFromDb(d: IDBDatabase): Promise<AppState | null> {
    return new Promise((resolve, reject) => {
        const tx = d.transaction([STORE_COLLECTIONS, STORE_META], "readonly")
        const metaReq = tx.objectStore(STORE_META).get(META_KEY)
        const allReq = tx.objectStore(STORE_COLLECTIONS).getAll()
        tx.oncomplete = () => {
            const meta = metaReq.result
            if (!meta) {
                resolve(null) // never written: first run with IndexedDB
                return
            }
            const state = emptyState()
            state.currentCollection = meta.currentCollection || ""
            for (const rec of allReq.result as CollectionRecord[]) {
                const target = rec.archived
                    ? state.archivedCollections
                    : state.collections
                target[rec.name] = rec.data
            }
            resolve(state)
        }
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
    })
}

// Writes the whole state in one transaction. The value is copied when put()
// is called, so later changes to the in-memory objects don't leak in.
function writeToDb(d: IDBDatabase, state: AppState): Promise<void> {
    return new Promise((resolve, reject) => {
        const tx = d.transaction([STORE_COLLECTIONS, STORE_META], "readwrite")
        const store = tx.objectStore(STORE_COLLECTIONS)
        store.clear()
        const add = (map: Record<string, Collection>, archived: boolean) => {
            for (const name of Object.keys(map)) {
                const record: CollectionRecord = {
                    key: (archived ? "archived:" : "active:") + name,
                    name,
                    archived,
                    data: map[name]!,
                }
                store.put(record)
            }
        }
        add(state.collections, false)
        add(state.archivedCollections, true)
        tx.objectStore(STORE_META).put(
            {
                schema: 1,
                currentCollection: state.currentCollection,
                savedAt: Date.now(),
            },
            META_KEY,
        )
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
    })
}

export async function loadState(): Promise<AppState> {
    try {
        try {
            db = await openDb()
        } catch (e) {
            console.warn("IndexedDB unavailable, using localStorage", e)
            backend = "localstorage"
            return readLegacy() ?? emptyState()
        }
        backend = "indexeddb"

        const stored = await readFromDb(db)
        if (stored) return stored

        // First run with IndexedDB: bring over anything saved in localStorage.
        const legacy = readLegacy()
        const state = legacy ?? emptyState()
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
    } finally {
        resolveReady()
    }
}

export async function saveState(state: AppState): Promise<void> {
    if (!backend) {
        // Called before loadState() finished: snapshot now, write once ready.
        const snapshot = structuredClone(state)
        await ready
        return saveState(snapshot)
    }
    if (backend === "indexeddb" && db) {
        return writeToDb(db, state)
    }
    localStorage.setItem(LEGACY_KEY, JSON.stringify(state))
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

export function buildBackup(state: AppState): string {
    return JSON.stringify(
        {
            format: BACKUP_FORMAT,
            version: 1,
            exportedAt: new Date().toISOString(),
            collections: state.collections,
            archivedCollections: state.archivedCollections,
        },
        null,
        2,
    )
}

export function parseBackup(text: string): AppState {
    const raw = JSON.parse(text)
    if (raw?.format !== BACKUP_FORMAT && !raw?.collections) {
        throw new Error("This file is not a Chinese Cards backup.")
    }
    const state = normalizeState(raw)
    state.currentCollection = ""
    return state
}

// Adds imported collections next to existing ones. A name that already
// exists gets " (imported)" appended, so nothing is overwritten.
export function mergeInto(target: AppState, incoming: AppState): number {
    let count = 0
    const taken = (name: string) =>
        name in target.collections || name in target.archivedCollections
    const uniqueName = (name: string) => {
        if (!taken(name)) return name
        let candidate = `${name} (imported)`
        let n = 2
        while (taken(candidate)) candidate = `${name} (imported ${n++})`
        return candidate
    }
    const merge = (
        src: Record<string, Collection>,
        dest: Record<string, Collection>,
    ) => {
        for (const name of Object.keys(src)) {
            dest[uniqueName(name)] = src[name]!
            count++
        }
    }
    merge(incoming.collections, target.collections)
    merge(incoming.archivedCollections, target.archivedCollections)
    return count
}
