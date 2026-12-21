import { entries, getStatistics } from "./dictionary.ts"

/**
 * Enhanced Search implementation that mimics the original chinese-lexicon search
 * but without the dependency on the buggy etymology module.
 */
export function search(term: string, entries: any[], limit = 100) {
    term = term.toLowerCase()

    const isSubstringMatch = (text: string, term: string) =>
        text && text.toLowerCase().includes(term)
    const isWholeWordMatch = (searchOnString: string, searchText: string) => {
        if (!searchOnString) return false
        const escaped = searchText.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&")
        return (
            searchOnString.match(new RegExp("\\b" + escaped + "\\b", "i")) !=
            null
        )
    }

    const results = entries
        .filter(
            (e) =>
                e.definitions.some((d: string) => isSubstringMatch(d, term)) ||
                isSubstringMatch(e.simp, term) ||
                isSubstringMatch(e.trad, term) ||
                isSubstringMatch(e.searchablePinyin, term) ||
                isSubstringMatch(e.pinyinTones, term) ||
                isSubstringMatch(e.pinyin, term),
        )
        .map((e) => {
            // Search Relevance
            let relevance = 0
            if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term)
                relevance += 500
            if (
                isWholeWordMatch(e.simp, term) ||
                isWholeWordMatch(e.trad, term)
            )
                relevance += 200
            if (
                isWholeWordMatch(e.searchablePinyin, term) ||
                isWholeWordMatch(e.pinyinTones, term)
            )
                relevance += 100

            e.definitions.forEach((d: string, i: number) => {
                const dLow = d.toLowerCase()
                if (dLow === term) relevance += 300 / (i + 1)
                else if (isWholeWordMatch(d, term)) relevance += 50 / (i + 1)
                else if (isSubstringMatch(d, term)) relevance += 10 / (i + 1)
            })

            // Boost for commonality (statistics)
            const stats = getStatistics(e)
            const commonality =
                (7 - (stats?.hskLevel || 7)) * 10 +
                Math.log10((stats?.movieWordCount || 0) + 1) * 5

            // Penalty for length (prefer shorter words)
            const lengthPenalty = e.simp.length * 15

            return { ...e, score: relevance + commonality - lengthPenalty }
        })
        .sort((a, b) => b.score - a.score)

    return results.slice(0, limit)
}
