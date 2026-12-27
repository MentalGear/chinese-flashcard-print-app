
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
    english: "chinese-flashcards-english",
    textSizes: "chinese-flashcards-sizes",
    listView: "chinese-flashcards-list-view",
    listScale: "chinese-flashcards-list-scale",
    texture: "chinese-flashcards-texture",
    printNotes: "chinese-flashcards-print-notes",
    tileProgress: "chinese-cards-tile-progress", // "1": progress on each collection
    cutLines: "chinese-flashcards-cut-lines",
    printSize: "chinese-flashcards-print-size",
    printOrientation: "chinese-flashcards-print-orientation",
    printSession: "chinese-flashcards-print-session",
    voice: "chinese-cards-voice",
    voiceRate: "chinese-cards-voice-rate",
    recorded: "chinese-cards-recorded-voice", // "off": always the device's voice
    collectionMotion: "chinese-cards-collection-motion", // "grow": a collection grows from its card
    pinyin: "chinese-cards-pinyin", // "words": pinyin as written, not a syllable at a time (pinyin.ts)
} as const
/** How a collection opens: "slide" (default, as Progress and Archive do) or
 *  "grow" out of its card on the home page (app.ts collectionHero). */
export type CollectionMotion = "slide" | "grow"
export const collectionMotion = (): CollectionMotion => (localStorage.getItem(PREF_KEYS.collectionMotion) === "grow" ? "grow" : "slide")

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
