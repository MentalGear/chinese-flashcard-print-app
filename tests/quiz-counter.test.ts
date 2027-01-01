import { expect, test } from "bun:test"
import { quizCounter } from "../quiz-counter.ts"

test("a round of 5 with 2 missed: '/ 5' through the first pass, then 'Once more: 1 / 2', '2 / 2', then the end", () => {
    // the retries are added as the misses happen: the total grows, the counter doesn't
    const seen = [
        quizCounter(0, 5, 5),
        quizCounter(1, 5, 6), // the first question was missed
        quizCounter(2, 5, 6),
        quizCounter(3, 5, 7), // the third too
        quizCounter(4, 5, 7),
        quizCounter(5, 5, 7),
        quizCounter(6, 5, 7),
        quizCounter(7, 5, 7),
    ].map((c) => c.text)
    expect(seen).toEqual(["1 / 5", "2 / 5", "3 / 5", "4 / 5", "5 / 5", "Once more: 1 / 2", "Once more: 2 / 2", ""])
})

test("the bar only moves forward in the first pass, is full after its last question, and starts again for the retries", () => {
    const first = [0, 1, 2, 3, 4].map((at) => quizCounter(at, 5, 7).p)
    expect(first).toEqual([0, 0.2, 0.4, 0.6, 0.8])
    expect(quizCounter(5, 5, 7)).toMatchObject({ p: 0, pass: "again" })
    expect(quizCounter(6, 5, 7).p).toBe(0.5)
    expect(quizCounter(7, 5, 7)).toMatchObject({ p: 1, pass: "done" })
})

test("an answered question counts in the bar: full once the first pass's last question is answered", () => {
    expect(quizCounter(4, 5, 7, true).p).toBe(1)
    expect(quizCounter(4, 5, 7, true).text).toBe("5 / 5")
    expect(quizCounter(6, 5, 7, true).p).toBe(1)
})

test("nothing missed: no second pass", () => {
    expect(quizCounter(5, 5, 5)).toEqual({ text: "", p: 1, pass: "done" })
})
