// Study mode: a deck of the collection's cards, one at a time.
//
//   tap or Space          show the pinyin, tap again for the meaning
//   swipe right or →      got it      (FSRS Good)
//   swipe up or ↑         hard
//   swipe left or ←       again       (the card comes back later this session)
//   the three buttons below do the same; Escape or ✕ leaves.
//
// The card follows the finger, tilts and shows a stamp for the answer it is
// heading to; let go past the line (or with a quick flick) and it flies off,
// otherwise it springs back. The cards below move up as the stack advances.
// Answers are saved as they are given (review.ts schedules each card).
import { app, getMyCards } from "./state.ts"
import { esc } from "./ui.ts"
import { openOverlay, closeOverlay, pushDialogEntry, popDialogEntry } from "./dialogs.ts"
import { saveState } from "./persist.ts"
import { answerCard, chineseVoice, countDue, nextDue, sessionCards, speak, type Answer } from "./review.ts"

type Session = {
    collection: string
    queue: string[] // card ids still to answer; again-cards go back in
    total: number // cards in the session (each counted once)
    done: Set<string> // answered got it or hard
    tally: Record<Answer, number>
    streak: number
    all: boolean
}
let session: Session | null = null
let reveal = 0 // 0 hanzi, 1 + pinyin, 2 + meaning
let busy = false // a card is flying off

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null
const cardById = (id: string) => getMyCards().find((c) => c.id === id)

// ── Opening and closing ────────────────────────────────────────────────────

;(window as any).openStudy = (all = false) => {
    if (!app.currentCollection) return
    const cards = sessionCards(getMyCards(), all)
    session = {
        collection: app.currentCollection,
        queue: cards.map((c) => c.id),
        total: cards.length,
        done: new Set(),
        tally: { again: 0, hard: 0, good: 0 },
        streak: 0,
        all,
    }
    const dialog = $("study-modal")
    if (!dialog?.classList.contains("open")) {
        openOverlay("study-modal")
        pushDialogEntry("study")
    }
    render()
    chineseVoice().then((v) => $("study-modal")?.classList.toggle("has-voice", !!v))
}
;(window as any).closeStudy = () => {
    closeOverlay("study-modal")
    popDialogEntry("study")
}
// However it closes (✕, Escape, Back), the session ends and the collection
// redraws with its new due counts.
document.getElementById("study-modal")?.addEventListener("close", () => {
    session = null
    if (app.currentView === "collection") (window as any).rerenderAfterStudy?.()
})

// ── Drawing ──────────────────────────────────────────────────────────────────

function cardFace(c: any): string {
    const syllables = String(c.customPinyin || c.pinyin || "").split(/[\u200b\s]+/).filter(Boolean)
    const meanings = String(c.customEnglish || c.english || "")
        .replace(/ \(\.\.\.\)$/, "")
        .split("; ")
        .filter((m) => m.trim())
        .slice(0, 4)
    const size = c.simp.length > 4 ? "3.6rem" : c.simp.length > 2 ? "5rem" : "6.6rem"
    return `
        <button type="button" class="sc-speak" data-study="speak" aria-label="Hear it" title="Hear it">${ICON_SPEAKER}</button>
        <div class="sc-hanzi" style="font-size: calc(${size} * var(--ui-hanzi, 1))">${esc(c.simp)}</div>
        <div class="sc-pinyin" aria-hidden="${reveal < 1}">${syllables.map((s, i) => `<span style="--i:${i}">${esc(s)}</span>`).join(" ")}</div>
        <ul class="sc-meaning" aria-hidden="${reveal < 2}">${meanings.map((m, i) => `<li style="--i:${i}">${esc(m)}</li>`).join("")}</ul>
        ${c.notes ? `<p class="sc-note" aria-hidden="${reveal < 2}">${esc(c.notes)}</p>` : ""}
        <p class="sc-hint">${reveal === 0 ? "Tap to see the pinyin" : reveal === 1 ? "Tap again for the meaning" : ""}</p>
        <span class="sc-stamp" data-stamp="good">Got it</span>
        <span class="sc-stamp" data-stamp="hard">Hard</span>
        <span class="sc-stamp" data-stamp="again">Again</span>`
}

function render() {
    const stage = $("study-stage")
    if (!stage || !session) return
    reveal = 0
    busy = false
    const left = session.queue.length
    const answered = session.total - new Set(session.queue).size
    $("study-progress")?.style.setProperty("--p", String(session.total ? answered / session.total : 1))
    const count = $("study-count")
    if (count) count.textContent = session.total ? `${Math.min(answered + 1, session.total)} / ${session.total}` : ""
    $("study-modal")?.classList.toggle("is-finished", left === 0)
    $("study-modal")?.classList.toggle("is-empty", session.total === 0)

    if (left === 0) {
        stage.innerHTML = session.total === 0 ? emptyHtml() : resultsHtml()
        focusSoon(stage.querySelector<HTMLElement>(".btn-cta"))
        return
    }
    // The top card and up to two under it (the stack you see behind).
    const ids = session.queue.slice(0, 3)
    stage.innerHTML = ids
        .map((id, depth) => {
            const c = cardById(id)
            if (!c) return ""
            return depth === 0
                ? `<div class="study-card is-top" id="study-top" data-id="${esc(id)}" tabindex="0" role="group" aria-label="${esc(c.simp)}: tap to reveal">${cardFace(c)}</div>`
                : // Laid out exactly like the top card, so moving up is only a brightening.
                  `<div class="study-card is-under" style="--d:${depth}" aria-hidden="true" inert>${cardFace(c)}</div>`
        })
        .reverse()
        .join("")
    const top = $("study-top")
    if (top) {
        bindGestures(top)
        focusSoon(top)
    }
}

// The dialog becomes visible a frame after it opens (its fade starts then),
// and hidden things can't take focus: focus once it shows.
function focusSoon(el: HTMLElement | null) {
    requestAnimationFrame(() => requestAnimationFrame(() => el?.isConnected && el.focus({ preventScroll: true })))
}

function emptyHtml(): string {
    const next = nextDue(getMyCards())
    const all = getMyCards().filter((c) => !c.hidden).length
    return `<div class="study-end">
        ${ICON_DONE}
        <h3>All caught up</h3>
        <p>${next ? `Next card is due ${whenText(next)}.` : "No cards to study yet."}</p>
        <div class="study-end-actions">
            <button type="button" class="btn btn-secondary" onclick="window.closeStudy()">Done</button>
            ${all ? `<button type="button" class="btn btn-primary btn-cta" onclick="window.openStudy(true)">Study all ${all} anyway</button>` : ""}
        </div>
    </div>`
}

function resultsHtml(): string {
    const s = session!
    const known = s.tally.good + s.tally.hard
    const share = s.total ? s.done.size / s.total : 0
    const r = 34
    const len = 2 * Math.PI * r
    const next = nextDue(getMyCards())
    return `<div class="study-end">
        <svg class="study-ring" width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
            <circle cx="46" cy="46" r="${r}" class="ring-track"/>
            <circle cx="46" cy="46" r="${r}" class="ring-fill" style="--len:${len.toFixed(1)}; --off:${(len * (1 - share)).toFixed(1)}"/>
        </svg>
        <h3>${s.total} card${s.total === 1 ? "" : "s"} studied</h3>
        <p class="study-tally"><span>${s.tally.good} got it</span><span>${s.tally.hard} hard</span><span>${s.tally.again} again</span></p>
        <p>${known === s.total && s.tally.again === 0 ? "Every one on the first try." : "Cards you missed come back sooner."}${next ? ` Next review ${whenText(next)}.` : ""}</p>
        <div class="study-end-actions">
            <button type="button" class="btn btn-secondary" onclick="window.openStudy(true)">Study all again</button>
            <button type="button" class="btn btn-primary btn-cta" onclick="window.closeStudy()">Done</button>
        </div>
    </div>`
}

function whenText(d: Date): string {
    const now = new Date()
    const mins = Math.round((d.getTime() - now.getTime()) / 60000)
    if (mins <= 1) return "now"
    if (mins < 60) return `in ${mins} minutes`
    const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const days = Math.round((startOfDay(d) - startOfDay(now)) / 86400000)
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    if (days === 0) return `today at ${time}`
    if (days === 1) return "tomorrow"
    if (days < 7) return `on ${d.toLocaleDateString([], { weekday: "long" })}`
    return `on ${d.toLocaleDateString([], { day: "numeric", month: "short" })}`
}

// ── Revealing and answering ──────────────────────────────────────────────────

function revealMore() {
    const top = $("study-top")
    const c = top && cardById(top.dataset.id || "")
    if (!top || !c || reveal >= 2) return
    reveal += 1
    top.classList.add(`show-${reveal}`)
    top.setAttribute("aria-label", `${c.simp}: ${reveal === 1 ? c.customPinyin || c.pinyin : "meaning shown"}`)
    top.querySelector(".sc-pinyin")?.setAttribute("aria-hidden", String(reveal < 1))
    top.querySelector(".sc-meaning")?.setAttribute("aria-hidden", String(reveal < 2))
    top.querySelector(".sc-note")?.setAttribute("aria-hidden", String(reveal < 2))
    const hint = top.querySelector(".sc-hint")
    if (hint) hint.textContent = reveal === 1 ? "Tap again for the meaning" : ""
}

const FLY: Record<Answer, { x: number; y: number; r: number }> = {
    good: { x: 1, y: -0.1, r: 18 },
    again: { x: -1, y: -0.1, r: -18 },
    hard: { x: 0, y: -1, r: 0 },
}

function answer(a: Answer, from?: { x: number; y: number; vx: number; vy: number }) {
    const s = session
    const top = $("study-top")
    if (!s || !top || busy) return
    const id = top.dataset.id || ""
    const card = cardById(id)
    if (!card) return
    busy = true
    // Save first: the answer counts even if the animation is cut short.
    answerCard(card, a)
    const col = app.collections[s.collection]
    if (col) col.lastModified = Date.now()
    saveState()

    s.tally[a] += 1
    s.queue.shift()
    if (a === "again") {
        // Back into the deck a few cards later, so it comes round again.
        s.queue.splice(Math.min(3, s.queue.length), 0, id)
        s.streak = 0
    } else {
        s.done.add(id)
        s.streak += 1
    }
    if (a === "good") burst()
    if (s.streak > 0 && s.streak % 5 === 0) cheer(`${s.streak} in a row`)

    if (reduceMotion()) return render()
    // Fly off in the answer's direction, carrying the finger's speed.
    const w = window.innerWidth
    const h = window.innerHeight
    const f = FLY[a]
    const x0 = from?.x ?? 0
    const y0 = from?.y ?? 0
    const x1 = f.x * (w * 0.75 + 200) + (from?.vx ?? 0) * 120
    const y1 = f.y * (a === "hard" ? h * 0.9 : 80) + (from?.vy ?? 0) * 120 + y0 * 0.5
    top.style.transition = "transform 340ms cubic-bezier(.25,.6,.3,1), opacity 340ms ease-in"
    top.style.transform = `translate(${x1}px, ${y1}px) rotate(${f.r + x0 / 40}deg)`
    top.style.opacity = "0"
    top.dataset.leaving = a
    // The cards underneath move up one place while it flies.
    $("study-stage")?.classList.add("is-advancing")
    setTimeout(() => {
        $("study-stage")?.classList.remove("is-advancing")
        render()
    }, 300)
}

// A few teal sparks from the card's middle on "Got it".
function burst() {
    if (reduceMotion()) return
    const stage = $("study-stage")
    if (!stage) return
    const b = document.createElement("div")
    b.className = "study-burst"
    b.innerHTML = Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45 + 22}deg"></i>`).join("")
    stage.appendChild(b)
    setTimeout(() => b.remove(), 700)
}
function cheer(text: string) {
    const el = $("study-cheer")
    if (!el) return
    el.textContent = text
    el.classList.remove("show")
    void el.offsetWidth
    el.classList.add("show")
    // Removed when done, or reopening study would play it again.
    el.addEventListener("animationend", () => el.classList.remove("show"), { once: true })
}

// ── Gestures ─────────────────────────────────────────────────────────────────
// Pointer events cover mouse, pen and touch. The thresholds are a fraction
// of the card's size, or a quick flick.
const SWIPE_FRACTION = 0.28
const FLICK_SPEED = 0.55 // px per ms

function bindGestures(card: HTMLElement) {
    let startX = 0, startY = 0, x = 0, y = 0, t0 = 0, dragging = false, id = -1
    let samples: { x: number; y: number; t: number }[] = []
    const stamps = {
        good: card.querySelector<HTMLElement>('[data-stamp="good"]'),
        again: card.querySelector<HTMLElement>('[data-stamp="again"]'),
        hard: card.querySelector<HTMLElement>('[data-stamp="hard"]'),
    }
    const direction = (dx: number, dy: number): Answer | null => {
        const w = card.offsetWidth, h = card.offsetHeight
        if (-dy > h * SWIPE_FRACTION * 0.8 && -dy > Math.abs(dx)) return "hard"
        if (Math.abs(dx) > w * SWIPE_FRACTION) return dx > 0 ? "good" : "again"
        return null
    }
    card.addEventListener("pointerdown", (e) => {
        if (busy || (e.target as HTMLElement).closest("[data-study]")) return
        id = e.pointerId
        card.setPointerCapture(id)
        startX = e.clientX
        startY = e.clientY
        x = y = 0
        t0 = performance.now()
        samples = [{ x: 0, y: 0, t: t0 }]
        dragging = false
        card.style.transition = "none"
    })
    card.addEventListener("pointermove", (e) => {
        if (e.pointerId !== id) return
        x = e.clientX - startX
        y = e.clientY - startY
        if (!dragging && Math.hypot(x, y) < 6) return
        dragging = true
        const now = performance.now()
        samples.push({ x, y, t: now })
        if (samples.length > 6) samples.shift()
        const w = card.offsetWidth, h = card.offsetHeight
        card.style.transform = `translate(${x}px, ${Math.min(y, 40)}px) rotate(${(x / w) * 10}deg)`
        // The stamp for where it's heading grows clearer with the distance.
        const toRight = Math.max(0, Math.min(1, x / (w * SWIPE_FRACTION)))
        const toLeft = Math.max(0, Math.min(1, -x / (w * SWIPE_FRACTION)))
        const toUp = Math.max(0, Math.min(1, -y / (h * SWIPE_FRACTION * 0.8))) * (Math.abs(x) < -y ? 1 : 0.3)
        stamps.good?.style.setProperty("opacity", String(toRight))
        stamps.again?.style.setProperty("opacity", String(toLeft))
        stamps.hard?.style.setProperty("opacity", String(toUp))
        card.style.setProperty("--tint-good", String(toRight))
        card.style.setProperty("--tint-again", String(toLeft))
    })
    const release = (e: PointerEvent) => {
        if (e.pointerId !== id) return
        id = -1
        if (!dragging) {
            card.style.transition = ""
            if (performance.now() - t0 < 500) revealMore()
            return
        }
        const first = samples[0]!, last = samples[samples.length - 1]!
        const dt = Math.max(1, last.t - first.t)
        const vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt
        let a = direction(x, y)
        if (!a && Math.abs(vx) > FLICK_SPEED && Math.abs(vx) > Math.abs(vy)) a = vx > 0 ? "good" : "again"
        if (!a && -vy > FLICK_SPEED && -vy > Math.abs(vx)) a = "hard"
        if (a) return answer(a, { x, y, vx, vy })
        // Not far enough: spring back, with a little overshoot.
        card.style.transition = "transform 420ms cubic-bezier(.3,1.4,.5,1)"
        card.style.transform = ""
        for (const s of Object.values(stamps)) s?.style.setProperty("opacity", "0")
        card.style.setProperty("--tint-good", "0")
        card.style.setProperty("--tint-again", "0")
    }
    card.addEventListener("pointerup", release)
    card.addEventListener("pointercancel", release)
}

// ── Keys and buttons ─────────────────────────────────────────────────────────

document.getElementById("study-modal")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-study]")
    if (!b) return
    const what = b.dataset.study
    if (what === "speak") {
        const c = cardById($("study-top")?.dataset.id || "")
        if (c) speak(c.simp)
    } else if (what === "again" || what === "hard" || what === "good") answer(what)
})
document.addEventListener("keydown", (e) => {
    if (!session || !session.queue.length || e.altKey || e.metaKey || e.ctrlKey) return
    if (!$("study-modal")?.classList.contains("open") || e.defaultPrevented) return
    if ((e.target as HTMLElement).closest("button") && (e.key === " " || e.key === "Enter")) return
    const keys: Record<string, () => void> = {
        ArrowRight: () => answer("good"),
        ArrowLeft: () => answer("again"),
        ArrowUp: () => answer("hard"),
        " ": revealMore,
        Enter: revealMore,
        "1": () => answer("again"),
        "2": () => answer("hard"),
        "3": () => answer("good"),
    }
    const run = keys[e.key]
    if (run) {
        e.preventDefault()
        run()
    }
})

// The Study button's badge: how many cards are waiting.
export function studyBadge(): string {
    const { due, fresh } = countDue(getMyCards())
    const n = due + fresh
    return n ? `<span class="study-badge" aria-label="${n} to study">${n}</span>` : ""
}

const ICON_SPEAKER = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`
const ICON_DONE = `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="study-done-icon"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>`
export const ICON_STUDY = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="13" height="17" rx="2" transform="rotate(8 12 12)"/><rect x="4" y="5" width="13" height="17" rx="2"/></svg>`
