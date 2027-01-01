// Study settings, kept on this device: Cards or Quiz, which kinds of quiz
// question to ask, and whether the word is said when its pinyin shows.

export type StudyMode = "cards" | "quiz"
export type QuizKind = "meaning" | "hanzi" | "tones" | "listen"

export const QUIZ_KINDS: { id: QuizKind; label: string; name: string; ask: string; answer: string; on: boolean }[] = [
    // ask/answer: the example shown in Options ("listen" asks with a sound).
    { id: "meaning", label: "Characters → meaning", name: "Meaning", ask: "你好", answer: "hello", on: true },
    { id: "tones", label: "Characters → pinyin (tones)", name: "Tones", ask: "你好", answer: "nǐ hǎo", on: true },
    { id: "hanzi", label: "Meaning → characters", name: "Characters", ask: "hello", answer: "你好", on: false },
    { id: "listen", label: "Listening → characters", name: "Listening", ask: "", answer: "你好", on: false },
]

const KEYS = {
    mode: "chinese-cards-study-mode",
    kinds: "chinese-cards-quiz-kinds",
    say: "chinese-cards-say-pinyin",
    sounds: "chinese-cards-study-sounds",
    setUp: "chinese-cards-quiz-set-up",
    showTrad: "chinese-cards-study-show-trad",
    showMeasure: "chinese-cards-study-show-measure",
}

const read = (key: string) => {
    try {
        return localStorage.getItem(key)
    } catch (err) {
        console.warn("Study settings unreadable:", err)
        return null
    }
}
const write = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value)
    } catch (err) {
        console.warn("Study settings not saved:", err)
    }
}

export const studyMode = (): StudyMode => (read(KEYS.mode) === "quiz" ? "quiz" : "cards")
export const setStudyMode = (m: StudyMode) => write(KEYS.mode, m)

/** The kinds switched on (never none: the defaults then). */
export function quizKinds(): QuizKind[] {
    try {
        const saved = JSON.parse(read(KEYS.kinds) || "null")
        if (Array.isArray(saved)) {
            const kinds = QUIZ_KINDS.map((k) => k.id).filter((id) => saved.includes(id))
            if (kinds.length) return kinds
        }
    } catch (err) {
        console.warn("Quiz kinds unreadable:", err)
    }
    return QUIZ_KINDS.filter((k) => k.on).map((k) => k.id)
}
export const setQuizKinds = (kinds: QuizKind[]) => write(KEYS.kinds, JSON.stringify(kinds))
/** Asked once, the first time Quiz opens, what it should ask (study.ts openQuizSetup). */
export const quizSetUp = () => read(KEYS.setUp) === "1"
export const setQuizSetUp = () => write(KEYS.setUp, "1")

/** Say the word when its pinyin shows (Cards: on reveal; Quiz: on answering). On by default. */
export const sayOnPinyin = () => read(KEYS.say) !== "off"
export const setSayOnPinyin = (on: boolean) => write(KEYS.say, on ? "on" : "off")
/** A sound for each answer, right or wrong (sounds.ts); on unless switched off. */
export const soundsOn = () => read(KEYS.sounds) !== "off"
export const setSoundsOn = (on: boolean) => write(KEYS.sounds, on ? "on" : "off")

/** Flashcards' own rows on the answer side (Options: Show traditional, Show
 *  measure word), off unless switched on. Study's alone: Settings → On the
 *  cards and Print options keep theirs (card-rows.ts). */
export type StudyRow = "trad" | "measure"
export const STUDY_ROWS: StudyRow[] = ["trad", "measure"]
export const studyRowOn = (r: StudyRow) => read(r === "trad" ? KEYS.showTrad : KEYS.showMeasure) === "on"
export const setStudyRow = (r: StudyRow, on: boolean) => write(r === "trad" ? KEYS.showTrad : KEYS.showMeasure, on ? "on" : "off")
