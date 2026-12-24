// ── A word's HSK level: only the official one ───────────────────────────────
// The dictionary's level (chinese-lexicon hskLevel) is a word's own level
// when the word is on the HSK lists, and otherwise the level of its hardest
// character, so 生菜 (lettuce), 小二 and 茶会 showed "HSK 1". Everything that
// shows or filters by level reads this instead: a word on the official lists
// has its level; any other word has none. A card's stored `hsk` is not used.
import { HSK_LEVELS } from "./hsk-words.ts"

let byWord: Map<string, number> | null = null
export function officialHsk(simp: string): number | undefined {
    if (!byWord) {
        byWord = new Map()
        HSK_LEVELS.forEach((list, i) => {
            for (const w of list.split(" ")) if (w && !byWord!.has(w)) byWord!.set(w, i + 1)
        })
    }
    return byWord.get(String(simp ?? "").trim())
}
/** "HSK 3", or "" for a word not on the lists: one label on cards, rows and print. */
export const hskLabel = (c: { simp: string }) => {
    const n = officialHsk(c.simp)
    return n ? `HSK ${n}` : ""
}
