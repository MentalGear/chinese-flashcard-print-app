// ── The schedule, rebuilt from the history ─────────────────────────────────
// A word's progress was merged between devices by the later change winning,
// so an answer on one device could be lost to one on another (SRS design
// F7: a lapse on the phone vanished under a pass on the laptop). Every rated
// answer is now kept (reviewlog.ts `ans`), the parts merge by union, and a
// word whose whole life is in that history (its first answer, at first
// sight, is there) has its progress replayed from it: the same answers, in
// time order, through the same rules (review.ts applyAnswer: one rated
// answer a study day). The result doesn't depend on which device saw what
// first. Words studied before the history began keep their stored progress.
import { app } from "./state.ts"
import { currentLog, onLogChange, type Entry } from "./reviewlog.ts"
import { answerCard, recallNow, studyDay, type Answer } from "./review.ts"
import { saveState } from "./persist.ts"

const GRADES: Answer[] = ["again", "hard", "good", "easy"]

/** Every device's answers, by word, in time order. */
export function historyByWord(log = currentLog()): Map<string, Entry[]> {
    const by = new Map<string, Entry[]>()
    for (const part of Object.values(log)) for (const e of part.ans ?? []) (by.get(e[1]) ?? by.set(e[1], []).get(e[1])!).push(e)
    for (const list of by.values()) list.sort((a, b) => a[0] - b[0] || a[2] - b[2])
    return by
}
/** The progress a word's answers give, from its first sight; null if its
 *  history doesn't start there (it was studied before the history began). */
export function replay(entries: Entry[]): any | null {
    // a direction's history starts at its first answer (listening, speaking); a word's at its first sight
    if (!entries.length || (entries[0]![3] !== 1 && !entries[0]![1].includes("#"))) return null
    const k = entries[0]![1]
    const saved = app.memory[k]
    try {
        delete app.memory[k]
        const [wk, dir] = k.split("#")
        const word = { simp: wk!.split("|")[0], pinyin: wk!.split("|").slice(1).join("|"), ...(dir ? { _dir: dir } : {}) }
        let lastDay = -Infinity
        for (const [second, , grade] of entries) {
            const at = new Date(second * 1000)
            if (studyDay(at) === lastDay) continue // one rated answer a study day
            lastDay = studyDay(at)
            answerCard(word, GRADES[grade]!, at)
        }
        return app.memory[k]?.review ?? null
    } finally {
        if (saved) app.memory[k] = saved
        else delete app.memory[k]
    }
}
/** Replays every word whose life is in the history; saves if any changed. */
export function reconcile(): number {
    let changed = 0
    for (const [k, entries] of historyByWord()) {
        const review = replay(entries)
        if (!review) continue
        const had = app.memory[k]?.review
        if (had && JSON.stringify(had) === JSON.stringify(review)) continue
        app.memory[k] = { ...app.memory[k], review, at: Date.now() }
        changed++
    }
    if (changed) {
        saveState()
        ;(window as any).rerenderCurrentView?.()
    }
    return changed
}
// A part from another device (sync, a backup): the schedule follows.
if (typeof window !== "undefined") onLogChange(() => queueMicrotask(reconcile))

// ── Calibration (SRS design step 11) ───────────────────────────────────────
// Does FSRS predict this learner's memory? For each review in the history
// (not a first sight), the recall it predicted just before, against whether
// the word was remembered. No verdict under 200 reviews.
export const CALIBRATION_MIN = 200
export function calibration(): { n: number; predicted: number; actual: number } {
    let n = 0, pred = 0, kept = 0
    for (const [k, entries] of historyByWord()) {
        if (!entries.length || (entries[0]![3] !== 1 && !k.includes("#"))) continue
        const saved = app.memory[k]
        try {
            delete app.memory[k]
            const [wk, dir] = k.split("#")
            const word = { simp: wk!.split("|")[0], pinyin: wk!.split("|").slice(1).join("|"), ...(dir ? { _dir: dir } : {}) }
            let lastDay = -Infinity
            for (const [second, , grade] of entries) {
                const at = new Date(second * 1000)
                if (studyDay(at) === lastDay) continue
                lastDay = studyDay(at)
                const r = recallNow(word, at)
                if (r !== null) {
                    n++
                    pred += r
                    if (grade > 0) kept++
                }
                answerCard(word, GRADES[grade]!, at)
            }
        } finally {
            if (saved) app.memory[k] = saved
            else delete app.memory[k]
        }
    }
    return { n, predicted: n ? pred / n : 0, actual: n ? kept / n : 0 }
}
