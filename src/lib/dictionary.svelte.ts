/**
 * Progressive HSK dictionary loader.
 *
 * Strategy (ported from chinese-learning-app dictionaryLoadStore):
 *   1. Always load HSK 1 immediately (~2.2 MB, ~4k entries).
 *   2. Detect connection quality:
 *      - WiFi / good → load HSK 2–6 silently in background.
 *      - Cellular / saveData / slow → load HSK 2, then prompt before 3–6.
 *   3. Entries are accumulated reactively — search updates live as levels load.
 *
 * JSON files must be served from /dictionary/dictionary-hsk{n}.json.
 * Run `bun run setup:dictionary` to copy them from node_modules.
 */

import { browser } from '$app/environment'

export type DictEntry = {
	id: number
	char_content: string
	type?: string
	pinyin: string | null
	gloss: string | null
	hsk_level: number
	prominence?: number
	detail?: Record<string, unknown> | null
	components?: unknown[]
	lexical?: Array<{ source: string; pinyin: string | null; simp_trad?: string | null; definitions: string[] }>
}

// ─── Reactive state ───────────────────────────────────────────────────────────

let entries = $state<DictEntry[]>([])
let loadedLevels = $state<Set<number>>(new Set())
let loadingLevel = $state<number | null>(null)
let totalLoaded = $state(0)
let needsWifiConfirm = $state(false)
let fullyLoaded = $state(false)
let loadError = $state(false)

const ALL_LEVELS = [1, 2, 3, 4, 5, 6] as const
const AUTO_LEVELS_CELLULAR = [1, 2] as const

// ─── Network detection ────────────────────────────────────────────────────────

type NetworkInfo = { effectiveType?: string; saveData?: boolean; type?: string }

function isGoodConnection(): boolean {
	if (!browser) return true
	const conn = (navigator as Navigator & { connection?: NetworkInfo }).connection
	if (!conn) return true
	if (conn.saveData) return false
	if (conn.type === 'wifi' || conn.type === 'ethernet') return true
	if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') return false
	return true
}

// ─── Loader ──────────────────────────────────────────────────────────────────

async function fetchLevel(level: number): Promise<DictEntry[]> {
	const res = await fetch(`/dictionary/dictionary-hsk${level}.json`)
	if (!res.ok) throw new Error(`Failed to load HSK ${level}: ${res.status}`)
	return res.json()
}

async function loadLevel(level: number) {
	if (loadedLevels.has(level)) return
	loadingLevel = level
	try {
		const data = await fetchLevel(level)
		const existing = new Set(entries.map(e => e.char_content + '|' + (e.pinyin ?? '')))
		const fresh = data.filter(e => !existing.has(e.char_content + '|' + (e.pinyin ?? '')))
		entries = [...entries, ...fresh]
		loadedLevels = new Set([...loadedLevels, level])
		totalLoaded = entries.length
	} catch (err) {
		console.warn(`Dictionary: failed to load HSK ${level}`, err)
		loadError = true
	} finally {
		if (loadingLevel === level) loadingLevel = null
	}
}

async function loadSequentially(levels: readonly number[]) {
	for (const level of levels) await loadLevel(level)
}

// ─── Init ─────────────────────────────────────────────────────────────────────

let initStarted = false

export async function initDictionary() {
	if (!browser || initStarted) return
	initStarted = true

	if (isGoodConnection()) {
		await loadSequentially(ALL_LEVELS)
	} else {
		await loadSequentially(AUTO_LEVELS_CELLULAR)
		needsWifiConfirm = true
	}
	// Set fullyLoaded based on how many levels actually loaded, not just whether all were attempted
	fullyLoaded = ALL_LEVELS.every(l => loadedLevels.has(l))
}

export async function loadRemainingLevels() {
	needsWifiConfirm = false
	const remaining = ALL_LEVELS.filter(l => !loadedLevels.has(l))
	await loadSequentially(remaining)
	fullyLoaded = true
}

export function dismissWifiConfirm() { needsWifiConfirm = false }

export function requestDownload() {
	const remaining = ALL_LEVELS.filter(l => !loadedLevels.has(l))
	if (!remaining.length) return
	isGoodConnection() ? loadRemainingLevels() : (needsWifiConfirm = true)
}

// ─── Getters ──────────────────────────────────────────────────────────────────

export function getAllEntries(): DictEntry[] { return entries }
export function getLoadedLevels(): Set<number> { return loadedLevels }
export function getLoadingLevel(): number | null { return loadingLevel }
export function getTotalLoaded(): number { return totalLoaded }
export function getNeedsWifiConfirm(): boolean { return needsWifiConfirm }
export function getIsFullyLoaded(): boolean { return fullyLoaded }
export function getLoadError(): boolean { return loadError }
export function getLoadProgress(): number { return loadedLevels.size / ALL_LEVELS.length }

export function lookupByChar(char: string): DictEntry | null {
	return entries.find(e => e.char_content === char) ?? null
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function getDefinitions(entry: DictEntry): string[] {
	if (!entry.lexical?.length) return entry.gloss ? [entry.gloss] : []
	const seen = new Set<string>()
	const defs: string[] = []
	for (const lex of entry.lexical) {
		for (const d of lex.definitions) {
			if (!seen.has(d)) { seen.add(d); defs.push(d) }
		}
	}
	return defs.length ? defs : entry.gloss ? [entry.gloss] : []
}

const STRIP_MAP: Record<string, string> = {
	ā: 'a', á: 'a', ǎ: 'a', à: 'a',
	ē: 'e', é: 'e', ě: 'e', è: 'e',
	ī: 'i', í: 'i', ǐ: 'i', ì: 'i',
	ō: 'o', ó: 'o', ǒ: 'o', ò: 'o',
	ū: 'u', ú: 'u', ǔ: 'u', ù: 'u',
	ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü'
}

export function stripTones(s: string): string {
	return s.split('').map(ch => STRIP_MAP[ch] ?? ch).join('')
}

export { isGoodConnection }
