import { canSay, recordedWords, recordingsOn, setRecordingsOn, trySample } from "./audio.ts"
import { pinyinStyle, setPinyinStyle, withPinyinStyle, type PinyinStyle } from "./pinyin.ts"
import { askVersion } from "./update.ts"
import { cardMeanings } from "./meanings.ts"
import { leaveSyncTab, showSyncTab } from "./sync-ui.ts"
import { app, getMyCards } from "./state.ts"
import { PREF_KEYS, PRINT_SIZES, appearanceBoot, printSizeText } from "./prefs.ts"
import { OVERLAY_FADE_MS, closeOverlay, confirmDialog, openOverlay, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { confirmInButton } from "./ui.ts"
import { runTransition } from "./transitions.ts"
import { applyListScale, cardHtml, rerenderCurrentView, updateToggles } from "./render.ts"
import { updateStorageStatus } from "./backup.ts"
import { SAMPLE_TEXT, ratePref, speak, voicePanelHtml, voicePref } from "./voice.ts"
import { inUse } from "./pending-delete.ts"
import { fitBacks, fitPrintArea } from "./print-fit.ts"
import { ROWS, SCREEN_ROW_KEYS, applyRowsTo, hasEveryRow, printRows, saveScreenRows, screenRows, type RowName, type RowsShown } from "./card-rows.ts"
import { ACCENTS, ACCENT_KEYS, accentPref, applyAccentTo, highlightLabel, highlightPref, saveAccent, themeColoursFor } from "./accent.ts"

// ── Leaving Settings with changes not saved ────────────────────────────────
// Every way out but Done (✕, Escape, Back, the sidebar) comes through here:
// with nothing changed (compared by value, settingsChanged) it closes; else
// the app's confirm asks "Save your changes?": Save (as Done), Discard, or
// Keep editing (and Escape). `then` runs after it has closed, either way.
export function leaveSettings(then: () => void = () => {}) {
    if (!settingsChanged()) {
        closeSettings()
        return then()
    }
    confirmDialog({
        title: "Save your changes?",
        desc: "Your changes to Settings aren't saved yet.",
        confirmLabel: "Save",
        onConfirm: () => {
            ;(window as any).saveSettings()
            then()
        },
        altLabel: "Discard",
        onAlt: () => {
            closeSettings()
            then()
        },
        cancelLabel: "Keep editing",
    })
}
;(window as any).leaveSettings = leaveSettings
;(window as any).settingsChanged = () => settingsChanged()
export const settingsOpen = () => !!document.getElementById("settings-modal")?.classList.contains("open")
;(window as any).toggleSettingsModal = () => {
    if (settingsOpen()) return leaveSettings()
    openSettings()
}
/** Closes Settings as it is (a draft is dropped: the dialog's close event). */
function closeSettings() {
    const modal = document.getElementById("settings-modal")
    if (modal?.classList.contains("open")) {
        closeOverlay("settings-modal")
        popDialogEntry("settings")
        document.documentElement.removeAttribute("data-settings-open")
        // next frame: a sidebar click that closed it still has its button
        requestAnimationFrame(() => (window as any).renderSidebar?.())
    }
}
function openSettings() {
    // beside the sidebar Settings is a page: the sidebar stays usable
    openOverlay("settings-modal", !document.documentElement.hasAttribute("data-panes"))
    pushDialogEntry("settings")
    askVersion() // for Backup's version line
    ;(window as any).showSettingsTab("appearance")
    document.documentElement.setAttribute("data-settings-open", "")
    ;(window as any).renderSidebar?.()
}

// ── Changes in Settings wait for Done ───────────────────────────────────────
// While Settings is open, a change of theme, texture, hanzi style,
// translation layout or screen text size is a draft: it is applied to the
// Settings dialog only (its colors and preview), so the page behind doesn't
// change under the dimmed backdrop. Done saves it and applies it to the whole
// app with a crossfade; closing Settings any other way drops it.
interface Draft {
    theme?: string
    texture?: Texture
    hanzi?: HanziStyle
    pinyinFont?: PinyinFont
    english?: "list" | "inline"
    sizes?: Record<SizeField, number>
    voice?: string // "auto" or a voiceURI
    rate?: number
    recorded?: boolean // recorded voice where available (audio.ts)
    pinyin?: PinyinStyle // a syllable at a time, or as words (pinyin.ts)
    accent?: string // a preset's hex (accent.ts; Ochre by default)
    highlight?: number // 0–8 wash, 9 solid
    rows?: RowsShown // the card's secondary rows shown on screen (card-rows.ts)
    /** Reset appearance: every look from its default (lookDefaults), changes
     *  made after it on top; Done clears the stored looks (APPEARANCE_KEYS). */
    reset?: true
}
let draft: Draft | null = null
const settingsDialog = () => document.getElementById("settings-modal")
const inSettings = () => !!settingsDialog()?.classList.contains("open")
/** The saved values, as the app uses them: what a draft is compared with. */
const saved = {
    theme: () => themePref(),
    texture: () => texturePref(),
    hanzi: () => effectiveHanziStyle(),
    pinyinFont: () => pinyinFontPref(),
    english: () => englishLayout(),
    sizes: () => textSizes.screen,
    voice: () => voicePref(),
    rate: () => ratePref(),
    recorded: () => recordingsOn(),
    pinyin: () => pinyinStyle(),
    accent: () => accentPref(),
    highlight: () => highlightPref(),
    rows: () => screenRows(),
    scales: () => [localStorage.getItem(PREF_KEYS.listScale), localStorage.getItem(PREF_KEYS.cardScale)],
}
type Look = { [K in keyof typeof saved]: ReturnType<(typeof saved)[K]> }
/** Every look's default: the same getters, read with nothing stored. */
function lookDefaults(): Partial<Look> {
    const kept = APPEARANCE_KEYS.map((k) => [k, localStorage.getItem(k)] as const)
    for (const [k] of kept) localStorage.removeItem(k)
    try {
        return { theme: themePref(), texture: texturePref(), hanzi: effectiveHanziStyle(), pinyinFont: pinyinFontPref(), english: englishLayout(), sizes: defaultSizes().screen, pinyin: "syllables", accent: accentPref(), highlight: highlightPref(), rows: screenRows(), scales: [null, null] }
    } finally {
        for (const [k, v] of kept) if (v !== null) localStorage.setItem(k, v)
    }
}
let defaultsNow: Partial<Look> | null = null // while a reset draft is tried
/** What Settings shows for each value: the draft's, else (after Reset) the
 *  default, else the saved one. */
const pick = <K extends keyof Look>(k: K): Look[K] => {
    const d = (draft as any)?.[k]
    if (d !== undefined && d !== "") return d
    if (draft?.reset && defaultsNow && k in defaultsNow) return defaultsNow[k] as Look[K]
    return saved[k]() as Look[K]
}
const shown = {
    theme: () => pick("theme"),
    texture: () => pick("texture"),
    hanzi: () => pick("hanzi"),
    pinyinFont: () => pick("pinyinFont"),
    english: () => pick("english"),
    sizes: () => pick("sizes"),
    voice: () => pick("voice"),
    rate: () => pick("rate"),
    recorded: () => pick("recorded"),
    pinyin: () => pick("pinyin"),
    accent: () => pick("accent"),
    highlight: () => pick("highlight"),
    rows: () => pick("rows"),
    scales: () => pick("scales"),
}
/** Whether Settings holds changes Done would save: each value shown
 *  compared with the saved one, so a change made and undone is none. */
export function settingsChanged(): boolean {
    if (!draft) return false
    return (Object.keys(saved) as (keyof Look)[]).some((k) => JSON.stringify(shown[k]()) !== JSON.stringify(saved[k]()))
}
function changeDraft(change: Draft, crossfade = false) {
    draft = { ...draft, ...change }
    if (!change.reset) resetConfirm?.() // a look changed: the reset button says Reset again
    const apply = () => {
        applyDraftTo(settingsDialog())
        refreshAppearanceControls()
    }
    if (crossfade) runTransition(apply, "theme")
    else apply()
}
// Voice and speed have no look: they only change the draft.
function changeVoiceDraft(change: Pick<Draft, "voice" | "rate" | "recorded">) {
    draft = { ...draft, ...change }
}
// The draft's look, on one element (the Settings dialog). Only the values
// the draft changed are set; the rest come from the page as usual.
function applyDraftTo(el: HTMLElement | null) {
    if (!el) return
    if (!draft) {
        delete el.dataset.theme
        delete el.dataset.english
        for (const v of ["--paper-texture", "--font-chinese", "--font-pinyin", ...SIZE_FIELDS.map((f) => `--ui-${f}`)]) el.style.removeProperty(v)
        applyRowsTo(el, null)
        applyAccentTo(el, appearanceBoot.resolveTheme(themePref()), accentPref(), highlightPref())
        return
    }
    // the dialog carries the draft's look, every value of it (a reset draft
    // changes them all), so the accent goes on it too
    applyAccentTo(el, appearanceBoot.resolveTheme(shown.theme()), shown.accent(), shown.highlight())
    el.dataset.theme = appearanceBoot.resolveTheme(shown.theme())
    el.style.setProperty("--paper-texture", textureCss(shown.texture()))
    el.style.setProperty("--font-chinese", shown.hanzi() === "book" ? "var(--hanzi-book)" : "var(--hanzi-clean)")
    el.style.setProperty("--font-pinyin", PINYIN_FONTS[shown.pinyinFont()])
    el.dataset.english = shown.english()
    applyRowsTo(el, shown.rows())
    const sizes = shown.sizes()
    for (const f of SIZE_FIELDS) el.style.setProperty(`--ui-${f}`, String(sizes[f] / 100))
}
// The controls show the draft's values.
function refreshAppearanceControls() {
    renderThemeSwatches()
    const pressed = (id: string, on: boolean) => document.getElementById(id)?.setAttribute("aria-pressed", String(on))
    for (const t of Object.keys(TEXTURES)) pressed(`texture-${t}`, t === shown.texture())
    pressed("hanzi-clean", shown.hanzi() === "clean")
    pressed("hanzi-book", shown.hanzi() === "book")
    pressed("pinyin-font-standard", shown.pinyinFont() === "standard")
    pressed("pinyin-font-andika", shown.pinyinFont() === "andika")
    pressed("english-list", shown.english() === "list")
    pressed("english-inline", shown.english() === "inline")
    pressed("pinyin-syllables", shown.pinyin() === "syllables")
    pressed("pinyin-words", shown.pinyin() === "words")
    const rows = shown.rows()
    for (const n of ROWS) {
        const box = document.getElementById(`row-${n}`) as HTMLInputElement | null
        if (box) box.checked = rows[n]
    }
    updateSizeControls()
    renderScreenPreview()
}
/** Done: saves the draft and applies it to the app, after Settings has closed. */
;(window as any).saveSettings = () => {
    const d = draft
    draft = null
    closeSettings()
    if (!d) return
    if (d.reset) {
        // Reset appearance, saved: every stored look cleared (its default),
        // then what was changed after it
        for (const k of APPEARANCE_KEYS) localStorage.removeItem(k)
        setPinyinStyle("syllables")
        localStorage.removeItem(PREF_KEYS.pinyin)
        textSizes.screen = { ...defaultSizes().screen }
        localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
        defaultsNow = null
    }
    if (d.theme) localStorage.setItem(PREF_KEYS.theme, d.theme)
    if (d.texture) localStorage.setItem(PREF_KEYS.texture, d.texture)
    if (d.hanzi) localStorage.setItem(PREF_KEYS.hanzi, d.hanzi)
    if (d.pinyinFont) d.pinyinFont === "andika" ? localStorage.setItem(PREF_KEYS.pinyinFont, "andika") : localStorage.removeItem(PREF_KEYS.pinyinFont)
    if (d.english) localStorage.setItem(PREF_KEYS.english, d.english)
    if (d.rows) saveScreenRows(d.rows)
    if (d.voice) localStorage.setItem(PREF_KEYS.voice, d.voice)
    if (d.rate) localStorage.setItem(PREF_KEYS.voiceRate, String(d.rate))
    if (d.accent !== undefined || d.highlight !== undefined) saveAccent(d.accent !== undefined ? d.accent || null : accentPref(), d.highlight ?? highlightPref())
    const pinyinChanged = !!d.pinyin && d.pinyin !== pinyinStyle()
    if (d.pinyin) setPinyinStyle(d.pinyin)
    if (d.recorded !== undefined) {
        setRecordingsOn(d.recorded)
        canSay().then((v) => document.documentElement.classList.toggle("has-voice", v))
    }
    if (d.sizes) {
        textSizes.screen = d.sizes
        localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    }
    setTimeout(() => {
        runTransition(() => {
            applyDraftTo(settingsDialog())
            applyTheme()
            applyTexture()
            applyHanziStyle()
            applyEnglishLayout()
            applyTextSizes()
            if (d.reset) applyListScale()
            updateToggles()
            if (pinyinChanged || d.reset) rerenderCurrentView() // the words themselves change
        }, "theme")
    }, OVERLAY_FADE_MS + 20) // after the fade, or runTransition leaves the crossfade out
}
// Closed without Done (✕, Escape, Back): the draft is dropped.
settingsDialog()?.addEventListener("close", () => {
    if (!draft) return
    const accentTried = draft.accent !== undefined || draft.highlight !== undefined || !!draft.reset
    draft = null
    defaultsNow = null
    resetConfirm?.()
    applyDraftTo(settingsDialog())
    refreshAppearanceControls()
    if (accentTried) applyTheme() // the page's accent back to the saved one
})

;(window as any).setTheme = (pref: string) => {
    // Colors live only in index.html under [data-theme="…"].
    if (!THEMES.some((t) => t.id === pref)) pref = "system"
    if (inSettings()) return changeDraft({ theme: pref }, true)
    localStorage.setItem(PREF_KEYS.theme, pref)
    runTransition(applyTheme, "theme")
}
export function themePref(): string {
    return localStorage.getItem(PREF_KEYS.theme) || "system"
}
// Applies the saved theme, or `preview` (a theme id) without saving it.
export function applyTheme(preview?: string) {
    const root = document.documentElement
    root.dataset.theme = appearanceBoot.resolveTheme(preview ?? themePref())
    const css = getComputedStyle(root)
    document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", css.getPropertyValue("--bar-bg").trim())
    // Printed cards always use light colors: in a dark theme, give the print
    // area and its preview the light theme's colors.
    const dark = css.colorScheme.includes("dark")
    for (const el of [document.getElementById("print-area"), document.getElementById("preview-print")]) {
        if (!el) continue
        if (dark) el.dataset.theme = appearanceBoot.systemThemes.light
        else delete el.dataset.theme
    }
    applyHanziStyle()
    // the accent over the theme (a dark theme lightens it), and the highlight
    applyAccentTo(root, root.dataset.theme!, accentPref(), highlightPref())
    if (!preview) renderThemeSwatches()
}
;(window as any).cycleChineseFont = () => {
    ;(window as any).setHanziStyle(
        effectiveHanziStyle() === "book" ? "clean" : "book",
    )
}

// ── Viewport ────────────────────────────────────────────────────────────────
// Dialogs become full-screen sheets when the visible area is short (phone in
// landscape, or an on-screen keyboard covering part of the screen) or narrow.
// visualViewport is used because on iOS the keyboard does not change the
// layout viewport, so CSS media queries cannot see it.
export { VIEWPORT_SHORT_PX, VIEWPORT_NARROW_PX } from "./viewport.ts"
import { viewportClass, keyboardOpen, panesFit, sidebarTucks } from "./viewport.ts"
const isTyping = () => {
    const a = document.activeElement as HTMLElement | null
    if (!a) return false
    if (a.isContentEditable || a.tagName === "TEXTAREA") return true
    return a.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|color|file)$/.test((a as HTMLInputElement).type)
}
export function trackViewport() {
    const root = document.documentElement
    let restH = 0 // the visible height while not typing, at this width
    let restW = 0
    const update = () => {
        const vv = window.visualViewport
        const h = vv ? vv.height : window.innerHeight
        const w = vv ? vv.width : window.innerWidth
        if (w !== restW) [restW, restH] = [w, isTyping() ? 0 : h] // turned: measured again
        const kb = keyboardOpen(isTyping(), h, restH)
        if (!kb) restH = h
        root.style.setProperty("--vvh", `${h}px`)
        root.style.setProperty("--vv-top", `${vv ? vv.offsetTop : 0}px`)
        if (kb) root.dataset.kb = "open"
        else delete root.dataset.kb
        root.dataset.vp = viewportClass(w, kb ? Math.max(h, restH) : h)
        // Three panes (sidebar.ts, index.html PANES): wide and tall enough.
        const hadPanes = root.hasAttribute("data-panes")
        if (panesFit(w, kb ? Math.max(h, restH) : h)) root.dataset.panes = ""
        else delete root.dataset.panes
        // a tablet: the sidebar slides away while the card is open
        root.toggleAttribute("data-tuck", sidebarTucks(w, kb ? Math.max(h, restH) : h))
        // a search under way moves to the form this width uses (search-page.ts)
        if (hadPanes !== root.hasAttribute("data-panes")) queueMicrotask(() => (window as any).searchFormChanged?.())
        if (document.getElementById("settings-modal")?.classList.contains("open")) fitPreviewFrames()
    }
    update()
    window.visualViewport?.addEventListener("resize", update)
    window.visualViewport?.addEventListener("scroll", update)
    window.addEventListener("resize", update)
    // Focus moves before the keyboard opens and after it closes.
    document.addEventListener("focusin", update)
    document.addEventListener("focusout", () => requestAnimationFrame(update))
}

// ── Appearance ──────────────────────────────────────────────────────────────

// Background texture: a grayscale grain from one SVG template; "strength" is its opacity.
export const TEXTURES = { off: 0, subtle: 0.07, strong: 0.14 } as const
export type Texture = keyof typeof TEXTURES
export function texturePref(): Texture {
    const v = localStorage.getItem(PREF_KEYS.texture) as Texture | null
    return v && v in TEXTURES ? v : "subtle"
}
function textureCss(pref: Texture): string {
    const opacity = TEXTURES[pref]
    if (!opacity) return "none"
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
export function applyTexture() {
    const pref = texturePref()
    document.documentElement.style.setProperty("--paper-texture", textureCss(pref))
    for (const t of Object.keys(TEXTURES))
        document.getElementById(`texture-${t}`)?.setAttribute("aria-pressed", String(t === shown.texture()))
}
;(window as any).setPinyinStyle = (s: PinyinStyle) => {
    if (inSettings()) return changeDraft({ pinyin: s }) // shown in the preview card
    setPinyinStyle(s)
    rerenderCurrentView()
}
;(window as any).setTexture = (t: Texture) => {
    if (inSettings()) return changeDraft({ texture: t })
    localStorage.setItem(PREF_KEYS.texture, t)
    applyTexture()
}

export type SizeTarget = "screen" | "print" // "print" covers both printing and PDF
export type SizeField = "hanzi" | "pinyin" | "english" | "notes"
export const SIZE_FIELDS: SizeField[] = ["hanzi", "pinyin", "english", "notes"]
export const defaultSizes = (): Record<SizeTarget, Record<SizeField, number>> => ({
    screen: { hanzi: 100, pinyin: 100, english: 100, notes: 100 },
    print: { hanzi: 100, pinyin: 100, english: 100, notes: 100 },
})
export function loadSizes() {
    const sizes = defaultSizes()
    try {
        const saved = JSON.parse(localStorage.getItem(PREF_KEYS.textSizes) || "{}")
        for (const t of ["screen", "print"] as SizeTarget[])
            for (const f of SIZE_FIELDS) {
                const v = Number(saved?.[t]?.[f])
                if (v >= 50 && v <= 200) sizes[t][f] = v
            }
    } catch {}
    return sizes
}
export let textSizes = loadSizes()
const SIZE_LABELS: Record<SizeField, string> = { hanzi: "Hanzi", pinyin: "Pinyin", english: "Meaning", notes: "Notes" }

// The sliders for one target, in a [data-size-group] element: Settings holds
// the screen set, the Print dialog the print set. Written from SIZE_FIELDS,
// so both sets always have the same fields.
export function sizeControlsHtml(t: SizeTarget): string {
    const id = (f: SizeField) => `size-${t}-${f}`
    return `<p class="ap-label" id="size-${t}-label">${t === "screen" ? "Text size on screen" : "Text size on printed cards and PDF"}</p>
        <div class="ap-sliders">${SIZE_FIELDS.map(
            (f) => `<div class="ap-slider"><label for="${id(f)}">${SIZE_LABELS[f]}</label><input type="range" id="${id(f)}" min="70" max="150" step="5" value="${textSizes[t][f]}" oninput="window.setTextSize('${t}', '${f}', this.value)"><output id="${id(f)}-out" for="${id(f)}">${textSizes[t][f]}%</output></div>`,
        ).join("")}</div>
        <button class="btn-link" onclick="window.resetTextSizes('${t}')">Reset sizes</button>`
}

// Sizes are percentages in one object (textSizes). Screen sizes go on :root as
// --ui-*; printed and PDF cards read --p-*, set on #print-area and its preview.
export function setPrintSizeVars(el: HTMLElement | null) {
    if (!el) return
    for (const f of SIZE_FIELDS) el.style.setProperty(`--p-${f}`, String(textSizes.print[f] / 100))
}
export function applyTextSizes() {
    const root = document.documentElement
    for (const f of SIZE_FIELDS) root.style.setProperty(`--ui-${f}`, String(textSizes.screen[f] / 100))
    setPrintSizeVars(document.getElementById("print-area"))
    setPrintSizeVars(document.getElementById("preview-print"))
}

// Theme ids and names. Each id has a [data-theme="id"] block in index.html
// (scripts/build.ts checks this); swatches show that block's --bg.
export const THEMES: { id: string; name: string }[] = [
    { id: "system", name: "Automatic" },
    { id: "linen", name: "Linen" },
    { id: "linen-dark", name: "Linen Dark" },
    { id: "slate", name: "Slate" },
    { id: "moss", name: "Moss" },
    { id: "night-blue", name: "Night Blue" },
    { id: "aged-paper", name: "Aged Paper" },
    { id: "antique", name: "Antique" },
    { id: "warm-sepia", name: "Warm Sepia" },
]

// Theme buttons (index.html: #theme-swatches), a row that scrolls
// sideways. Choosing one shows it on the Settings dialog at once (a draft,
// saved with Done); nothing changes on hover.
export function themeChip(id: string) {
    const { light, dark } = appearanceBoot.systemThemes
    return id === "system"
        ? `<i class="theme-chip"><b data-theme="${light}"></b><b data-theme="${dark}"></b></i>`
        : `<i class="theme-chip" data-theme="${id}"></i>`
}
export function renderThemeSwatches() {
    renderAccentControls() // its neighbour in Settings, drawn with it
    const list = document.getElementById("theme-swatches")
    if (!list) return
    const current = shown.theme()
    if (list.children.length !== THEMES.length)
        list.innerHTML = THEMES.map(
            (t) => `<button type="button" class="ap-swatch" role="radio" data-theme-id="${t.id}">${themeChip(t.id)}<span>${t.name}</span></button>`,
        ).join("")
    let chosen: HTMLElement | null = null
    for (const b of list.querySelectorAll<HTMLElement>(".ap-swatch")) {
        const on = b.dataset.themeId === current
        b.setAttribute("aria-checked", String(on))
        b.tabIndex = on ? 0 : -1
        if (on) chosen = b
    }
    if (chosen) revealInRow(list, chosen)
}
// Scrolls the row sideways to show el. Not scrollIntoView: that also
// scrolls every scrolling ancestor, so the Settings dialog jumped down to
// the theme row whenever anything in it changed (a slider drag, say).
function revealInRow(row: HTMLElement, el: HTMLElement) {
    const r = row.getBoundingClientRect()
    const e = el.getBoundingClientRect()
    if (e.left < r.left) row.scrollLeft -= r.left - e.left + 8
    else if (e.right > r.right) row.scrollLeft += e.right - r.right + 8
}
export function setupThemePicker() {
    const list = document.getElementById("theme-swatches")
    if (!list) return
    const choose = (id?: string) => {
        if (!id) return
        ;(window as any).setTheme(id)
        list.querySelector<HTMLElement>(`[data-theme-id="${id}"]`)?.focus({ preventScroll: true })
    }
    list.addEventListener("click", (e) => choose((e.target as HTMLElement).closest<HTMLElement>(".ap-swatch")?.dataset.themeId))
    // A radio group: the arrow keys choose the next or previous theme.
    list.addEventListener("keydown", (e) => {
        const all = [...list.querySelectorAll<HTMLElement>(".ap-swatch")]
        const at = all.indexOf(document.activeElement as HTMLElement)
        const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
        if (e.key === "Home" || e.key === "End" || e.key in step) {
            e.preventDefault()
            const i = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : Math.max(0, Math.min(all.length - 1, at + step[e.key]!))
            choose(all[i]?.dataset.themeId)
        }
    })
}

// Hanzi style: "clean" (sans, the default) or "book" (Song). The typefaces
// themselves are defined once in index.html (--hanzi-clean, --hanzi-book).
export type HanziStyle = "clean" | "book"
export function effectiveHanziStyle(): HanziStyle {
    // "song" is how earlier versions stored Book; anything else means Clean.
    const v = localStorage.getItem(PREF_KEYS.hanzi)
    return v === "book" || v === "song" ? "book" : "clean"
}
export function applyHanziStyle() {
    const style = effectiveHanziStyle()
    // The print area and preview may carry their own data-theme, so set it there too.
    for (const el of [document.documentElement, document.getElementById("print-area"), document.getElementById("preview-print")]) {
        if (!el) continue
        if (style === "book") el.style.setProperty("--font-chinese", "var(--hanzi-book)")
        else el.style.removeProperty("--font-chinese")
    }
    document.getElementById("hanzi-clean")?.setAttribute("aria-pressed", String(shown.hanzi() === "clean"))
    document.getElementById("hanzi-book")?.setAttribute("aria-pressed", String(shown.hanzi() === "book"))
    applyPinyinFont() // the other typeface setting, applied wherever the hanzi style is
}

// Pinyin font: "standard" (the body face, the default) or "andika" (a and g
// as learners write them). Only --font-pinyin changes (index.html PINYIN);
// the faces are defined there (--pinyin-standard, --pinyin-andika).
export type PinyinFont = "standard" | "andika"
export const PINYIN_FONTS: Record<PinyinFont, string> = { standard: "var(--pinyin-standard)", andika: "var(--pinyin-andika)" }
export const pinyinFontPref = (): PinyinFont => (localStorage.getItem(PREF_KEYS.pinyinFont) === "andika" ? "andika" : "standard")
export function applyPinyinFont() {
    const font = pinyinFontPref()
    for (const el of [document.documentElement, document.getElementById("print-area"), document.getElementById("preview-print")]) {
        if (!el) continue
        if (font === "andika") el.style.setProperty("--font-pinyin", PINYIN_FONTS.andika)
        else el.style.removeProperty("--font-pinyin")
    }
    document.getElementById("pinyin-font-standard")?.setAttribute("aria-pressed", String(shown.pinyinFont() === "standard"))
    document.getElementById("pinyin-font-andika")?.setAttribute("aria-pressed", String(shown.pinyinFont() === "andika"))
}
;(window as any).setPinyinFont = (font: PinyinFont) => {
    if (inSettings()) return changeDraft({ pinyinFont: font })
    font === "andika" ? localStorage.setItem(PREF_KEYS.pinyinFont, "andika") : localStorage.removeItem(PREF_KEYS.pinyinFont)
    applyPinyinFont()
}
;(window as any).setHanziStyle = (style: HanziStyle) => {
    if (inSettings()) return changeDraft({ hanzi: style })
    localStorage.setItem(PREF_KEYS.hanzi, style)
    applyHanziStyle()
    updateToggles()
}

export function englishLayout(): "list" | "inline" {
    return localStorage.getItem(PREF_KEYS.english) === "inline" ? "inline" : "list"
}
/** How a card's text is laid out on the page: its meanings (list or one
 *  line) and which of its secondary rows show (card-rows.ts). */
export function applyEnglishLayout() {
    const layout = englishLayout()
    document.documentElement.dataset.english = layout
    applyRowsTo(document.documentElement, screenRows())
    document.getElementById("english-list")?.setAttribute("aria-pressed", String(shown.english() === "list"))
    document.getElementById("english-inline")?.setAttribute("aria-pressed", String(shown.english() === "inline"))
}
;(window as any).setEnglishLayout = (layout: "list" | "inline") => {
    if (inSettings()) return changeDraft({ english: layout })
    localStorage.setItem(PREF_KEYS.english, layout)
    applyEnglishLayout()
    renderAppearancePreviews()
}
/** Shows or hides one of a card's secondary rows on screen (Measure word,
 *  Traditional, Notes). In Settings it is a draft, as the other looks are. */
;(window as any).setCardRow = (name: RowName, on: boolean) => {
    const rows = { ...shown.rows(), [name]: on }
    if (inSettings()) return changeDraft({ rows })
    saveScreenRows(rows)
    applyEnglishLayout()
}

export function updateSizeControls() {
    for (const group of document.querySelectorAll<HTMLElement>("[data-size-group]")) {
        const t = group.dataset.sizeGroup as SizeTarget
        if (!group.firstElementChild) group.innerHTML = sizeControlsHtml(t)
        const values = t === "screen" ? shown.sizes() : textSizes.print
        for (const f of SIZE_FIELDS) {
            const input = document.getElementById(`size-${t}-${f}`) as HTMLInputElement | null
            const out = document.getElementById(`size-${t}-${f}-out`)
            if (input) input.value = String(values[f])
            if (out) out.textContent = `${values[f]}%`
        }
    }
    setPrintSizeVars(document.getElementById("preview-print"))
}
;(window as any).setTextSize = (t: SizeTarget, field: SizeField, value: string) => {
    if (t === "screen" && inSettings()) {
        changeDraft({ sizes: { ...shown.sizes(), [field]: Number(value) } })
        return fitScreenPreview()
    }
    textSizes[t][field] = Number(value)
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    if (t === "screen") fitScreenPreview()
    else renderPrintPreview() // redrawn: which words reach the card's width may change
}
// ── Reset appearance (the foot of Settings → Appearance) ────────────────────
// Every preference of how the app looks, back to its default at once: theme,
// accent and highlight, texture, the on-screen text sizes, hanzi style, how
// meanings and pinyin are written, which of a card's rows show, and the size
// of rows and cards. Not the
// voice, the print settings or Cards/List (what is shown, not how it looks).
// No confirmation: it is applied at once, with Undo, which puts every one of
// them back as it was. A draft being tried in Settings is dropped with it.
const APPEARANCE_KEYS = [PREF_KEYS.theme, PREF_KEYS.texture, PREF_KEYS.hanzi, PREF_KEYS.pinyinFont, PREF_KEYS.english, PREF_KEYS.pinyin, PREF_KEYS.listScale, PREF_KEYS.cardScale, ...SCREEN_ROW_KEYS, ...ACCENT_KEYS]
function applyAppearance(stored: Record<string, string | null>, screenSizes: Record<SizeField, number>) {
    for (const [k, v] of Object.entries(stored)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)
    setPinyinStyle(stored[PREF_KEYS.pinyin] === "words" ? "words" : "syllables") // its cache, then its key as it was
    if (stored[PREF_KEYS.pinyin] === null) localStorage.removeItem(PREF_KEYS.pinyin)
    textSizes.screen = { ...screenSizes }
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    draft = null
    runTransition(() => {
        applyDraftTo(settingsDialog())
        applyTheme()
        applyTexture()
        applyHanziStyle()
        applyEnglishLayout()
        applyTextSizes()
        applyListScale()
        refreshAppearanceControls()
        updateToggles()
        rerenderCurrentView() // pinyin and meanings are written into the words
    }, "theme")
}
;(window as any).resetAppearance = () => {
    // In Settings, a draft like every other change there (Done saves it;
    // leaving without Done asks, and Discard is its undo); the button itself
    // says it happened (ui.ts confirmInButton), no toast.
    if (inSettings()) {
        if (document.getElementById("btn-reset-appearance")?.getAttribute("aria-disabled") === "true") return
        defaultsNow = lookDefaults()
        draft = { voice: draft?.voice, rate: draft?.rate, recorded: draft?.recorded, reset: true } // every look from its default; voice isn't a look
        changeDraft({ reset: true }, true)
        const b = document.getElementById("btn-reset-appearance")
        if (b) resetConfirm = confirmInButton(b, "Appearance reset to defaults", 2500)
        return
    }
    applyAppearance(Object.fromEntries(APPEARANCE_KEYS.map((k) => [k, null])), defaultSizes().screen)
}
let resetConfirm: (() => void) | null = null
;(window as any).resetTextSizes = (t: SizeTarget) => {
    if (t === "screen" && inSettings()) {
        changeDraft({ sizes: defaultSizes().screen })
        return fitScreenPreview()
    }
    textSizes[t] = defaultSizes()[t]
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    if (t === "screen") fitScreenPreview()
    else renderPrintPreview() // redrawn: which words reach the card's width may change
}

// The previews always show a card with several meanings and every row that
// can be switched (Measure word, Traditional, Notes: card-rows.ts
// hasEveryRow, the card's own test for each row), so every option makes a
// visible difference: one of the user's own if one qualifies, else a sample
// that does. (学习 was the sample: no measure word, so its switch did nothing.)
// The sample is CC-CEDICT's entry: 電話 电话 [dian4 hua4] /telephone/CL:部[bu4]/
// phone call/CL:通[tong1]/phone number/.
export const SAMPLE_CARD = { id: "preview", simp: "电话", pinyin: "diànhuà", trad: "電話", english: "telephone; phone call; phone number; CL:部[bu4]; CL:通[tong1]", hsk: 1, notes: "给我打电话 — give me a call" }
export function previewCard(): any {
    const shows = (c: any) => inUse(c) && cardMeanings(c).length >= 2 && hasEveryRow(c)
    const fromCollection = getMyCards().find(shows)
    const anyCard = Object.values(app.collections)
        .flatMap((col) => col.cards)
        .find(shows)
    return fromCollection || anyCard || SAMPLE_CARD
}

// Previews are drawn at full size and scaled to fit: the screen card in
// Settings, the printed front and back in the Print dialog.
export function renderAppearancePreviews() {
    renderScreenPreview()
    renderPrintPreview()
}
export function renderScreenPreview() {
    const screen = document.getElementById("preview-screen")
    if (!screen) return
    screen.innerHTML = `<span class="ap-scale">${withPinyinStyle(shown.pinyin(), () => cardHtml(previewCard(), "both", { preview: true }))}</span>`
    fitScreenPreview()
}
export function renderPrintPreview() {
    const print = document.getElementById("preview-print")
    if (!print) return
    // The new cards start at the old cards' size, so the CSS transition can
    // move them to the new one (fitPrintPreview) instead of jumping.
    const was = [...print.querySelectorAll<HTMLElement>(".pp-card")].map((c) => ({
        w: c.style.width,
        h: c.style.height,
        t: c.querySelector<HTMLElement>(".ap-scale")?.style.transform ?? "",
    }))
    const draw = (card: any) => {
        const layout = app.printSize === "a8" ? "a8-layout" : ""
        const orient = app.printOrientation === "landscape" ? "landscape-orientation" : ""
        const side = (s: "front" | "back") =>
            `<span class="pp-card"><span class="ap-scale"><div class="print-${s} ${layout} ${orient}"><div class="print-card-outer">${cardHtml(card, s, { preview: true })}</div></div></span></span>`
        print.innerHTML = `<span class="pp-pair">${side("front")}${side("back")}</span>`
    }
    // (its note shown as the cards' would print: not when none of them has
    // one, where "Add card notes" is off and can't be turned on)
    const anyNote = getMyCards().some((c: any) => inUse(c) && String(c.notes ?? "").trim())
    draw(anyNote ? SAMPLE_CARD : { ...SAMPLE_CARD, notes: "" })
    applyRowsTo(print, printRows(app.includeNotesInPrint)) // the rows as they print (Print options)
    const carryOver = () =>
        print.querySelectorAll<HTMLElement>(".pp-card").forEach((c, i) => {
            const w = was[i]
            if (!w?.w) return
            c.style.width = w.w
            c.style.height = w.h
            const sc = c.querySelector<HTMLElement>(".ap-scale")
            if (sc) sc.style.transform = w.t
        })
    // The preview is always the same sample card (several meanings and a
    // note), so an option's effect is all that changes in it. What happens to
    // the cards to print is said under it: words that reach the card's width
    // stop growing there (index.html, --hz-card-w), and backs with more text
    // than room print smaller or end early (print-fit.ts, measured on the
    // print layout itself).
    const held = cardsAtCardWidth()
    // Backs with more text than room (print-fit.ts), measured on the print
    // layout itself. The preview shows the one most affected.
    const fit = fitPrintArea()
    const byId = new Map(getMyCards().map((c: any) => [String(c.id), c]))
    const cut = fit.cut.map((id) => byId.get(id)).filter(Boolean)
    const smaller = fit.smaller.map((id) => byId.get(id)).filter(Boolean)
    carryOver()
    void print.offsetWidth // the old size is drawn before the new one is set
    const cap = document.getElementById("preview-print-caption")
    if (cap) cap.textContent = `Front and back, ${printSizeText(app.printSize)}`
    const note = document.getElementById("preview-print-fit")
    if (note) {
        const zh = (c: any) => `<span class="zh">${String(c.simp).replace(/[&<>"]/g, "")}</span>`
        const who = (list: any[], noun: string) => {
            const others = list.length - 1
            return `${zh(list[0])}${others ? ` and ${others} other ${others === 1 ? noun : noun + "s"}` : ""}`
        }
        const parts: string[] = []
        if (held.length)
            parts.push(`${who(held, "word")} ${held.length === 1 ? "fills" : "fill"} the card's width, so ${held.length === 1 ? "it stays" : "they stay"} this size. A bigger Hanzi size only enlarges shorter words.`)
        if (smaller.length)
            parts.push(`${who(smaller, "card")}: the back has more text than fits, so it prints a little smaller.`)
        if (cut.length)
            parts.push(`${who(cut, "card")}: the back is too long even at the smallest size, so it ends early with a fade. A shorter note or fewer meanings will print in full.`)
        note.hidden = !parts.length
        note.innerHTML = parts.map((t) => `<span class="pp-fit-line">${t}</span>`).join(" ")
    }
    fitPrintPreview()
    // The sample's back fitted as a printed one would be (smaller text, or
    // ending early, at large sizes), measured on the preview itself.
    fitBacks(print)
}
// The cards to print whose hanzi are held at the card's width, longest first.
// Measured in the preview card itself, so it follows the print CSS exactly.
function cardsAtCardWidth(): any[] {
    const front = document.querySelector<HTMLElement>("#preview-print .print-front")
    const big = front?.querySelector<HTMLElement>(".big-char")
    const outer = front?.querySelector<HTMLElement>(".print-card-outer")
    if (!front || !big || !outer) return []
    const printed = getMyCards().filter((c: any) => inUse(c) && c.simp)
    const byLength = new Map<number, any>()
    for (const c of printed) if (!byLength.has(c.simp.length)) byLength.set(c.simp.length, c)
    const keep = [big.textContent, big.style.getPropertyValue("--char-count")] as const
    const heldLengths = new Set<number>()
    for (const [n, c] of byLength) {
        big.textContent = c.simp
        big.style.setProperty("--char-count", String(n))
        const range = document.createRange()
        range.selectNodeContents(big)
        const ratio = range.getBoundingClientRect().width / outer.getBoundingClientRect().width
        if (ratio >= 0.895) heldLengths.add(n)
    }
    big.textContent = keep[0]
    big.style.setProperty("--char-count", keep[1])
    return printed.filter((c: any) => heldLengths.has(c.simp.length)).sort((a: any, b: any) => b.simp.length - a.simp.length)
}
// Room to fit in: the frame's container width, and a height that leaves the
// controls reachable (less on short screens).
const maxPreviewH = () => (document.documentElement.dataset.vp === "short" ? 200 : 300)
export function fitScreenPreview() {
    const screen = document.getElementById("preview-screen")
    const inner = screen?.querySelector<HTMLElement>(".ap-scale")
    const room = (screen?.parentElement?.clientWidth ?? 0) - 24
    if (!screen || !inner || room <= 0 || inner.offsetWidth === 0) return // not visible yet
    const scale = Math.min(0.62, room / inner.offsetWidth, maxPreviewH() / inner.offsetHeight)
    inner.style.transform = `scale(${scale})`
    screen.style.width = `${inner.offsetWidth * scale}px`
    screen.style.height = `${inner.offsetHeight * scale}px`
}
export function fitPrintPreview() {
    const print = document.getElementById("preview-print")
    // The room inside the stage's padding (24px a side beside the options,
    // 16px above them): clientWidth counts the padding, and less was taken
    // off it, so in landscape (where the width, not the height, decides) the
    // two cards reached into the padding and the stage scrolled sideways.
    const box = print?.parentElement
    const pad = box ? parseFloat(getComputedStyle(box).paddingLeft) + parseFloat(getComputedStyle(box).paddingRight) : 0
    const room = (box?.clientWidth ?? 0) - pad
    if (!print || room <= 0) return
    const pxPerMm = 96 / 25.4
    const size = PRINT_SIZES[app.printSize]
    const pw = size.widthMm * pxPerMm // the card's slot on the A4 sheet
    const ph = size.heightMm * pxPerMm
    // Landscape cards are printed turned a quarter in their portrait slot;
    // the preview turns them back, so they read as they will once cut.
    const landscape = app.printOrientation === "landscape"
    const [w, h] = landscape ? [ph, pw] : [pw, ph]
    // Two cards side by side with a 10px gap, as large as there is room for:
    // beside the options (a wide Print page), the stage's whole height, up
    // to a little over real size; above them, a strip of the page.
    const stage = print.closest<HTMLElement>(".pd-stage")
    const beside = !!stage && getComputedStyle(stage.parentElement!).display === "grid"
    // (on a phone the stage holds the top half: the preview fits in it)
    const tall = beside ? stage!.clientHeight - 110 : Math.min(maxPreviewH(), (stage?.parentElement?.clientHeight ?? 1e4) / 2 - 70)
    const scale = Math.min((room - 10) / (2 * w), tall / h, beside ? 1.4 : 0.9)
    print.querySelectorAll<HTMLElement>(".pp-card").forEach((c) => {
        c.style.width = `${w * scale}px`
        c.style.height = `${h * scale}px`
        const s = c.querySelector<HTMLElement>(".ap-scale")
        if (s) s.style.transform = landscape ? `translateY(${pw * scale}px) rotate(-90deg) scale(${scale})` : `scale(${scale})`
    })
}
export function fitPreviewFrames() {
    fitScreenPreview()
    fitPrintPreview()
}

;(window as any).showSettingsTab = (tab: "appearance" | "voice" | "sync" | "backup") => {
    const isAppearance = tab === "appearance"
    for (const t of ["appearance", "voice", "sync", "backup"]) {
        document.getElementById(`settings-tab-${t}`)?.setAttribute("aria-selected", String(t === tab))
        const panel = document.getElementById(`settings-${t}`)
        if (panel) panel.hidden = t !== tab
    }
    // The tab row slides when it doesn't fit: keep the chosen tab in view.
    document.getElementById(`settings-tab-${tab}`)?.scrollIntoView({ block: "nearest", inline: "nearest" })
    if (tab !== "sync") leaveSyncTab()
    if (tab === "sync") showSyncTab()
    else if (tab === "voice") renderVoicePanel()
    else if (isAppearance) {
        applyTexture()
        renderThemeSwatches()
        applyHanziStyle()
        applyEnglishLayout()
        updateSizeControls()
        renderScreenPreview()
    } else {
        updateStorageStatus()
    }
}

// ── Settings → Voice ────────────────────────────────────────────────────────
let recordedCount = 0
function renderVoicePanel() {
    const box = document.getElementById("voice-panel")
    if (box) box.innerHTML = voicePanelHtml(shown.voice(), shown.rate(), shown.recorded(), recordedCount)
    if (!recordedCount) recordedWords().then((w) => { recordedCount = w.size; if (w.size && document.getElementById("settings-voice")?.hidden === false) renderVoicePanel() })
}
const voicePanel = document.getElementById("voice-panel")
voicePanel?.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement
    if (t.name === "voice-choice") changeVoiceDraft({ voice: t.value })
    if (t.id === "voice-recorded") changeVoiceDraft({ recorded: (t as HTMLInputElement).checked })
})
voicePanel?.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement
    if (t.id !== "voice-rate") return
    const pct = Number(t.value)
    changeVoiceDraft({ rate: pct / 100 })
    const out = document.getElementById("voice-rate-out")
    if (out) out.textContent = `${pct}%`
    t.setAttribute("aria-valuetext", `${pct}% of normal speed`)
})
voicePanel?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".voice-try")
    if (!b) return
    e.preventDefault() // inside a label: don't also pick the voice
    const which = b.dataset.try!
    if (which === "recording") trySample("学习", shown.rate())
    else speak(SAMPLE_TEXT, { voice: which === "current" ? shown.voice() : which, rate: shown.rate() })
})
// The list fills in late in some browsers.
if ("speechSynthesis" in window)
    speechSynthesis.addEventListener("voiceschanged", () => {
        if (document.getElementById("settings-voice")?.hidden === false) renderVoicePanel()
    })

// However Settings closes (✕, Done, Esc, Back), the sidebar stops marking it.
document.getElementById("settings-modal")?.addEventListener("close", () => {
    document.documentElement.removeAttribute("data-settings-open")
    ;(window as any).renderSidebar?.()
})

// ── Accent colour and highlight (accent.ts) ─────────────────────────────────
/** The accent and highlight being tried show on the whole page at once (the
 *  sidebar, buttons, the list): Done keeps them, ✕ puts the saved ones back. */
function accentLive() {
    const root = document.documentElement
    applyAccentTo(root, root.dataset.theme!, shown.accent(), shown.highlight())
}
function renderAccentControls() {
    const box = document.getElementById("accent-swatches")
    if (!box) return
    const on = shown.accent()
    const sw = (hex: string, name: string) =>
        `<button type="button" role="radio" class="accent-sw" style="background:${hex}" aria-checked="${on === hex.toLowerCase()}" aria-label="${name}" title="${name}" onclick="window.setAccent('${hex}')"></button>`
    const html = ACCENTS.map(([n, h]) => sw(h, n)).join("")
    if (box.innerHTML !== html) box.innerHTML = html
    const step = shown.highlight()
    const r = document.getElementById("ap-highlight") as HTMLInputElement | null
    if (r && document.activeElement !== r) r.value = String(step)
    // the label from the colours the dialog shows (its draft theme and accent)
    const dlg = settingsDialog()
    const t = themeColoursFor(appearanceBoot.resolveTheme(shown.theme()))
    const action = dlg ? getComputedStyle(dlg).getPropertyValue("--action").trim() : ""
    const out = document.getElementById("ap-highlight-value")
    if (out) out.textContent = highlightLabel(step, /^#[0-9a-f]{6}$/i.test(action) ? action : t.action, t.card, t.ink)
}
;(window as any).setAccent = (hex: string) => {
    if (inSettings()) return changeDraft({ accent: hex }), accentLive()
    saveAccent(hex || null, highlightPref())
    applyTheme()
}
;(window as any).setHighlight = (v: string) => {
    const n = Math.max(0, Math.min(9, Math.round(Number(v))))
    if (inSettings()) return changeDraft({ highlight: n }), accentLive()
    saveAccent(accentPref(), n)
    applyTheme()
}
