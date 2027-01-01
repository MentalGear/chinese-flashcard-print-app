// ── The quiz's counter and bar ─────────────────────────────────────────────
// A missed question is asked once more after the round's first pass (quiz.ts
// adds it to the end), but the counter never grows with it: the first pass
// counts only the round's own questions ("4 / 10", its total fixed, the bar
// only moving forward and full after the last of them); then, if any were
// missed, a second pass counts only those ("Once more: 1 / 2", its total
// the number missed, the bar starting again). Retries never count twice in
// scores or the schedule (quiz.ts choose).

/** `at`: the question now (0-based, past the end when the round is over);
 *  `first`: the round's own questions; `total`: with the retries added;
 *  `answered`: the question now has its answer (the bar counts it). */
export function quizCounter(at: number, first: number, total: number, answered = false): { text: string; p: number; pass: "first" | "again" | "done" } {
    const done = answered ? 1 : 0
    if (at < first) return { text: `${at + 1} / ${first}`, p: first ? (at + done) / first : 1, pass: "first" }
    const again = total - first
    if (again > 0 && at < total) return { text: `Once more: ${at - first + 1} / ${again}`, p: (at - first + done) / again, pass: "again" }
    return { text: "", p: 1, pass: "done" }
}
