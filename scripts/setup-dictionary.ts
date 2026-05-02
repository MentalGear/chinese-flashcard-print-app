#!/usr/bin/env bun
// Copies HSK JSON files from node_modules to static/dictionary/ for static serving.
// Run once after `bun install`: bun run setup:dictionary

import { existsSync, mkdirSync, copyFileSync, readdirSync } from 'fs'
import { join } from 'path'

const SRC = join(import.meta.dir, '../node_modules/@chinese-learning/chinese-dictionary/data/hsk')
const DEST = join(import.meta.dir, '../static/dictionary')

if (!existsSync(SRC)) {
	console.error('Source not found. Run `bun install` first.')
	process.exit(1)
}

mkdirSync(DEST, { recursive: true })

const files = readdirSync(SRC).filter(f => /^dictionary-hsk\d+\.json$/.test(f))
for (const file of files) {
	copyFileSync(join(SRC, file), join(DEST, file))
	console.log(`  copied ${file}`)
}

console.log(`\nDictionary files copied to static/dictionary/ (${files.length} files)`)
