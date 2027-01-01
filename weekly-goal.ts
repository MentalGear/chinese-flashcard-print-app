// ── The weekly goal: one rule for every place that shows it ────────────────
// The week is the unit (the approved "Weekly goal, simpler" design): it runs
// Monday to Sunday, and 5 days at the daily goal make it. A day counts as a
// goal day when its goal is reached: that many different cards answered that
// study day, flashcards and quiz alike (review.ts goalToday, the day's own
// target). Two days off are built in, so a quiet day is never a failure, and
// nothing here ever says what was lost: a week that can't be made any more
// still says what reaching today's goal adds.
//
// Pure: it takes the week's days and returns what to say. progress.ts
// gathers the days (from the review log) and draws the card; the end
// screens and the sidebar use the same summary, so every number agrees.

export const WEEK_GOAL = 5
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const

export interface GoalDay {
    /** Different cards answered that day. */
    words: number
    /** That day's goal (0: nothing was due, a rest day). */
    target: number
    when: "past" | "today" | "future"
}
/** A goal day: its goal reached (a rest day or a day to come never is). */
export const isGoalDay = (d: GoalDay) => d.when !== "future" && d.target > 0 && d.words >= d.target

export type WeekState = "new-week" | "pending" | "reached" | "week-made" | "rest"
export interface WeekSummary {
    state: WeekState
    /** Goal days so far this week, today included once reached. */
    goalDays: number
    /** As the card shows it: at most WEEK_GOAL ("anything more is extra"). */
    shown: number
    /** Today, Monday 0. */
    todayIndex: number
    /** The day's headline and the line under it. */
    line: string
    sub: string
    /** Today's goal reached, or the week already made: Study becomes the quieter "Keep going". */
    quiet: boolean
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"]
const cards = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`

/** What the week says, from its seven days (Monday first). */
export function weekSummary(days: GoalDay[]): WeekSummary {
    const todayIndex = Math.max(0, days.findIndex((d) => d.when === "today"))
    const today = days[todayIndex] ?? { words: 0, target: 0, when: "today" as const }
    const goalDays = days.filter(isGoalDay).length
    const base = { goalDays, shown: Math.min(goalDays, WEEK_GOAL), todayIndex }
    const reachedToday = isGoalDay(today)
    if (goalDays >= WEEK_GOAL)
        return { ...base, state: "week-made", line: "This week's goal is done", sub: `${WEEK_GOAL} of ${WEEK_GOAL} days. Anything more is extra.`, quiet: true }
    const need = WEEK_GOAL - goalDays
    if (reachedToday)
        return { ...base, state: "reached", line: "Today's goal reached", sub: `This week: ${goalDays} of ${WEEK_GOAL} days. ${WORDS[need]} more to make it.`, quiet: true }
    if (today.target === 0)
        return { ...base, state: "rest", line: "Nothing is due today: a rest day", sub: `This week: ${goalDays} of ${WEEK_GOAL} days.`, quiet: false }
    if (todayIndex === 0 && today.words === 0)
        return { ...base, state: "new-week", line: "A new week starts today", sub: `${WEEK_GOAL} goal days by Sunday makes it.`, quiet: false }
    const left = today.target - today.words
    const daysLeft = days.length - todayIndex // today included
    let sub: string
    if (need === 1) sub = "Reach it and this week's goal is done."
    else if (need === daysLeft && need === 2) sub = `Today and ${DAY_NAMES[todayIndex + 1]} both at your goal make it ${WEEK_GOAL} of ${WEEK_GOAL}.`
    else sub = `Reach it and this week is ${goalDays + 1} of ${WEEK_GOAL}.`
    return { ...base, state: "pending", line: `${left} more ${left === 1 ? "card" : "cards"} to reach today's goal of ${today.target}`, sub, quiet: false }
}

/** A day's explanation, for its tooltip and its label: "Tuesday: 9 of 20
 *  cards", "Wednesday: goal reached, 20 cards", "Monday: rest day". */
export function dayExplanation(d: GoalDay, index: number): string {
    const name = d.when === "today" ? "Today" : DAY_NAMES[index]!
    if (d.when === "future") return `${name}: to come`
    if (d.target === 0) return `${name}: rest day${d.words ? `, ${cards(d.words)}` : ""}`
    if (isGoalDay(d)) return `${name}: goal reached, ${cards(d.words)}`
    return `${name}: ${d.words} of ${cards(d.target)}`
}
