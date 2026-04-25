import entries from 'chinese-lexicon/dictionary'
import { getStatistics } from 'chinese-lexicon/statistics'

export function search(term: string, limit = 100) {
	term = term.toLowerCase()

	const isSubstringMatch = (text: string, term: string) =>
		text && text.toLowerCase().includes(term)
	const isWholeWordMatch = (searchOnString: string, searchText: string) => {
		if (!searchOnString) return false
		const escaped = searchText.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
		return searchOnString.match(new RegExp('\\b' + escaped + '\\b', 'i')) != null
	}

	const latinRegex = /[a-zA-Z]/

	const results = (entries as any[])
		.filter((e: any) => {
			if (latinRegex.test(e.simp)) return false
			const stats = getStatistics(e)
			if (!stats || stats.hskLevel > 6) return false
			return (
				e.definitions.some((d: string) => isSubstringMatch(d, term)) ||
				isSubstringMatch(e.simp, term) ||
				isSubstringMatch(e.trad, term) ||
				isSubstringMatch(e.searchablePinyin, term) ||
				isSubstringMatch(e.pinyinTones, term) ||
				isSubstringMatch(e.pinyin, term)
			)
		})
		.map((e: any) => {
			let relevance = 0
			if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term) relevance += 500
			if (isWholeWordMatch(e.simp, term) || isWholeWordMatch(e.trad, term)) relevance += 200
			if (isWholeWordMatch(e.searchablePinyin, term) || isWholeWordMatch(e.pinyinTones, term))
				relevance += 100

			e.definitions.forEach((d: string, i: number) => {
				const dLow = d.toLowerCase()
				if (dLow === term) relevance += 300 / (i + 1)
				else if (isWholeWordMatch(d, term)) relevance += 50 / (i + 1)
				else if (isSubstringMatch(d, term)) relevance += 10 / (i + 1)
			})

			const stats = getStatistics(e)
			const commonality =
				(7 - (stats?.hskLevel || 7)) * 10 +
				Math.log10((stats?.movieWordCount || 0) + 1) * 5
			const lengthPenalty = e.simp.length * 15

			return { ...e, score: relevance + commonality - lengthPenalty }
		})
		.sort((a: any, b: any) => b.score - a.score)

	// The lexicon has multiple entries per simp+pinyin (different trad. forms / definitions).
	// Deduplicate after sorting so we keep the highest-scoring instance.
	const seen = new Set<string>()
	const deduped = results.filter((e: any) => {
		const key = e.simp + '|' + e.pinyin
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})

	return deduped.slice(0, limit)
}

export { entries, getStatistics }
