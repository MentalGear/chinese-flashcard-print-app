// ── The back of a printed card fits, by construction ───────────────────────
// A back has room for so much text: a long note, a long meaning, or large
// text sizes can need more. Measured on the print layout itself, each back
// that doesn't fit gets its text made smaller (--fit, which every back font
// size is multiplied by), down to MIN_FIT; if even that doesn't fit, its text
// ends at the last whole line, with a fade (never a line cut through), and
// it is reported. The print dialog names those cards.
export const MIN_FIT = 0.7

export interface FitReport {
    /** Ids of cards whose back is printed smaller to fit. */
    smaller: string[]
    /** Ids of cards whose back is cut, even at the smallest size. */
    cut: string[]
    /** Of the backs that fit as designed, the one with the least room left:
     *  the print preview shows it when none had to change. */
    fullest?: string
}

const clips = (el: Element) => {
    const o = getComputedStyle(el)
    return o.overflow !== "visible" || o.overflowY !== "visible"
}
// Every text line on a back, with the bottom it must stay above: the card's
// inner edge, or the area that clips it (an A8 back's meaning box).
interface Line { top: number; bottom: number; limit: number; clipper: HTMLElement }
function lines(outer: HTMLElement): Line[] {
    const card = outer.querySelector<HTMLElement>(".card") ?? outer
    const cs = getComputedStyle(card)
    const cardBottom = card.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth)
    const out: Line[] = []
    const walk = document.createTreeWalker(outer, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent?.trim() || !n.parentElement || n.parentElement.closest(".print-hsk-badge")) continue
        let clipper: HTMLElement = card
        let limit = cardBottom
        for (let p: HTMLElement | null = n.parentElement; p && p !== card; p = p.parentElement) {
            if (clips(p)) {
                const b = p.getBoundingClientRect().bottom
                if (b < limit) {
                    limit = b
                    clipper = p
                }
            }
        }
        const r = document.createRange()
        r.selectNodeContents(n)
        for (const rect of r.getClientRects()) if (rect.height) out.push({ top: rect.top, bottom: rect.bottom, limit, clipper })
    }
    return out
}
// Past its limit: more than a sliver of the line (a glyph's box can hang a
// little past its line, which shows nothing).
const over = (l: Line) => l.bottom - l.limit > Math.max(0.5, 0.15 * (l.bottom - l.top))
const fits = (outer: HTMLElement) => lines(outer).every((l) => !over(l) || l.top >= l.limit - 0.5 && isCutAt(l))
// A line wholly below an edge that print-fit itself set (is-cut) is hidden on purpose.
const isCutAt = (l: Line) => l.clipper.classList.contains("is-cut") || !!l.clipper.querySelector(".is-cut")

/** Fits every back in `root` (print sheets or the preview). */
export function fitBacks(root: ParentNode): FitReport {
    const report: FitReport = { smaller: [], cut: [] }
    let least = Infinity
    for (const outer of root.querySelectorAll<HTMLElement>(".print-back .print-card-outer:not(.empty)")) {
        // Start from the card as designed.
        outer.style.removeProperty("--fit")
        for (const el of outer.querySelectorAll<HTMLElement>(".is-cut")) {
            el.classList.remove("is-cut")
            el.style.removeProperty("max-height")
        }
        if (fits(outer)) {
            const slack = Math.min(...lines(outer).map((l) => l.limit - l.bottom))
            if (outer.dataset.card && slack < least) {
                least = slack
                report.fullest = outer.dataset.card
            }
            continue
        }
        const word = outer.dataset.card ?? ""
        const set = (f: number) => outer.style.setProperty("--fit", String(Math.round(f * 1000) / 1000))
        set(MIN_FIT)
        if (fits(outer)) {
            // The largest size that fits (a few halvings are plenty).
            let lo = MIN_FIT
            let hi = 1
            for (let i = 0; i < 6; i++) {
                const mid = (lo + hi) / 2
                set(mid)
                if (fits(outer)) lo = mid
                else hi = mid
            }
            set(lo)
            report.smaller.push(word)
            continue
        }
        // Still too much: each area that clips ends between its last whole line
        // and the next. (A glyph's box can be taller than its line, so the cut
        // goes midway between them, not at either box's edge.) Ending one area
        // early can move the rest, so this repeats until every line fits.
        for (let pass = 0; pass < 4 && !fits(outer); pass++) {
            const all = lines(outer)
            for (const limitedBy of new Set(all.filter((l) => over(l) && !(l.top >= l.limit - 0.5 && isCutAt(l))).map((l) => l.clipper))) {
                const mine = all.filter((l) => l.clipper === limitedBy).sort((a, b) => a.top - b.top)
                const firstOut = mine.findIndex(over)
                const lastIn = firstOut > 0 ? mine[firstOut - 1]! : null
                // The card itself is the limit: its content area is what ends early.
                const clipper = limitedBy.classList.contains("card")
                    ? (limitedBy.querySelector<HTMLElement>(".flashcard-back, .a8-flashcard-back") ?? limitedBy)
                    : limitedBy
                const top = clipper.getBoundingClientRect().top
                const end = lastIn ? (lastIn.bottom + Math.max(lastIn.bottom, mine[firstOut]!.top)) / 2 : top
                // In the clipper's own pixels (in case it is drawn scaled).
                const scale = clipper.getBoundingClientRect().height / (clipper.offsetHeight || 1)
                clipper.style.maxHeight = `${Math.max(0, (Math.min(end, mine[firstOut]!.limit) - top) / (scale || 1))}px`
                clipper.classList.add("is-cut")
            }
        }
        report.cut.push(word)
    }
    return report
}

/** Fits the backs in the print area, laid out for printing off-screen
 *  (html.print-measuring) so they can be measured. What it sets (--fit, the
 *  cut heights) stays on the cards for the print or PDF that follows. */
export function fitPrintArea(): FitReport {
    const area = document.getElementById("print-area")
    if (!area || !area.firstElementChild) return { smaller: [], cut: [] }
    const root = document.documentElement
    const had = root.classList.contains("print-measuring")
    root.classList.add("print-measuring")
    try {
        return fitBacks(area)
    } finally {
        if (!had) root.classList.remove("print-measuring")
    }
}

/** Gives a copy of a card's back (the print preview) the fit measured on the
 *  print area: the same text size, and the same areas ending early. */
export function copyFit(from: HTMLElement, to: HTMLElement) {
    const fit = from.style.getPropertyValue("--fit")
    if (fit) to.style.setProperty("--fit", fit)
    else to.style.removeProperty("--fit")
    for (const el of to.querySelectorAll<HTMLElement>(".is-cut")) {
        el.classList.remove("is-cut")
        el.style.removeProperty("max-height")
    }
    for (const cut of from.querySelectorAll<HTMLElement>(".is-cut")) {
        const cls = [...cut.classList].find((c) => c !== "is-cut")
        if (!cls) continue
        const i = [...from.getElementsByClassName(cls)].indexOf(cut)
        const twin = to.getElementsByClassName(cls)[i] as HTMLElement | undefined
        if (!twin) continue
        twin.classList.add("is-cut")
        twin.style.maxHeight = cut.style.maxHeight
    }
}
