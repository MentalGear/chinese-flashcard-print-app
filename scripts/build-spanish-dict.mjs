#!/usr/bin/env node
/**
 * Build scripts/build-spanish-dict.mjs
 * Fetches doozan/spanish_data (CC-BY-4.0) and generates
 * src/lib/language-packs/spanish-dict.json
 *
 * Format out: [{ en: string, es: string, level: 1..6 }]
 *   en    = English gloss (front of flashcard)
 *   es    = Spanish lemma (back of flashcard)
 *   level = 1 (A1) … 6 (C2), mapped from frequency rank
 */

import { writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

const FREQ_URL = 'https://raw.githubusercontent.com/doozan/spanish_data/master/frequency.csv'
const DICT_URL = 'https://raw.githubusercontent.com/doozan/spanish_data/master/es-en.data'
const OUT_PATH = join(__dirname, '../src/lib/language-packs/spanish-dict.json')

// Max frequency rank to include (beyond = too obscure for flashcards)
const MAX_RANK = 10000

// Approx CEFR bands from frequency rank
function rankToLevel(rank) {
  if (rank <= 500)  return 1  // A1
  if (rank <= 1500) return 2  // A2
  if (rank <= 3000) return 3  // B1
  if (rank <= 5000) return 4  // B2
  if (rank <= 8000) return 5  // C1
  return 6                    // C2
}

// POS tags to include as vocabulary cards
const CONTENT_POS = new Set(['n', 'v', 'adj', 'adv', 'num', 'prop', 'phrase', 'interj'])

// Gloss patterns that indicate grammatical descriptions rather than vocabulary
const SKIP_GLOSS_RE = /^(forms?( the| a)?|indicating |used (to|as|with|for)|suffix|prefix|abbreviation of|obsolete |archaic |pronunciation spelling|variant of|alternative (form|spelling)|(masculine |feminine |neuter )?(plural|singular|diminutive|augmentative|comparative|superlative|imperative|past tense|past participle|present participle) of|feminine of|masculine of|ellipsis of|contraction of|clipping of|short for|initialism of|misspelling of|eye dialect of|letter:|named after|translated as|synonym of|inflection of|conjugation of|gerund of|nominalization of|equivalent of)/i

// Returns zero, one, or multiple cleaned gloss strings from a raw Wiktionary gloss.
// Commas/semicolons in Wiktionary entries separate synonymous translations
// ("hello, hi, hey") — we split those so each becomes an EN key.
function extractGlosses(raw) {
  if (raw.includes('{{') || raw.includes('[[')) return []
  // Skip example-qualified glosses — paren-stripping would produce false translations
  if (raw.includes('(e.g.') || raw.includes('(i.e.')) return []

  // Strip leading parenthetical qualifier: "(informal) house" → "house"
  let g = raw.replace(/^\s*\([^)]*\)\s*/, '').trim()
  // Strip trailing parenthetical note: "house (building)" → "house"
  g = g.replace(/\s*\([^)]*\)\s*$/, '').trim()

  // Split comma- or semicolon-separated synonyms into individual glosses.
  // Quality guard: if any part is >2 words the list is probably a paraphrase
  // ("to go out with, see, be dating") — take only the first part in that case.
  // Otherwise cap at 2 items to avoid tertiary meanings from long synonym lists.
  let parts
  if (g.includes(',') || g.includes(';')) {
    const split = g.split(/[,;]\s*/).map(p => p.trim()).filter(Boolean)
    if (split.some(p => p.split(/\s+/).length > 2)) {
      parts = split.slice(0, 1)
    } else {
      parts = split.slice(0, 2)
    }
  } else {
    parts = [g]
  }

  return parts.map(p => {
    // Strip leading qualifier on each part: “(female) musician” → “musician”
    p = p.replace(/^\s*\([^)]*\)\s*/, '').trim()
    // Strip trailing parenthetical
    p = p.replace(/\s*\([^)]*\)\s*$/, '').trim()
    if (!p) return null
    // Normalize verb infinitives to bare form: “to eat” → “eat”
    if (p.startsWith('to ')) p = p.slice(3).trim()
    if (!p) return null
    // Skip entries containing any quote characters (ASCII or typographic)
    // Quotes in Wiktionary glosses always indicate usage examples, not translations
    if (/[“’`””’’«»]/.test(p)) return null
    // Skip Wiktionary square-bracket markup: "[+en ...]"
    if (p.includes('[') || p.includes(']')) return null
    // Skip any remaining parentheses — mid-phrase placeholders like "(someone)"
    // or unmatched leftovers; all valid parens were already stripped above
    if (p.includes('(') || p.includes(')')) return null
    // Skip exclamation marks — interjection phrases, not clean vocab
    if (p.includes('!')) return null
    // Skip question marks, colons, and periods — not bare vocabulary terms
    if (p.includes('?') || p.includes(':') || p.includes('.')) return null
    // Skip alternate spelling entries: "favor/favour"
    if (p.includes('/')) return null
    // Skip glosses starting with "-" or "(" (unfixed suffixes/qualifiers)
    if (p.startsWith('-') || p.startsWith('(')) return null
    // Skip grammatical descriptions (prefix-anchored patterns)
    if (SKIP_GLOSS_RE.test(p)) return null
    // Skip grammatical descriptions that may appear mid-string
    if (/inflection of|equivalent of/i.test(p)) return null
    if (!/[a-zA-Z]/.test(p)) return null
    // Skip article-introduced definitions — secondary/descriptive meanings
    if (/^(a|an|the) /i.test(p)) return null
    // Skip ellipses
    if (p.includes('…') || p.includes('...')) return null
    // Max 4 words
    if (p.split(/\s+/).length > 4) return null
    // Length bounds
    if (p.length < 2 || p.length > 28) return null
    return p.toLowerCase()
  }).filter(Boolean)
}

async function fetchText(url) {
  console.log(`  GET ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
  return res.text()
}

async function main() {
  // ── 1. Frequency list ──────────────────────────────────────────────────────
  console.log('\n[1/3] Loading frequency list…')
  const freqCsv = await fetchText(FREQ_URL)

  // Map: lemma → frequency rank (1 = most common)
  const freqMap = new Map()
  let rank = 0
  for (const line of freqCsv.split('\n').slice(1)) {
    if (!line.trim()) continue
    // columns: count,spanish,pos,flags,usage
    const comma1 = line.indexOf(',')
    const comma2 = line.indexOf(',', comma1 + 1)
    const comma3 = line.indexOf(',', comma2 + 1)
    const spanish = line.slice(comma1 + 1, comma2).trim()
    const flags   = line.slice(comma2 + 1, comma3 === -1 ? undefined : comma3).trim()
    if (!spanish || flags === 'DUPLICATE' || flags === 'NOUSAGE') continue
    rank++
    if (!freqMap.has(spanish)) freqMap.set(spanish, rank)
  }
  console.log(`  → ${freqMap.size} lemmas ranked`)

  // ── 2. Dictionary ──────────────────────────────────────────────────────────
  console.log('\n[2/3] Loading dictionary (16 MB)…')
  const dictText = await fetchText(DICT_URL)

  // Split on entry separators (lines of underscores)
  const rawEntries = dictText.split(/\n_____+\n/)
  console.log(`  → ${rawEntries.length} raw entries`)

  // Map: en_gloss → { es: lemma, rank }  (keep most-frequent ES per EN gloss)
  const enToEs = new Map()

  for (const entry of rawEntries) {
    const lines = entry.split('\n')
    // First non-empty line is the Spanish lemma
    const lemmaLine = lines.find(l => l.trim())
    if (!lemmaLine) continue
    const lemma = lemmaLine.trim()

    // Skip symbols, suffixes, and punctuation-only heads
    if (/^[-*&'.0-9]/.test(lemma)) continue
    // Skip multi-word phrases longer than 3 tokens
    if (lemma.split(/\s+/).length > 3) continue

    const wordRank = freqMap.get(lemma)
    if (!wordRank || wordRank > MAX_RANK) continue

    // Walk lines: track current POS, collect glosses.
    // Skip any gloss whose immediately following non-empty sub-line is a q: qualifier
    // (regional/colloquial labels like "q: Latin America" or "q: Spain").
    let currentPos = null
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.startsWith('pos: ')) {
        currentPos = line.slice(5).trim().split(/[\s|]/)[0]
      } else if (/^\s{2,}gloss: /.test(line)) {
        if (!currentPos || !CONTENT_POS.has(currentPos)) continue
        // Peek at next non-empty line: skip if it's a regional/register q: qualifier.
        // Grammatical qualifiers (intransitive, reflexive, etc.) are fine to keep.
        const nextSub = lines.slice(i + 1).find(l => l.trim())
        if (nextSub && /^\s+q:\s/.test(nextSub)) {
          const qVal = nextSub.replace(/^\s+q:\s*/, '').toLowerCase()
          if (/\b(mexico|spain|latin america|argentina|chile|colombia|cuba|peru|venezuela|puerto rico|uruguay|bolivia|ecuador|paraguay|caribbean|colloquial|slang|vulgar|dated|archaic|informal|obsolete|literary|poetic|rare|euphemistic|pejorative|derogatory|offensive|dialectal|regional|familiar|humorous|ironic|figurative|double entendre)\b/.test(qVal)) continue
        }
        const rawGloss = line.replace(/^\s+gloss:\s+/, '').trim()
        for (const gloss of extractGlosses(rawGloss)) {
          const existing = enToEs.get(gloss)
          if (!existing || wordRank < existing.rank) {
            enToEs.set(gloss, { es: lemma, rank: wordRank })
          }
        }
      }
    }
  }

  // ── 3. Build and write output ───────────────────────────────────────────────
  console.log('\n[3/3] Building output…')

  const result = []
  for (const [en, { es, rank }] of enToEs) {
    const level = rankToLevel(rank)
    // Skip glosses that are identical to the Spanish (untranslated cognates used as-is)
    if (en === es.toLowerCase()) continue
    result.push({ en, es, level })
  }

  // Sort by level then English alphabetically
  result.sort((a, b) => a.level - b.level || a.en.localeCompare(b.en))

  writeFileSync(OUT_PATH, JSON.stringify(result) + '\n')

  const totals = [1,2,3,4,5,6].map(l => ({
    l, label: ['A1','A2','B1','B2','C1','C2'][l-1], n: result.filter(e => e.level === l).length
  }))
  console.log('\nLevel distribution:')
  totals.forEach(({ l, label, n }) => console.log(`  ${label} (${l}): ${n}`))
  console.log(`\nTotal: ${result.length} entries → ${OUT_PATH}`)
  console.log('\nSample entries:')
  result.slice(0, 8).forEach(e => console.log(`  ${JSON.stringify(e)}`))
}

main().catch(e => { console.error(e.message); process.exit(1) })
