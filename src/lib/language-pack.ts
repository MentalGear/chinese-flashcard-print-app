export interface DictEntry {
	front: string           // hanzi / Spanish word / English word — shown big on card front
	phonetic: string        // pinyin / IPA / "" if not used
	translations: string[]  // definitions / meanings
	altForms?: string[]     // traditional Chinese, spelling variants, etc.
	searchTokens?: string[] // extra strings to match during search (e.g. searchablePinyin)
	difficulty?: number     // numeric level for ranking/filtering; undefined = no data
}

export interface DifficultyBand {
	value: string   // filter value: "1" | "a1" | etc.
	label: string   // display label: "HSK 1" | "A1" | etc.
}

export interface AccentButton {
	tone: number | string   // 1|2|3|4|'n' for Chinese; label key for other langs
	label: string           // character shown on button: "ā" | "é" | etc.
}

export interface LanguagePack {
	id: string   // 'chinese' | 'spanish'
	name: string // "Chinese" | "Spanish"

	// ── Dictionary ──────────────────────────────────────────────────────────────
	search(term: string, limit?: number): DictEntry[]
	getEntry(front: string, phonetic: string): DictEntry | undefined

	// ── Difficulty ────────────────────────────────────────────────────────────────
	// undefined = no difficulty system; badge + filter hidden
	difficultyBands?: DifficultyBand[]
	difficultyLabel?: string   // "HSK" | "CEFR" — shown in filter header

	// ── Quiz scoring ─────────────────────────────────────────────────────────────
	// scorePhonetic is optional — if absent, "Phonetic" answer type is hidden in quiz
	scorePhonetic?(input: string, correct: string): 0 | 0.5 | 1
	scoreTranslation(input: string, correct: string): 0 | 0.5 | 1

	// ── Phonetic input bar ────────────────────────────────────────────────────────
	// Shown during writing quiz for the listed answerTypes. undefined = no bar.
	accentBar?: AccentButton[]
	// Which answerTypes should show the accent bar; defaults to ['phonetic'] if absent.
	accentBarAnswerTypes?: string[]
	// Apply a tone/accent to a vowel character. Used when accent bar button is tapped.
	applyAccent?(char: string, tone: number | string): string

	// ── Typography ────────────────────────────────────────────────────────────────
	frontFontSize(content: string): { print: string; ui: string }
	// CSS font-family for front face; undefined = inherit app default
	frontFontFamily?: string

	// ── UI labels ─────────────────────────────────────────────────────────────────
	labels: {
		frontField: string        // "Hanzi" | "Word"
		phoneticField: string     // "Pinyin" | "Pronunciation" | "" (section hidden if empty)
		translationField: string  // "English" | "Translation"
		searchPlaceholder: string
		emptyStateTitle: string
		emptyStateBody: string
	}
}

// Resolve a numeric difficulty to its band label (e.g. 1 → "HSK 1" for Chinese, "A1" for Spanish)
export function getDifficultyLabel(pack: LanguagePack, difficulty: number): string {
	if (pack.difficultyBands) {
		const band = pack.difficultyBands.find((b) => b.value === String(difficulty))
		if (band) return band.label
	}
	return pack.difficultyLabel ? `${pack.difficultyLabel} ${difficulty}` : String(difficulty)
}

