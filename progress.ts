// ── Progress: what has been studied, and how it is going ───────────────────
// Drawn from the review log (reviewlog.ts: answers per day, every device)
// and the words' progress (review.ts: how well each is known now).
import { currentLog, type Counts } from "./reviewlog.ts"
import { ICON_STUDY } from "./ui.ts"
import { allCards, dueAt, isKnown, isNew, nextDue, whenText, isStruggling, oneCardPerWord, studyOutlook, studyPool } from "./review.ts"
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
        remembered30: reviews30 ? 1 - again30 / reviews30 : null,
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
function studyNowHtml(now = new Date()): string {
    const pool = studyPool("all")
    if (!pool.length) return ""
    // The same count as the bar's Study badge and the home strip (studyOutlook).
    const { toStudy, freshInSession, due, dueToday } = studyOutlook(pool, now)
    const next = nextDue(pool, now)
    // Words studied today come back later today (FSRS's short steps): said
    // here, so the count growing then is expected, and it matches Coming up.
    const later = dueToday - due
    const holds = toStudy ? `${toStudy} to study${freshInSession ? ` · ${freshInSession} new` : ""}${later ? ` · ${later} more later today` : ""}` : ""
    const sub = holds || (next ? `Nothing to study · next review ${whenText(next)}` : "Nothing to study")
    return `<button type="button" class="btn btn-primary pg-study" id="pg-study" onclick="window.quizAll()">${ICON_STUDY}<span class="pg-study-text"><span class="pg-study-label">${holds ? "Study now" : "Study anyway"}</span><span class="pg-study-sub">${sub}</span></span></button>`
}

export function renderProgress() {
    const el = document.getElementById("progress-body")
    if (!el) return
    const p = progressData()
    if (!p.everStudied) {
        el.innerHTML = `${studyNowHtml()}<div class="empty-note">
            <p class="empty-note-title">Nothing studied yet</p>
            <p>Study a few cards, and how it's going shows here: each day's answers, what you know, and what's coming up.</p>
        </div>`
        return
    }
    const pct = p.remembered30 === null ? "–" : `${Math.round(p.remembered30 * 100)}%`
    el.innerHTML = `${studyNowHtml()}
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

export function homeProgressHtml(now = new Date()): string {
    const p = progressData(now)
    if (!p.everStudied) return ""
    const today = p.days[p.days.length - 1]!.total
    const { toStudy, due, dueToday } = studyOutlook(studyPool("all"), now)
    const later = dueToday - due
    const stat = (n: number, label: string) => `<span class="hp-stat"><b>${n}</b> ${label}</span>`
    const w = p.words
    return `<button type="button" class="hp" onclick="window.showProgressView()" aria-label="Progress: ${p.streak} ${p.streak === 1 ? "day" : "days"} in a row, ${toStudy} to study, ${today} answered today. Open Progress">
        <span class="hp-stats">${stat(p.streak, p.streak === 1 ? "day in a row" : "days in a row")}${stat(toStudy, "to study")}${later ? stat(later, "more later today") : ""}${stat(today, "answered today")}</span>
        ${strengthBar(w, "hp-bar")}
        <span class="hp-foot"><span>${w.known} known · ${w.learning} learning · ${w.struggling} struggling · ${w.fresh} new</span><span class="hp-open">Progress ›</span></span>
    </button>`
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
