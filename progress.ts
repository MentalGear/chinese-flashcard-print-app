// ── Progress: what has been studied, and how it is going ───────────────────
// Drawn from the review log (reviewlog.ts: answers per day, every device)
// and the words' progress (review.ts: how well each is known now).
import { currentLog, type Counts } from "./reviewlog.ts"
import { allCards, dueAt, isNew, isStruggling, recallNow, studyPool } from "./review.ts"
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
    const words = { known: 0, learning: 0, struggling: 0, fresh: 0 }
    const pool = studyPool("all")
    for (const c of pool) {
        if (isNew(c)) words.fresh++
        else if (isStruggling(c, now)) words.struggling++
        else if ((recallNow(c, now) ?? 0) >= 0.85) words.known++
        else words.learning++
    }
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
function wordsBar(p: ProgressData): string {
    const w = p.words
    const all = w.known + w.learning + w.struggling + w.fresh
    if (!all) return `<p class="pg-empty">No words yet.</p>`
    const part = (n: number, cls: string, label: string) => (n ? `<span class="pg-seg ${cls}" style="flex-grow: ${n}" title="${label}: ${n}"></span>` : "")
    const key = (n: number, cls: string, label: string) => `<li><span class="pg-dot ${cls}" aria-hidden="true"></span>${label} <b>${n}</b></li>`
    return `<div class="pg-segs" role="img" aria-label="${w.known} known, ${w.learning} learning, ${w.struggling} struggling, ${w.fresh} new">${part(w.known, "is-known", "Known")}${part(w.learning, "is-learning", "Learning")}${part(w.struggling, "is-struggling", "Struggling")}${part(w.fresh, "is-new", "New")}</div>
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

export function renderProgress() {
    const el = document.getElementById("progress-body")
    if (!el) return
    const p = progressData()
    if (!p.everStudied) {
        el.innerHTML = `<div class="empty-note">
            <p class="empty-note-title">Nothing studied yet</p>
            <p>Study a few cards, and how it's going shows here: each day's answers, what you know, and what's coming up.</p>
        </div>`
        return
    }
    const pct = p.remembered30 === null ? "–" : `${Math.round(p.remembered30 * 100)}%`
    el.innerHTML = `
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
