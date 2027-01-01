import { cardFace } from "./meanings.ts"



export function isIOS(): boolean {
    return (
        (/iPad|iPhone|iPod/.test(navigator.userAgent) &&
            !(window as any).MSStream) ||
        // iPadOS 13+ reports as macOS Safari; detect via touch support
        (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
    )
}

// Icons
/** Back to the dictionary's (Reset card): a counter-clockwise arrow. */
export const ICON_RESET = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"></path><polyline points="3 3 3 9 9 9"></polyline></svg>`
export const ICON_TRASH = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`
export const ICON_CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`
export const ICON_EDIT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`
export const ICON_X = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`
export const ICON_STUDY = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="13" height="17" rx="2" transform="rotate(8 12 12)"/><rect x="4" y="5" width="13" height="17" rx="2"/></svg>`
export const ICON_ARROW_LEFT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`
export const ICON_GRID = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>`
export const ICON_LIST = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="2" width="3" height="3" rx="0.5"/><rect x="6" y="2.5" width="9" height="2" rx="1"/><rect x="1" y="6.5" width="3" height="3" rx="0.5"/><rect x="6" y="7" width="9" height="2" rx="1"/><rect x="1" y="11" width="3" height="3" rx="0.5"/><rect x="6" y="11.5" width="9" height="2" rx="1"/></svg>`
export const ICON_PALETTE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`

// Helpers
export function esc(s: string) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}


export function uiIconButton(
    icon: string,
    onClick: string,
    title = "",
    extraClass = "",
    id = "",
    style = "",
) {
    return `<button ${id ? `id="${id}"` : ""} class="btn-icon-filled ${extraClass}" onclick="${onClick}" title="${esc(title)}" style="${style}">${icon}</button>`
}


/** A card's meanings as a list: its face (meanings.ts cardFace), in its
 *  order. `chip`: on screen, the minor meanings nobody chose wait behind a
 *  "…" chip that slides them open (`open`: they are showing, kept across
 *  redraws); in print and prompts they are left out, so a printed card is
 *  exactly the card on screen. */
export function formatEnglish(c: Parameters<typeof cardFace>[0], chip: boolean, open = false): string {
    const { face, rest } = cardFace(c)
    if (!face.length) return ""
    const item = (p: string) => `<li class="definition-item">${esc(p)}</li>`
    const listHtml = face.map(item).join("")
    let chipHtml = ""
    if (chip && rest.length) {
        // The chip opens the rest below it, in its own row, the way the
        // editor's chip does, so the two look the same.
        const label = `${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}`
        // A list of its own after the meanings, so a row can keep it whole
        // while its meanings are cut short (index.html, .def-more-list).
        chipHtml = `<ul class="definition-list def-more-list"><li class="definition-item def-more${open ? " is-open" : ""}"><button type="button" class="def-more-chip" data-action="more-meanings" aria-expanded="${open}" aria-label="Show ${label}" title="${label}">${MORE_DOTS}</button><div class="ce-reveal def-more-reveal"${open ? "" : " inert"}><div class="ce-reveal-inner"><ul class="definition-list">${rest.map(item).join("")}</ul></div></div></li></ul>`
    }
    return `<ul class="definition-list">${listHtml}</ul>${chipHtml}`
}
/** The "…" chip's dots: three round boxes, centred in the chip by flex, so
 *  they sit in its middle at any text size and in any font (the "…"
 *  character sits on the text's baseline, low in the chip). */
export const MORE_DOTS = `<span class="more-dots" aria-hidden="true"><i></i><i></i><i></i></span>`
/** Cards whose "…" chip is open (by id), so a redraw or the editor keeps it. */
export const openMeanings = new Set<string>()

/** A speaker: say the word (study mode, cards). */
export const ICON_SPEAKER = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`

/** The ✕ at the end of a search field (index.html .field-clear): empties it,
 *  tells its listeners (an input event, as typing would), and keeps the
 *  keyboard there. */
export function setupFieldClear() {
    document.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>(".field-clear")
        const input = b?.closest(".field")?.querySelector<HTMLInputElement>("input")
        if (!b || !input) return
        e.preventDefault()
        input.value = ""
        input.dispatchEvent(new Event("input", { bubbles: true }))
        input.focus({ preventScroll: true })
    })
}

// ── The checkbox (one component, index.html CHECKBOX) ──────────────────────
// A box that fills with the accent and shows a tick when on (a dash when
// "mixed"). Two forms share its look: a real <input type="checkbox"> in a
// <label> (lists, filters), and a button with role="checkbox" (menus).
const TICK = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`
const DASH = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>`
/** The box alone: put it right after the input it shows (or in a role=checkbox button). */
export const checkBox = (on: boolean | "mixed" = false) => `<span class="ui-check-box" data-on="${on}" aria-hidden="true">${on === "mixed" ? DASH : TICK}</span>`
/** A checkbox in a menu or bar: a button with role="checkbox". */
export const checkButton = (o: { id?: string; label: string; on: boolean; onclick: string; title?: string }) =>
    `<button type="button" role="checkbox" class="ui-check"${o.id ? ` id="${o.id}"` : ""} aria-checked="${o.on}" onclick="${o.onclick}"${o.title ? ` title="${o.title}"` : ""}>${checkBox(o.on)}<span>${o.label}</span></button>`

/** A collection's name inside a sentence ("Added 你 to “Greetings”"): quoted,
 *  so a name reads as one, whatever words it has. Every sentence naming a
 *  collection goes through this (escape it too when it goes into HTML). */
export const quoted = (name: string) => `“${name}”`

/** Redraws `el` as `html` by changing only what differs: equal nodes stay
 *  (no flicker, no lost focus, scroll or open state), an element with the
 *  same tag and attributes is patched inside, anything else is replaced.
 *  An element marked data-keep that is empty in the new markup keeps the
 *  content it was given afterwards by script (a drawn QR code, say). */
export function patchHtml(el: Element, html: string) {
    const t = document.createElement("template")
    t.innerHTML = html
    patchKids(el, t.content)
}
function sameShell(a: Element, b: Element) {
    if (a.tagName !== b.tagName || a.attributes.length !== b.attributes.length) return false
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) return false
    return true
}
function patchKids(into: Node, from: Node) {
    const want = [...from.childNodes]
    want.forEach((n, i) => {
        const have = into.childNodes[i]
        if (!have) return into.appendChild(n)
        if (have.isEqualNode(n)) return
        if (have instanceof Element && n instanceof Element && sameShell(have, n)) {
            if (n.hasAttribute("data-keep") && !n.childNodes.length) return
            return patchKids(have, n)
        }
        into.replaceChild(n, have)
    })
    while (into.childNodes.length > want.length) into.lastChild!.remove()
}

/** The page's top scroll hint starts below whatever sticks to the top of the
 *  page's scroller (a list's header, the search's strip), so it fades the
 *  rows going under it, never the header itself (index.html LAYERS, SCROLL
 *  HINTS): --sh-head on the scroller is where that sticky element ends. */
export function trackStickyHead() {
    const canvas = document.getElementById("main-canvas")
    if (!canvas) return
    let watched: Element | null = null
    const sizes = new ResizeObserver(() => update())
    const update = () => {
        const el = [...canvas.querySelectorAll<HTMLElement>(".ld-head:not(.el-cards > .ld-head), .sr-mode")].find((e) => e.offsetParent !== null && getComputedStyle(e).position === "sticky")
        if (el !== watched) {
            if (watched) sizes.unobserve(watched)
            if (el) sizes.observe(el)
            watched = el ?? null
        }
        if (!el) return canvas.style.removeProperty("--sh-head")
        const pt = parseFloat(getComputedStyle(canvas).paddingTop) || 0
        const stuckAt = (parseFloat(getComputedStyle(el).top) || 0) + pt // from the scroller's top edge
        canvas.style.setProperty("--sh-head", `${Math.max(0, Math.round(stuckAt + el.offsetHeight))}px`)
    }
    new MutationObserver(() => requestAnimationFrame(update)).observe(canvas, { childList: true, subtree: true })
    update()
}

/** A button that says what it just did, in its own place: its label
 *  crossfades to `text` (the two stacked in one cell, so the button keeps
 *  the longer one's size and nothing moves), aria-disabled meanwhile and
 *  said by a polite live region, then back after `ms`. Returns a function
 *  that puts the label back at once (a later change undoes the message). */
export function confirmInButton(btn: HTMLElement, text: string, ms: number): () => void {
    if (!btn.querySelector(":scope > .cib")) {
        const label = btn.textContent?.trim() ?? ""
        btn.innerHTML = `<span class="cib"><span class="cib-label">${esc(label)}</span><span class="cib-label cib-done" aria-hidden="true"></span></span><span class="sr-only cib-live" aria-live="polite"></span>`
    }
    const done = btn.querySelector<HTMLElement>(".cib-done")!, live = btn.querySelector<HTMLElement>(".cib-live")!
    done.textContent = text
    live.textContent = ""
    requestAnimationFrame(() => (live.textContent = text))
    btn.classList.add("is-confirming")
    btn.setAttribute("aria-disabled", "true")
    const timer = setTimeout(back, ms)
    function back() {
        clearTimeout(timer)
        btn.classList.remove("is-confirming")
        btn.removeAttribute("aria-disabled")
        live.textContent = ""
    }
    return back
}
