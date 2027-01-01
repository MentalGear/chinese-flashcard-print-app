// ── Accent colour and highlight intensity (Settings → Appearance) ──────────
// From the highlight A/B ("S", the decided setting): an accent colour for the
// whole app (main buttons, the logo, focus rings, progress) chosen from eight
// presets (Ochre by default), and one slider for how strongly the selection
// shows: a light wash of the accent from 12% up to where dark text still has
// 4.5:1 contrast (at most 60%), then Solid as the last stop, with the text
// that reads best on it. Both are set as custom properties on an element
// (the page, or the Settings dialog for an unsaved draft), over its theme.

export const ACCENTS: [name: string, hex: string][] = [
    ["Teal", "#4a6f73"],
    ["Deep teal", "#2f5559"],
    ["Ink blue", "#3d5a80"],
    ["Moss", "#55704a"],
    ["Plum", "#6e4a6a"],
    ["Brick", "#9a4a3a"],
    ["Ochre", "#8a6a1f"],
    ["Ink", "#2a2420"],
]
export const HIGHLIGHT_STEPS = 10 // 0–8 washes, 9 solid
export const HIGHLIGHT_DEFAULT = 2 // the light wash (about 22%), the A/B's default
const ACCENT_KEY = "cc-accent"
const HIGHLIGHT_KEY = "cc-highlight"
/** Where the accent and highlight are kept (Reset appearance clears them). */
export const ACCENT_KEYS = [ACCENT_KEY, HIGHLIGHT_KEY] as const

/** Ochre: the accent until another is chosen. (There is no "the theme's
 *  own" any more: every theme takes the accent, lightened on dark ones.) */
export const DEFAULT_ACCENT = "#8a6a1f"
/** The accent chosen: a preset's hex, Ochre if none. */
export function accentPref(): string {
    const v = localStorage.getItem(ACCENT_KEY)
    return v && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : DEFAULT_ACCENT
}
export function highlightPref(): number {
    const n = Number(localStorage.getItem(HIGHLIGHT_KEY))
    return localStorage.getItem(HIGHLIGHT_KEY) !== null && Number.isInteger(n) && n >= 0 && n < HIGHLIGHT_STEPS ? n : HIGHLIGHT_DEFAULT
}
export function saveAccent(hex: string | null, highlight: number) {
    try {
        if (hex && hex !== DEFAULT_ACCENT) localStorage.setItem(ACCENT_KEY, hex)
        else localStorage.removeItem(ACCENT_KEY)
        localStorage.setItem(HIGHLIGHT_KEY, String(highlight))
    } catch (err) {
        console.warn("Accent not saved:", err)
    }
}

// colours as #rrggbb
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")
/** `a` at share p over `b` (as color-mix in srgb). */
export const mix = (a: string, p: number, b: string) => hex(rgb(a).map((v, i) => v * p + rgb(b)[i]! * (1 - p)))
function lum(h: string) {
    const c = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}
export const contrast = (a: string, b: string) => {
    const x = lum(a), y = lum(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** A CSS colour (any form the browser computes to rgb) as #rrggbb. */
function asHex(css: string): string {
    const m = css.match(/(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)/)
    return m ? hex([+m[1]!, +m[2]!, +m[3]!]) : "#000000"
}
/** A theme's own colours, read from a hidden element carrying it. */
function themeColours(theme: string) {
    const probe = document.createElement("div")
    probe.dataset.theme = theme
    probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;visibility:hidden"
    document.body.appendChild(probe)
    const read = (v: string) => {
        probe.style.color = `var(${v})`
        return asHex(getComputedStyle(probe).color)
    }
    const out = { card: read("--card-bg"), ink: read("--primary"), action: read("--action"), onAction: read("--on-action"), dark: getComputedStyle(probe).colorScheme.includes("dark") }
    probe.remove()
    return out
}

/** The wash's share of the accent at a step (null: solid). */
export function washShare(step: number, action: string, card: string, ink: string): number | null {
    if (step >= HIGHLIGHT_STEPS - 1) return null
    let cap = 60
    for (let p = 60; p >= 12; p--)
        if (contrast(ink, mix(action, p / 100, card)) >= 4.5) {
            cap = p
            break
        }
    return Math.round(12 + (step * (cap - 12)) / (HIGHLIGHT_STEPS - 2))
}

/** Sets the accent and highlight on `el` (over its theme `theme`). */
export function applyAccentTo(el: HTMLElement, theme: string, accent: string | null, step: number) {
    const t = themeColours(theme)
    const props = ["--action", "--on-action", "--cta-bg", "--focus", "--wash-mix", "--wash-solid", "--wash-ink"]
    for (const p of props) el.style.removeProperty(p)
    let action = t.action, onAction = t.onAction
    if (accent) {
        // a dark theme takes the colour lightened, as its own teal is
        action = t.dark ? mix(accent, 0.45, "#ffffff") : accent
        onAction = contrast(action, "#ffffff") >= contrast(action, "#1b1714") ? "#ffffff" : "#1b1714"
        el.style.setProperty("--action", action)
        el.style.setProperty("--on-action", onAction)
        el.style.setProperty("--cta-bg", action)
        el.style.setProperty("--focus", action)
    }
    const share = washShare(step, action, t.card, t.ink)
    if (share === null) el.dataset.highlight = "solid"
    else {
        delete el.dataset.highlight
        el.style.setProperty("--wash-mix", `${share}%`)
    }
}
export function highlightLabel(step: number, action: string, card: string, ink: string): string {
    const s = washShare(step, action, card, ink)
    return s === null ? "Solid" : `${step <= 3 ? "Light wash" : step <= 6 ? "Mid wash" : "Strong wash"} · ${s}%`
}
/** The theme colours for labels in Settings. */
export function themeColoursFor(theme: string) {
    return themeColours(theme)
}
