// ── Repair: cards that received another card's edits ───────────────────────
// A bug (fixed in editor.ts, keepEditorAcrossRedraw) put the text of one
// card's editor into the next card opened: open 水, then 茶, and 茶's editor
// showed 水's pinyin and meanings, which were saved on leaving it. This finds
// such cards and gives them their dictionary values back.
//
// The bug leaves a precise mark: the card's own pinyin was replaced by another
// word's pinyin, and every meaning it overrides is one of that word's
// meanings. A person's own edits almost never look like that, and nothing is
// touched unless both are true.

/** The text of a card's meanings as shown (custom or from the dictionary). */
function shownMeanings(c: any, defsOf: (c: any) => string[] | undefined): Set<string> {
    const out = new Set<string>()
    for (const m of String(c.english || "").replace(/\s*\(\.\.\.\)\s*$/, "").split(";")) if (m.trim()) out.add(m.trim())
    for (const m of Object.values(c.definitionOverrides || {})) if (String(m).trim()) out.add(String(m).trim())
    for (const m of defsOf(c) ?? []) out.add(m.trim())
    return out
}

/** Cards that carry another card's pinyin and meanings, each with that card. */
export function findCopiedEdits(cards: any[], defsOf: (c: any) => string[] | undefined): { card: any; from: any }[] {
    // Cards by every pinyin they show, so each check is a lookup, not a scan.
    const byPinyin = new Map<string, any[]>()
    for (const a of cards)
        for (const p of new Set([a.pinyin, a.customPinyin].filter(Boolean))) {
            const list = byPinyin.get(p) ?? []
            list.push(a)
            byPinyin.set(p, list)
        }
    const found: { card: any; from: any }[] = []
    for (const b of cards) {
        const custom = String(b.customPinyin || "").trim()
        if (!custom || custom === b.pinyin) continue
        const overrides = Object.values(b.definitionOverrides || {}).map((v) => String(v).trim()).filter(Boolean)
        const from = (byPinyin.get(custom) ?? []).find((a) => {
            if (a === b || a.simp === b.simp) return false
            const meanings = shownMeanings(a, defsOf)
            return overrides.every((o) => meanings.has(o))
        })
        if (from) found.push({ card: b, from })
    }
    return found
}

/** The card as it was added: dictionary pinyin and meanings (first five). */
export function restoreFromDictionary(card: any, from: any, defs: string[] | undefined) {
    card.customPinyin = ""
    card.definitionOverrides = {}
    delete card.selectedDefs
    if (defs?.length) {
        card.english = defs.slice(0, 5).join("; ") + (defs.length > 5 ? " (...)" : "")
    }
    if (card.notes && card.notes === from.notes) card.notes = ""
}
