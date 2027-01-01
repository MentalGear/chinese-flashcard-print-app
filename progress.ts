import { CALIBRATION_MIN, calibration } from "./history.ts"
// ── Progress: what has been studied, and how it is going ───────────────────
// Drawn from the review log (reviewlog.ts: answers per day, every device)
// and the words' progress (review.ts: how well each is known now).
import { currentLog, type Counts } from "./reviewlog.ts"
import { allCards, dueAt, isKnown, isNew, isStruggling, oneCardPerWord, studyOutlook, studyPool, GOALS, dailyGoal, goalToday, targetOf, setDailyGoal, studyDay, practise, setPractise, type Practise } from "./review.ts"
import { PREF_KEYS } from "./prefs.ts"
import { inUse } from "./pending-delete.ts"

const pad = (n: number) => String(n).padStart(2, "0")
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Answers per local day ("YYYY-MM-DD"), all devices added up. */
export function answersByDay(): Map<string, Counts> {
    const out = new Map<string, Counts>()
    for (const part of Object.values(currentLog())) {
        for (const [d, c] of Object.entries(part.days)) {
            const k = `${part.month}-${d}`
            const had = out.get(k) ?? ([0, 0, 0, 0, 0] as Counts)
            out.set(k, had.map((x, i) => x + (c[i] ?? 0)) as Counts)
        }
    }
    return out
}
const total = (c?: Counts) => (c ? c[0] + c[1] + c[2] + c[3] : 0)

/** Days in a row with at least one answer, ending today (or yesterday, so a
 *  streak isn't lost before today's study). */
export function streak(byDay: Map<string, Counts>, today = new Date()): number {
    let d = total(byDay.get(keyOf(today))) ? today : addDays(today, -1)
    let n = 0
    while (total(byDay.get(keyOf(d)))) {
        n++
        d = addDays(d, -1)
    }
    return n
}

export interface ProgressData {
    streak: number
    days: { key: string; date: Date; total: number; again: number; fresh: number }[]
    reviews30: number
    remembered30: number | null
    words: { known: number; learning: number; struggling: number; fresh: number }
    coming: { date: Date; count: number }[]
    everStudied: boolean
}

export type Strength = { known: number; learning: number; struggling: number; fresh: number }
/** The words by how well each is known now: the one rule for the Progress
 *  page, the home page's strip and the collections' bars. `words`: one card
 *  per word (oneCardPerWord). */
export function strengthOf(words: any[], now = new Date()): Strength {
    const s = { known: 0, learning: 0, struggling: 0, fresh: 0 }
    for (const c of words) {
        if (isNew(c)) s.fresh++
        else if (isStruggling(c, now)) s.struggling++
        else if (isKnown(c, now)) s.known++
        else s.learning++
    }
    return s
}

export function progressData(now = new Date()): ProgressData {
    const byDay = answersByDay()
    const days = Array.from({ length: 30 }, (_, i) => {
        const date = addDays(now, i - 29)
        const c = byDay.get(keyOf(date))
        return { key: keyOf(date), date, total: total(c), again: c?.[0] ?? 0, fresh: c?.[4] ?? 0 }
    })
    const reviews30 = days.reduce((s, d) => s + d.total, 0)
    const again30 = days.reduce((s, d) => s + d.again, 0)
    // Each word once, whichever collections it is in.
    const pool = studyPool("all")
    const words = strengthOf(pool, now)
    // Due per day for a week; today includes everything overdue.
    const coming = Array.from({ length: 7 }, (_, i) => ({ date: addDays(now, i), count: 0 }))
    const end = addDays(now, 7).getTime()
    for (const c of pool) {
        if (isNew(c)) continue
        const t = dueAt(c, now)
        if (t.getTime() >= end) continue
        const i = Math.max(0, Math.round((addDays(t, 0).getTime() - addDays(now, 0).getTime()) / 864e5))
        if (coming[i]) coming[i]!.count++
    }
    return {
        streak: streak(byDay, now),
        days,
        reviews30,
        // retention: the first answer of the day on words already studied (the
        // history), never a new word's first sight or a retry (SRS design F10)
        remembered30: retention30() ?? (reviews30 ? 1 - again30 / reviews30 : null),
        words,
        coming,
        everStudied: [...byDay.values()].some((c) => total(c) > 0) || allCards().some((c) => inUse(c) && !isNew(c)),
    }
}

// ── Drawing ────────────────────────────────────────────────────────────────
const weekday = (d: Date) => d.toLocaleDateString([], { weekday: "short" })
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`

function tile(value: string, label: string, note = ""): string {
    return `<div class="pg-tile"><div class="pg-value">${value}</div><div class="pg-label">${label}</div>${note ? `<div class="pg-note">${note}</div>` : ""}</div>`
}

// Reviews per day: a bar each, the part you forgot drawn in its own colour.
function daysChart(p: ProgressData): string {
    const max = Math.max(1, ...p.days.map((d) => d.total))
    const W = 600, H = 120, gap = 4, bw = (W - gap * 29) / 30
    const bars = p.days
        .map((d, i) => {
            const x = i * (bw + gap)
            const h = (d.total / max) * (H - 4)
            const ha = (d.again / max) * (H - 4)
            const label = `${d.date.toLocaleDateString([], { day: "numeric", month: "short" })}: ${plural(d.total, "answer")}${d.again ? `, ${d.again} forgotten` : ""}`
            return `<g><title>${label}</title>${d.total ? `<rect class="pg-bar" x="${x.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>` : `<rect class="pg-bar-empty" x="${x.toFixed(1)}" y="${H - 2}" width="${bw.toFixed(1)}" height="2" rx="1"/>`}${d.again ? `<rect class="pg-bar-again" x="${x.toFixed(1)}" y="${(H - ha).toFixed(1)}" width="${bw.toFixed(1)}" height="${ha.toFixed(1)}" rx="2"/>` : ""}</g>`
        })
        .join("")
    const first = p.days[0]!.date.toLocaleDateString([], { day: "numeric", month: "short" })
    return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Answers per day over the last 30 days: ${p.reviews30} in all">${bars}</svg>
        <div class="pg-axis"><span>${first}</span><span>Today</span></div>`
}

// The words, by how well each is known: one bar in four parts.
/** The bar alone (the Progress page, the home strip, a collection). */
export function strengthBar(w: Strength, cls = ""): string {
    const part = (n: number, c: string, label: string) => (n ? `<span class="pg-seg ${c}" style="flex-grow: ${n}" title="${label}: ${n}"></span>` : "")
    return `<div class="pg-segs${cls ? " " + cls : ""}" role="img" aria-label="${w.known} known, ${w.learning} learning, ${w.struggling} struggling, ${w.fresh} new">${part(w.known, "is-known", "Known")}${part(w.learning, "is-learning", "Learning")}${part(w.struggling, "is-struggling", "Struggling")}${part(w.fresh, "is-new", "New")}</div>`
}
function wordsBar(p: ProgressData): string {
    const w = p.words
    const all = w.known + w.learning + w.struggling + w.fresh
    if (!all) return `<p class="pg-empty">No words yet.</p>`
    const key = (n: number, cls: string, label: string) => `<li><span class="pg-dot ${cls}" aria-hidden="true"></span>${label} <b>${n}</b></li>`
    return `${strengthBar(w)}
        <ul class="pg-key">${key(w.known, "is-known", "Known")}${key(w.learning, "is-learning", "Learning")}${key(w.struggling, "is-struggling", "Struggling")}${key(w.fresh, "is-new", "New")}</ul>`
}

// Due over the next week, a column a day.
function comingChart(p: ProgressData): string {
    const max = Math.max(1, ...p.coming.map((d) => d.count))
    return `<div class="pg-week">${p.coming
        .map(
            (d, i) =>
                `<div class="pg-day" title="${plural(d.count, "word")} due"><div class="pg-day-bar"><span style="height: ${((d.count / max) * 100).toFixed(0)}%"></span></div><div class="pg-day-n">${d.count}</div><div class="pg-day-name">${i === 0 ? "Today" : weekday(d.date)}</div></div>`,
        )
        .join("")}</div>`
}

/** Progress's main action, in its content: a session of every collection's
 *  words (the same as Study in the bar), saying what it holds. */
export function renderProgress() {
    const el = document.getElementById("progress-body")
    if (!el) return
    const p = progressData()
    if (!p.everStudied) {
        // the goal and what to practise can be set before the first answer
        el.innerHTML = goalHtml() + `<div class="empty-note">
            <p class="empty-note-title">Nothing studied yet</p>
            <p>Study a few cards, and how it's going shows here: each day's answers, what you know, and what's coming up.</p>
        </div>`
        return
    }
    const pct = p.remembered30 === null ? "–" : `${Math.round(p.remembered30 * 100)}%`
    el.innerHTML = goalHtml() + `
        <div class="pg-tiles">
            ${tile(String(p.streak), p.streak === 1 ? "day in a row" : "days in a row")}
            ${tile(String(p.reviews30), "answers in 30 days")}
            ${tile(pct, "remembered", "of answers in 30 days")}
            ${tile(String(p.words.known), p.words.known === 1 ? "word known" : "words known")}
        </div>
        <section class="pg-section"><h3 class="pg-h">Last 30 days</h3>${daysChart(p)}</section>
        <section class="pg-section"><h3 class="pg-h">Your words</h3>${wordsBar(p)}</section>
        <section class="pg-section"><h3 class="pg-h">Coming up</h3>${comingChart(p)}</section>`
}
;(window as any).renderProgress = renderProgress

// ── Progress on the home page ──────────────────────────────────────────────
// A strip above the collections: the streak, what there is to study, today's
// answers and the words by strength; it opens the Progress page. Shown once
// something has been studied. Optionally (a switch in the bar, saved), each
// collection shows its own due count and strength bar too.
export const tileProgressOn = () => localStorage.getItem(PREF_KEYS.tileProgress) === "1"
;(window as any).toggleTileProgress = () => {
    localStorage.setItem(PREF_KEYS.tileProgress, tileProgressOn() ? "0" : "1")
    ;(window as any).renderCollections?.()
}

// ── Today, on the home page ────────────────────────────────────────────────
// One card above the collections (the approved "Today" design): the day's
// goal as a ring (words answered today of today's set, flashcards and quiz
// alike: review.ts goalToday), what is left to reach it and Study now; under
// a rule, the days in a row at the goal and this week, Monday first, a ring a
// day (a finished one filled, with a check; a short one part-drawn with its
// count; days to come dashed). No vocabulary totals: Progress keeps those.
const CIRC = (r: number) => 2 * Math.PI * r
/** Words answered per study day (review.ts studyDay), every direction one. */
function wordsByStudyDay(): Map<number, Set<string>> {
    const byDay = new Map<number, Set<string>>()
    for (const part of Object.values(currentLog())) for (const [sec, k] of part.ans ?? []) {
        const d = studyDay(new Date(sec * 1000))
        ;(byDay.get(d) ?? byDay.set(d, new Set()).get(d)!).add(k.split("#")[0]!)
    }
    return byDay
}
/** A past day's target, as it was fixed that day (else the goal now). */
const targetFor = (day: number) => targetOf(day) ?? dailyGoal()
export type WeekDay = { name: string; full: string; day: number; when: "past" | "today" | "future"; words: number; target: number; done: boolean; rest: boolean }
/** This week, Monday to Sunday, in study days. */
export function weekDays(now = new Date(), byDay = wordsByStudyDay()): WeekDay[] {
    const today = studyDay(now)
    const dow = (new Date(now.getTime() - 4 * 3600e3).getDay() + 6) % 7 // Monday 0 (a study day starts at 04:00)
    const g = goalToday(now)
    const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], full = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    return names.map((name, i) => {
        const day = today - dow + i
        const words = byDay.get(day)?.size ?? 0
        const when = day < today ? "past" : day === today ? "today" : "future"
        const target = when === "today" ? g.target : targetFor(day)
        const rest = target === 0
        return { name, full: full[i]!, day, when, words, target, rest, done: when !== "future" && !rest && words >= target }
    })
}
/** Days in a row at the goal: today once it is reached, and the days before
 *  it that reached theirs. A rest day (nothing was due) neither counts nor
 *  breaks it; a day short of its goal ends it. */
export function goalStreak(now = new Date(), byDay = wordsByStudyDay()): number {
    const today = studyDay(now)
    let n = goalToday(now).done ? 1 : 0
    for (let d = today - 1; d > today - 800; d--) {
        const target = targetFor(d)
        if (target === 0) continue
        if ((byDay.get(d)?.size ?? 0) >= target) n++
        else break
    }
    return n
}
/** The longest run of days at the goal up to `upTo` (a study day), for
 *  "your longest yet". Rest days neither count nor break a run. */
export function longestGoalStreak(upTo: number, byDay = wordsByStudyDay()): number {
    let best = 0, run = 0
    for (let d = upTo - 800; d <= upTo; d++) {
        const target = targetFor(d)
        if (target === 0) continue
        if ((byDay.get(d)?.size ?? 0) >= target) best = Math.max(best, ++run)
        else run = 0
    }
    return best
}
const CHECK_BADGE = `<span class="td-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>`
/** A day's ring: filled with a check once its goal is done, a part-drawn
 *  ring with its count short of it, a dashed ghost for a day to come. */
export function dayRing(d: WeekDay): string {
    if (d.when === "future") return `<span class="td-ring-sm td-ghost" aria-hidden="true"></span>`
    const label = `${d.when === "today" ? "Today" : d.full}: ${d.rest ? `rest day${d.words ? `, ${d.words} ${d.words === 1 ? "word" : "words"}` : ""}` : d.done ? `goal reached, ${d.words} ${d.words === 1 ? "word" : "words"}` : `${d.words} of ${d.target}`}`
    if (d.done) return `<span class="td-ring-sm td-done"><svg viewBox="0 0 40 40" role="img" aria-label="${label}"><circle class="td-fill-disc" cx="20" cy="20" r="19"/><text x="20" y="24.5" text-anchor="middle" font-size="13" font-weight="700">${d.words}</text></svg>${CHECK_BADGE}</span>`
    const frac = d.target ? Math.min(1, d.words / d.target) : 0
    const c = CIRC(17)
    return `<span class="td-ring-sm"><svg viewBox="0 0 40 40" role="img" aria-label="${label}"><circle class="td-track" cx="20" cy="20" r="17" stroke-width="4"/>${frac ? `<circle class="td-fill" cx="20" cy="20" r="17" stroke-width="4" stroke-dasharray="${(frac * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 20 20)"/>` : ""}<text x="20" y="24.5" text-anchor="middle" font-size="13" font-weight="700">${d.words}</text></svg></span>`
}
/** The day's goal as a big ring: `n` of `target`, the number inside. */
export function goalRing(n: number, target: number, cls = ""): string {
    const c = CIRC(32), frac = target ? Math.min(1, n / target) : 0
    return `<svg class="td-goal-ring${cls ? " " + cls : ""}" viewBox="0 0 76 76" role="img" aria-label="${n} of ${target} ${target === 1 ? "card" : "cards"} done today" style="--ring-c: ${c.toFixed(1)}; --ring-at: ${(frac * c).toFixed(1)}"><circle class="td-track" cx="38" cy="38" r="32" stroke-width="8"/><circle class="td-fill td-goal-arc" cx="38" cy="38" r="32" stroke-width="8" transform="rotate(-90 38 38)"${frac ? "" : ' opacity="0"'}/><text x="38" y="44" text-anchor="middle" font-size="19" font-weight="700">${n}</text></svg>`
}
/** What the day's goal says: what is left, reached, or a rest day. */
export function goalLine(n: number, target: number): string {
    if (target === 0) return "Nothing is due today: a rest day"
    if (n >= target) return `Today's goal of ${target} reached`
    const left = target - n
    return `${left} more ${left === 1 ? "card" : "cards"} to reach today's goal of ${target}`
}
/** The streak, as the card shows it: the number, then Days / in a row. */
export const streakHtml = (n: number) =>
    `<div class="td-streak"><b>${n}</b><span><span class="td-days">${n === 1 ? "Day" : "Days"}</span><span class="td-inrow">in a row</span></span></div>`
export const weekHtml = (days: WeekDay[]) =>
    `<ol class="td-week" aria-label="This week">${days.map((d) => `<li class="td-day${d.when === "today" ? " is-today" : ""}${d.when === "future" ? " is-future" : ""}">${dayRing(d)}<span class="td-name">${d.when === "today" ? "Today" : d.name}</span></li>`).join("")}</ol>`

export function homeProgressHtml(now = new Date()): string {
    // a card for the day once there are words to study
    if (!allCards().some(inUse)) return ""
    const byDay = wordsByStudyDay()
    const g = goalToday(now)
    const n = byDay.get(studyDay(now))?.size ?? 0
    const reached = !g.rest && n >= g.target
    return `<section class="today${reached ? " is-reached" : ""}" aria-label="Today">
        <div class="td-top">
            <div class="td-goal">${goalRing(n, g.target)}<span>Today</span></div>
            <p class="td-line">${goalLine(n, g.target)}</p>
            <button type="button" class="btn btn-primary td-study" onclick="window.quizAll()">${reached ? "Study more" : "Study now"}</button>
        </div>
        <div class="td-foot">
            ${streakHtml(goalStreak(now, byDay))}
            ${weekHtml(weekDays(now, byDay))}
            <button type="button" class="btn-link td-progress" onclick="window.showProgressView()">Progress</button>
        </div>
    </section>`
}

/** A collection's own progress (when the switch is on): what its Study
 *  would bring (the badge's count) and its bar. */
export function collectionProgressHtml(cards: any[], now = new Date()): string {
    if (!tileProgressOn()) return ""
    const words = oneCardPerWord(cards, now)
    if (!words.length) return ""
    const { toStudy } = studyOutlook(cards, now)
    return `<div class="cp">${toStudy ? `<span class="cp-due" title="${toStudy} to study">${toStudy} to study</span>` : ""}${strengthBar(strengthOf(words, now), "cp-bar")}</div>`
}

// ── The daily goal on Progress: this week, and the setting ─────────────────
/** Seven dots, Monday to Sunday (study days): filled, the goal done; half,
 *  studied short of it; ring, a rest day; empty, nothing. Said, not cheered. */
function weekDots(): string {
    const now = new Date(), today = studyDay(now)
    const dow = (new Date(now.getTime() - 4 * 3600e3).getDay() + 6) % 7 // Monday 0
    const g = goalToday(now)
    const byDay = new Map<number, Set<string>>()
    for (const part of Object.values(currentLog())) for (const [sec, k] of part.ans ?? []) {
        const d = studyDay(new Date(sec * 1000))
        ;(byDay.get(d) ?? byDay.set(d, new Set()).get(d)!).add(k.split("#")[0]!)
    }
    const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    return names.map((n, i) => {
        const d = today - dow + i
        const words = byDay.get(d)?.size ?? 0
        // a past day against its own target, as it was fixed (else the goal now)
        const target = targetOf(d) ?? dailyGoal()
        const state = d > today ? "future" : d === today ? (g.rest ? "rest" : g.done ? "done" : words ? "part" : "none") : target === 0 ? "rest" : words >= target ? "done" : words ? "part" : "none"
        return `<span class="wk-day" data-state="${state}" title="${n}: ${state === "done" ? "goal done" : state === "part" ? `${words} words` : state === "rest" ? "rest day" : state === "future" ? "" : "nothing"}"><i aria-hidden="true"></i>${n.slice(0, 2)}</span>`
    }).join("")
}
// What each choice of directions costs, at a goal of 20 (SRS design D5, lab/sim3.ts)
const PRACTISE_NOTE: Record<Practise, string> = {
    read: "About 620 new words a year at 20 a day.",
    "read-listen": "A word adds listening once you have read it well for 3 weeks. About 380 new words a year at 20 a day.",
    all: "A word adds listening once you read it well for 3 weeks, then speaking once you hear it well; you grade your own speaking. About 270 new words a year at 20 a day.",
}
// The three choices, each adding a way of knowing a word to the one before.
const SKILL = { read: ["Read", "see the characters"], listen: ["Listen", "hear the word"], speak: ["Speak", "say it from its meaning"] } as const
const PRACTISE_OPTS: [Practise, string, (keyof typeof SKILL)[]][] = [
    ["read", "Reading", ["read"]],
    ["read-listen", "Reading and listening", ["read", "listen"]],
    ["all", "All three", ["read", "listen", "speak"]],
]
const practiseOpt = ([v, title, skills]: [Practise, string, (keyof typeof SKILL)[]]) =>
    `<button type="button" role="radio" class="pg-opt" aria-checked="${practise() === v}" onclick="window.setPractiseDirs('${v}')">
        <b>${title}</b>
        <span class="pg-skills">${(["read", "listen", "speak"] as const).map((k) => `<span class="pg-skill${skills.includes(k) ? " is-on" : ""}" title="${SKILL[k][1]}">${SKILL[k][0]}</span>`).join("")}</span>
    </button>`
;(window as any).setPractiseDirs = (v: Practise) => {
    setPractise(v) // turning a direction off pauses its words; nothing is lost
    renderProgress()
    ;(window as any).renderBars?.()
}
function calibrationHtml(): string {
    const c = calibration()
    if (c.n < CALIBRATION_MIN) return `<p class="pg-calib">How well the schedule fits you: not enough reviews yet (${c.n} of ${CALIBRATION_MIN}).</p>`
    return `<p class="pg-calib">How well the schedule fits you: it expected you to remember ${Math.round(c.predicted * 100)}% of ${c.n} reviews; you remembered ${Math.round(c.actual * 100)}%.</p>`
}
function goalHtml(): string {
    const g = goalToday()
    const now = dailyGoal()
    const chip = (n: number) => `<button type="button" role="radio" aria-checked="${n === now}" aria-pressed="${n === now}" onclick="window.setGoal(${n})">${n}</button>`
    // Today, then the two choices, each a question with its answers and what
    // the chosen one means; how well the schedule fits, quietly, at the foot.
    return `<section class="pg-goal" aria-label="Daily goal">
        <div class="pg-today"><h2>Today</h2><p>${g.rest ? "Nothing was due: a rest day." : `<b>${g.counted} of ${g.target}</b> words${g.done ? " · the day's goal is done" : ""}`}</p></div>
        <div class="wk" aria-label="This week">${weekDots()}</div>
        <div class="pg-plan" role="group" aria-labelledby="pg-plan-h">
        <div class="pg-plan-head"><h2 id="pg-plan-h">Study plan</h2><p>What Study asks you each day. A choice here applies from your next session.</p></div>
        <div class="pg-q">
            <h3 id="pg-practise">What do you want to practise?</h3>
            <div class="pg-opts" role="radiogroup" aria-labelledby="pg-practise">${PRACTISE_OPTS.map(practiseOpt).join("")}</div>
            <p class="pg-note">${PRACTISE_NOTE[practise()]}</p>
        </div>
        <div class="pg-q">
            <h3 id="pg-goal-q">Words a day</h3>
            <div class="pg-q-row"><div class="seg-control pg-goals" role="radiogroup" aria-labelledby="pg-goal-q">${GOALS.map(chip).join("")}</div>
            <p class="pg-note">Reviews come first; new words fill the rest, up to ${Math.floor(now / 2)} a day.${now === g.g ? "" : ` <b>From tomorrow: ${now} a day.</b>`}</p></div>
        </div>
        </div>
        ${calibrationHtml()}
    </section>`
}
;(window as any).setGoal = (n: number) => {
    setDailyGoal(n)
    renderProgress()
}

/** Share remembered among rated reviews in the last 30 days (null: too few to say). */
function retention30(now = new Date()): number | null {
    const since = Math.floor(now.getTime() / 1000) - 30 * 86400
    let n = 0, kept = 0
    for (const part of Object.values(currentLog())) for (const [sec, , grade, fresh] of part.ans ?? []) {
        if (sec < since || fresh) continue
        n++
        if (grade > 0) kept++
    }
    return n >= 10 ? kept / n : null
}
