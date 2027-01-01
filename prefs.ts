
// Every preference this app keeps in localStorage, in one place. The theme key
// is defined in index.html (it is needed before first paint) and read here.
export const appearanceBoot = (window as any).__appearance as {
    themeKey: string
    systemThemes: { light: string; dark: string }
    resolveTheme: (pref: string) => string
}
export const PREF_KEYS = {
    theme: appearanceBoot.themeKey,
    hanzi: "chinese-flashcards-font",
    pinyinFont: "chinese-cards-pinyin-font", // "andika": pinyin in Andika (appearance.ts); else the standard face
    english: "chinese-flashcards-english",
    textSizes: "chinese-flashcards-sizes",
    listView: "chinese-flashcards-list-view",
    listScale: "chinese-flashcards-list-scale",
    cardScale: "chinese-cards-card-scale", // Cards view: the size of the cards, apart from the rows' size
    texture: "chinese-flashcards-texture",
    printNotes: "chinese-flashcards-print-notes",
    printMeasure: "chinese-cards-print-measure", // "off": printed backs leave out the Measure word row (card-rows.ts)
    printTrad: "chinese-cards-print-trad", // "off": … the Traditional row
    rowMeasure: "chinese-cards-row-measure", // "off": cards on screen leave out the Measure word row
    rowTrad: "chinese-cards-row-trad", // "off": … the Traditional row
    rowNotes: "chinese-cards-row-notes", // "off": … the Notes row
    tradSeen: "chinese-cards-trad-seen", // traditional forms already looked up, by word (card-rows.ts; a cache)
    tileProgress: "chinese-cards-tile-progress", // "1": progress on each collection
    cutLines: "chinese-flashcards-cut-lines",
    printSize: "chinese-flashcards-print-size",
    printOrientation: "chinese-flashcards-print-orientation",
    printSession: "chinese-flashcards-print-session",
    voice: "chinese-cards-voice",
    voiceRate: "chinese-cards-voice-rate",
    recorded: "chinese-cards-recorded-voice", // "off": always the device's voice
    pinyin: "chinese-cards-pinyin", // "words": pinyin as written, not a syllable at a time (pinyin.ts)
} as const

// Card sizes on an A4 page: the one definition used by the print layout, the
// print menu labels and the Appearance preview.
export const PRINT_SIZES = {
    a6: { label: "A6", perPage: 4, widthMm: 105, heightMm: 148.5 },
    a8: { label: "A8", perPage: 16, widthMm: 52.5, heightMm: 74.25 },
} as const
export const printSizeText = (size: keyof typeof PRINT_SIZES) =>
    `${PRINT_SIZES[size].label}, ${PRINT_SIZES[size].perPage} per A4 page`

export const PRINT_SESSION_KEY = PREF_KEYS.printSession
export const PRINT_SESSION_TTL = 30 * 60 * 1000 // 30 minutes
export type PrintSize = keyof typeof PRINT_SIZES
