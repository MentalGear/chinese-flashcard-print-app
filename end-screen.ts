// ── The end of a session: one set of parts for Flashcards and Quiz ─────────
// The approved end screens (designs "Today's goal reached" and "Quiz round
// finished"): a big ring that closes once (index.html END SCREENS; reduced
// motion shows it closed), the heading, the day's place in this week's
// goal (weekly-goal.ts), what the session did to the words, and the buttons. The buttons sit with
// the text on a wide screen and in the foot, under the thumb, on a phone
// (index.html: .study-end-actions in the page, #quiz-foot on a phone).
import { goalToday, gains, studyDay } from "./review.ts"
import { thisWeek, weekDays } from "./progress.ts"
import { WEEK_GOAL } from "./weekly-goal.ts"

const CIRC = 2 * Math.PI * 32
const CHECK = `<path class="end-check" d="m26 39 8 8 16-18"/>`

/** The big ring: `frac` of it drawn, closing as it appears; inside, a check
 *  (the goal reached) or a number over a small line ("of 10"). */
export function endRing(frac: number, label: string, inner: { check?: boolean; n?: number; of?: string }): string {
    const at = Math.max(0, Math.min(1, frac)) * CIRC
    const middle = inner.check
        ? CHECK
        : `<text class="end-n" x="38" y="${inner.of ? 42 : 45}" text-anchor="middle" font-size="22" font-weight="700">${inner.n ?? 0}</text>${inner.of ? `<text class="end-of" x="38" y="53" text-anchor="middle" font-size="7" font-weight="600">${inner.of}</text>` : ""}`
    return `<svg class="end-ring" viewBox="0 0 76 76" role="img" aria-label="${label}" style="--ring-c: ${CIRC.toFixed(1)}; --ring-at: ${at.toFixed(1)}">
        <circle class="end-track" cx="38" cy="38" r="32"/>
        ${at ? `<circle class="end-arc" cx="38" cy="38" r="32" transform="rotate(-90 38 38)"/>` : ""}
        ${middle}
    </svg>`
}

/** This week as seven dots, Monday first: a day at its goal filled, today
 *  ringed (it pops in once when today is the day the goal was reached). */
export function endWeekHtml(now = new Date()): string {
    return `<ol class="end-week" aria-label="This week">${weekDays(now)
        .map((d) => {
            const state = d.when === "future" ? "future" : d.done ? "done" : "open"
            const label = d.when === "future" ? "" : `${d.when === "today" ? "Today" : d.full}: ${d.rest ? "rest day" : d.done ? "goal reached" : `${d.words} of ${d.target}`}`
            return `<li class="end-day${d.when === "today" ? " is-today" : ""}" data-state="${state}"><span class="end-dot"${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'}></span><span aria-hidden="true">${d.when === "today" ? "Today" : d.name}</span></li>`
        })
        .join("")}</ol>`
}

/** Today's place in this week's goal (weekly-goal.ts): said once today's
 *  goal is reached ("This week: 3 of 5 days. Two more to make it."), else
 *  nothing. Never a loss. */
export function weekSentence(now = new Date()): string {
    if (!goalToday(now).done) return ""
    const w = thisWeek(now)
    if (w.state === "week-made") return w.goalDays === WEEK_GOAL ? `That's <b>${WEEK_GOAL} of ${WEEK_GOAL} days</b>: this week's goal is done.` : "This week's goal is already done. Anything more is extra."
    return w.sub.replace(/^This week: (\d+ of \d+ days)\./, "This week: <b>$1</b>.")
}

/** What the session did to the words answered, in one line: "2 learned
 *  better · 1 to work on · 5 unchanged" (a part that is 0 is left out, and
 *  the line too when all are); then words now known and when the next
 *  review is, as chips (only what is so; none of it made up). The one
 *  source for Flashcards' and Quiz's ends. */
export function movesLine(g = gains()): string {
    return [g.up ? `${g.up} learned better` : "", g.down ? `${g.down} to work on` : "", g.same ? `${g.same} unchanged` : ""].filter(Boolean).join(" · ")
}
export function gainsChips(next: string | null): string {
    const g = gains()
    const moves = movesLine(g)
    const chip = (text: string, cls = "") => `<span class="end-chip${cls}">${text}</span>`
    const chips = [
        g.known ? chip(`${g.known} now known`) : "",
        next ? chip(`Next review ${next}`, " is-quiet") : "",
    ].join("")
    return (moves ? `<p class="end-moves">${moves}</p>` : "") + (chips ? `<div class="end-chips">${chips}</div>` : "")
}

/** The end's buttons in the page (wide screens; a phone has them in the foot). */
export const endActs = (html: string) => `<div class="study-end-actions">${html}</div>`
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"]
/** "Two", "Eleven" → a count in words up to ten, then figures. */
export const countWord = (n: number) => WORDS[n] ?? String(n)

// ── Quiz rounds, kept to compare with ─────────────────────────────────────
// Each finished round (right of asked, when), the last 60, on this device:
// the end says how this one compares with the one before, and whether it is
// the best this week. With no round before it, it says nothing of the kind.
const ROUNDS_KEY = "cc-quiz-rounds"
type Round = { at: number; right: number; asked: number }
function rounds(): Round[] {
    try {
        const v = JSON.parse(localStorage.getItem(ROUNDS_KEY) || "[]")
        return Array.isArray(v) ? v.filter((r) => Number.isFinite(r?.at) && Number.isFinite(r?.right) && r?.asked > 0) : []
    } catch (err) {
        console.warn("Quiz rounds unreadable:", err)
        return []
    }
}
/** Keeps a finished round and says how it compares: the round before it
 *  (null: none), and whether it beats every other round this week. */
export function keepRound(right: number, asked: number, now = new Date()): { before: Round | null; bestThisWeek: boolean } {
    const past = rounds()
    const before = past.at(-1) ?? null
    const week = weekDays(now)[0]!.day // Monday's study day
    const sameWeek = past.filter((r) => studyDay(new Date(r.at)) >= week)
    const share = asked ? right / asked : 0
    const bestThisWeek = sameWeek.length > 0 && sameWeek.every((r) => r.right / r.asked < share)
    try {
        localStorage.setItem(ROUNDS_KEY, JSON.stringify([...past, { at: now.getTime(), right, asked }].slice(-60)))
    } catch (err) {
        console.warn("Quiz round not kept:", err)
    }
    return { before, bestThisWeek }
}
