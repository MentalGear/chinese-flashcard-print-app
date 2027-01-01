import { expect, test } from "bun:test"
import { WEEK_GOAL, dayExplanation, isGoalDay, weekSummary, type GoalDay } from "../weekly-goal.ts"

// progress.ts (the week's days) reaches prefs.ts, which reads what
// index.html sets up before the app loads. Outside a page, a stand-in.
const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }

// A week from its days' counts: [words, target] each, Monday first; `today`
// is the index of today (days after it are to come).
const week = (today: number, ...days: [number, number][]): GoalDay[] =>
    Array.from({ length: 7 }, (_, i) => {
        const [words, target] = days[i] ?? [0, 20]
        return { words: i > today ? 0 : words, target, when: i < today ? "past" : i === today ? "today" : "future" }
    })

test("a goal day is a day whose goal was reached; a rest day or a day to come never is", () => {
    expect(isGoalDay({ words: 20, target: 20, when: "past" })).toBe(true)
    expect(isGoalDay({ words: 19, target: 20, when: "past" })).toBe(false)
    expect(isGoalDay({ words: 5, target: 0, when: "past" })).toBe(false) // rest day
    expect(isGoalDay({ words: 20, target: 20, when: "future" })).toBe(false)
    expect(isGoalDay({ words: 20, target: 20, when: "today" })).toBe(true)
})

test("state 1, on track mid-week: what is left today, and what reaching it does for the week", () => {
    const w = weekSummary(week(4, [0, 0], [9, 20], [20, 20], [24, 20], [13, 20]))
    expect(w.state).toBe("pending")
    expect(w.goalDays).toBe(2)
    expect(w.line).toBe("7 more cards to reach today's goal of 20")
    expect(w.sub).toBe("Reach it and this week is 3 of 5.")
    expect(w.quiet).toBe(false)
})

test("state 2, today's goal reached: today counts, Study becomes Keep going", () => {
    const w = weekSummary(week(4, [0, 0], [9, 20], [20, 20], [24, 20], [21, 20]))
    expect(w.state).toBe("reached")
    expect(w.goalDays).toBe(3)
    expect(w.line).toBe("Today's goal reached")
    expect(w.sub).toBe("This week: 3 of 5 days. Two more to make it.")
    expect(w.quiet).toBe(true)
})

test("state 3, every day counts now: said plainly, without alarm", () => {
    const w = weekSummary(week(5, [0, 0], [20, 20], [3, 20], [20, 20], [22, 20], [4, 20]))
    expect(w.state).toBe("pending")
    expect(w.line).toBe("16 more cards to reach today's goal of 20")
    expect(w.sub).toBe("Today and Sunday both at your goal make it 5 of 5.")
    // the last day needing it: reaching it makes the week
    expect(weekSummary(week(6, [20, 20], [20, 20], [20, 20], [20, 20], [0, 20], [0, 20], [5, 20])).sub).toBe("Reach it and this week's goal is done.")
    // three needed in three days left: the design's state 1 still says the next step
    expect(weekSummary(week(4, [20, 20], [20, 20], [0, 20], [0, 20], [1, 20])).sub).toBe("Reach it and this week is 3 of 5.")
})

test("state 4, week made early: the count stops at 5, the rest is extra", () => {
    const w = weekSummary(week(5, [20, 20], [20, 20], [20, 20], [20, 20], [20, 20], [3, 20]))
    expect(w.state).toBe("week-made")
    expect(w.goalDays).toBe(5)
    expect(w.line).toBe("This week's goal is done")
    expect(w.sub).toBe("5 of 5 days. Anything more is extra.")
    expect(w.quiet).toBe(true)
    const six = weekSummary(week(5, [20, 20], [20, 20], [20, 20], [20, 20], [20, 20], [20, 20]))
    expect(six.goalDays).toBe(6)
    expect(six.shown).toBe(WEEK_GOAL)
})

test("state 5, a new week: Monday with nothing yet starts afresh, no loss shown", () => {
    const w = weekSummary(week(0, [0, 20]))
    expect(w.state).toBe("new-week")
    expect(w.goalDays).toBe(0)
    expect(w.line).toBe("A new week starts today")
    expect(w.sub).toBe("5 goal days by Sunday makes it.")
    // once Monday has begun it is the usual count
    expect(weekSummary(week(0, [4, 20])).state).toBe("pending")
})

test("a week that can't be made any more still says what today adds, never a loss", () => {
    const w = weekSummary(week(5, [0, 20], [0, 20], [0, 20], [0, 20], [20, 20], [2, 20]))
    expect(w.state).toBe("pending")
    expect(w.sub).toBe("Reach it and this week is 2 of 5.")
    expect(`${w.line} ${w.sub}`).not.toMatch(/lost|missed|broke|fail/i)
})

test("today pending: today isn't a goal day until its goal is reached", () => {
    expect(weekSummary(week(2, [20, 20], [20, 20], [19, 20])).goalDays).toBe(2)
    expect(weekSummary(week(2, [20, 20], [20, 20], [20, 20])).goalDays).toBe(3)
})

test("a day's explanation (tooltip and label)", () => {
    expect(dayExplanation({ words: 0, target: 0, when: "past" }, 0)).toBe("Monday: rest day")
    expect(dayExplanation({ words: 9, target: 20, when: "past" }, 1)).toBe("Tuesday: 9 of 20 cards")
    expect(dayExplanation({ words: 20, target: 20, when: "past" }, 2)).toBe("Wednesday: goal reached, 20 cards")
    expect(dayExplanation({ words: 13, target: 20, when: "today" }, 4)).toBe("Today: 13 of 20 cards")
})

test("week boundaries: Monday to Sunday in study days (a day starts at 04:00), goal days count distinct cards", async () => {
    const { weekDays } = await import("../progress.ts")
    const at = (d: number, h = 12) => new Date(2027, 0, d, h) // January 2027: the 4th is a Monday
    // a word answered twice (two directions) that day is one card
    const byDay = (entries: [number, string[]][]) => new Map(entries.map(([day, words]) => [day, new Set(words)]))
    const { studyDay } = await import("../review.ts")
    const sunday = weekDays(at(10))
    expect(sunday.map((d) => d.name)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])
    expect(sunday[0]!.day).toBe(studyDay(at(4)))
    expect(sunday[6]!.when).toBe("today")
    // Monday 02:00 is still Sunday's study day: the week hasn't turned yet
    expect(weekDays(at(11, 2))[6]!.when).toBe("today")
    // Monday at noon: a new week, Monday today
    const monday = weekDays(at(11))
    expect(monday[0]!.when).toBe("today")
    expect(monday[1]!.when).toBe("future")
    const words = weekDays(at(6), byDay([[studyDay(at(5)), ["a", "b"]]]))
    expect(words[1]!.words).toBe(2)
})
