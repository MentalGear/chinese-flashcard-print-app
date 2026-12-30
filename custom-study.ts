// ── Custom Study ────────────────────────────────────────────────────────────
// The sidebar's second button: study outside the day's set. Four choices,
// each with what it would bring: more new words, the words past their day,
// tomorrow's words early, or free practice (any words; the schedule is left
// as it is). From every collection, or the ones last chosen (kept). Start opens Study with
// those words (review.ts setNextSession).
import { app } from "./state.ts"
import { allCards, customChoices, setNextSession, setPractising } from "./review.ts"
import { esc } from "./ui.ts"

type Choice = "more" | "overdue" | "ahead" | "free"
let choice: Choice = "more"
// The collections to study from: every one, or those last chosen by hand,
// kept for next time (a collection since deleted just drops out).
const FROM_PREF = "cc-custom-study-from"
function chosenFrom(): string[] {
    try {
        const v = JSON.parse(localStorage.getItem(FROM_PREF) || "[]")
        return Array.isArray(v) ? v.filter((n) => typeof n === "string" && Object.hasOwn(app.collections, n)) : []
    } catch (err) {
        console.warn("Custom Study collections unreadable:", err)
        return []
    }
}
function keepFrom(names: string[]) {
    try { localStorage.setItem(FROM_PREF, JSON.stringify(names)) } catch (err) { console.warn("Custom Study collections not saved:", err) }
}

const TEXT: Record<Choice, [string, string]> = {
    more: ["Learn more new words", "Five more new words, beyond what the day brings."],
    overdue: ["Catch up", "The words past their day, oldest first. Answers count as reviews."],
    ahead: ["Review ahead", "Tomorrow's words, early. Their next day moves less than on time."],
    free: ["Practise freely", "Any words, as often as you like. The schedule is left as it is."],
}
const pool = () => {
    const from = chosenFrom()
    return from.length ? from.flatMap((n) => app.collections[n]!.cards) : allCards()
}
function html(): string {
    const c = customChoices(pool())
    const n: Record<Choice, string> = { more: `${c.more.length} new`, overdue: `${c.overdue.length} overdue`, ahead: `${c.ahead.length} tomorrow`, free: `${c.free.length} words` }
    const size: Record<Choice, number> = { more: c.more.length, overdue: c.overdue.length, ahead: c.ahead.length, free: c.free.length }
    if (!size[choice]) choice = (["more", "overdue", "ahead", "free"] as Choice[]).find((k) => size[k]) ?? "free"
    const opt = (k: Choice) =>
        `<label class="cs-opt"><input type="radio" name="cs-choice" value="${k}"${choice === k ? " checked" : ""}${size[k] ? "" : " disabled"}><span class="cs-dot" aria-hidden="true"></span><span class="cs-text"><b>${TEXT[k][0]}</b><span>${TEXT[k][1]}</span></span><span class="cs-n">${n[k]}</span></label>`
    const from = chosenFrom()
    const chip = (name: string | null, label: string) => {
        const on = name === null ? !from.length : from.includes(name)
        return `<button type="button" class="cs-chip" ${name === null ? "data-cs-every" : `data-cs-from="${esc(name)}"`} aria-pressed="${on}">${label}</button>`
    }
    const names = Object.keys(app.collections).sort((a, b) => (app.collections[b]!.createdAt || 0) - (app.collections[a]!.createdAt || 0))
    const start: Record<Choice, string> = { more: `Start: ${c.more.length} new words`, overdue: `Start: ${c.overdue.length} words`, ahead: `Start: ${c.ahead.length} words`, free: "Start practising" }
    return `<div class="cs-head"><h2 id="cs-title">Custom Study</h2><button type="button" class="cs-close" data-cs="close" aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <p class="cs-lead">Study beyond the day's set: anything here is up to you.</p>
        <div class="cs-from"><span>From</span><div>${chip(null, "Every collection")}${names.map((n) => chip(n, esc(n))).join("")}</div></div>
        <div class="cs-opts" role="radiogroup" aria-label="What to study">${(["more", "overdue", "ahead", "free"] as Choice[]).map(opt).join("")}</div>

        <div class="cs-foot"><button type="button" class="btn btn-secondary" data-cs="close">Cancel</button><button type="button" class="btn btn-primary" data-cs="start"${size[choice] ? "" : " disabled"}>${start[choice]}</button></div>`
}
function dialog(): HTMLDialogElement {
    let d = document.getElementById("custom-study") as HTMLDialogElement | null
    if (!d) {
        d = document.createElement("dialog")
        d.id = "custom-study"
        d.className = "cs-dialog"
        d.setAttribute("aria-labelledby", "cs-title")
        document.body.appendChild(d)
        d.addEventListener("click", (e) => {
            const t = e.target as HTMLElement
            if (t === d) return d!.close() // the backdrop
            const act = t.closest<HTMLElement>("[data-cs]")?.dataset.cs
            const every = t.closest("[data-cs-every]")
            const one = t.closest<HTMLElement>("[data-cs-from]")?.dataset.csFrom
            if (every || one) {
                // chosen by hand, kept for next time; every collection clears the choice
                const from = new Set(chosenFrom())
                if (every) from.clear()
                else if (from.has(one!)) from.delete(one!)
                else from.add(one!)
                keepFrom([...from])
                d!.innerHTML = html()
            } else if (act === "close") d!.close()
            else if (act === "start") start()
        })
        d.addEventListener("change", (e) => {
            const v = (e.target as HTMLInputElement).value as Choice
            if (v in TEXT) { choice = v; d!.innerHTML = html() }
        })
    }
    return d
}
function start() {
    const c = customChoices(pool())
    const cards = choice === "more" ? c.more : choice === "overdue" ? c.overdue : choice === "ahead" ? c.ahead : c.free
    if (!cards.length) return
    dialog().close()
    setNextSession(cards)
    setPractising(choice === "free")
    app.studyScope = "all" // the words chosen above, from any collections
    ;(window as any).openStudy(false)
}
;(window as any).openCustomStudy = () => {
    const d = dialog()
    d.innerHTML = html()
    d.showModal()
}
;(window as any).studyEverything = () => {
    app.studyScope = "all"
    ;(window as any).openStudy(false)
}
