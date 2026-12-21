import { leaveSyncTab, showSyncTab } from "./sync-ui.ts"
import { app, getMyCards } from "./state.ts"
import { PREF_KEYS, PRINT_SIZES, appearanceBoot, printSizeText } from "./prefs.ts"
import { closeOverlay, openOverlay, popDialogEntry, pushDialogEntry } from "./dialogs.ts"
import { cardHtml, updateToggles } from "./render.ts"
import { updateSearchMore } from "./search-dialog.ts"
import { updateStorageStatus } from "./backup.ts"

;(window as any).toggleSettingsModal = () => {
    const modal = document.getElementById("settings-modal")
    if (modal?.classList.contains("open")) {
        closeOverlay("settings-modal")
        popDialogEntry("settings")
    } else {
        openOverlay("settings-modal")
        pushDialogEntry("settings")
        ;(window as any).showSettingsTab("appearance")
    }
}
;(window as any).setTheme = (pref: string) => {
    // Colors live only in index.html under [data-theme="…"].
    if (!THEMES.some((t) => t.id === pref)) pref = "system"
    localStorage.setItem(PREF_KEYS.theme, pref)
    applyTheme()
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
export const VIEWPORT_SHORT_PX = 520
export const VIEWPORT_NARROW_PX = 600
export function trackViewport() {
    const root = document.documentElement
    const update = () => {
        const vv = window.visualViewport
        const h = vv ? vv.height : window.innerHeight
        const w = vv ? vv.width : window.innerWidth
        root.style.setProperty("--vvh", `${h}px`)
        root.style.setProperty("--vv-top", `${vv ? vv.offsetTop : 0}px`)
        root.dataset.vp = h < VIEWPORT_SHORT_PX ? "short" : w < VIEWPORT_NARROW_PX ? "narrow" : "wide"
        updateSearchMore()
        if (document.getElementById("settings-modal")?.classList.contains("open")) fitPreviewFrames()
    }
    update()
    window.visualViewport?.addEventListener("resize", update)
    window.visualViewport?.addEventListener("scroll", update)
    window.addEventListener("resize", update)
}

// ── Appearance ──────────────────────────────────────────────────────────────

// Background texture: a grayscale grain from one SVG template; "strength" is its opacity.
export const TEXTURES = { off: 0, subtle: 0.07, strong: 0.14 } as const
export type Texture = keyof typeof TEXTURES
export function texturePref(): Texture {
    const v = localStorage.getItem(PREF_KEYS.texture) as Texture | null
    return v && v in TEXTURES ? v : "subtle"
}
export function applyTexture() {
    const pref = texturePref()
    const root = document.documentElement
    const opacity = TEXTURES[pref]
    if (!opacity) root.style.setProperty("--paper-texture", "none")
    else {
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`
        root.style.setProperty("--paper-texture", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`)
    }
    for (const t of Object.keys(TEXTURES))
        document.getElementById(`texture-${t}`)?.setAttribute("aria-pressed", String(t === pref))
}
;(window as any).setTexture = (t: Texture) => {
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
const SIZE_LABELS: Record<SizeField, string> = { hanzi: "Characters", pinyin: "Pinyin", english: "English", notes: "Notes" }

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

// Theme dropdown (index.html: #theme-button, #theme-list). Hovering or
// arrowing onto a theme applies it to the whole app as a preview; choosing
// keeps it; closing without choosing returns to the saved theme.
export function themeChip(id: string) {
    const { light, dark } = appearanceBoot.systemThemes
    return id === "system"
        ? `<i class="theme-chip"><b data-theme="${light}"></b><b data-theme="${dark}"></b></i>`
        : `<i class="theme-chip" data-theme="${id}"></i>`
}
export function renderThemeSwatches() {
    const button = document.getElementById("theme-button")
    const list = document.getElementById("theme-list")
    if (!button || !list) return
    const current = themePref()
    const t = THEMES.find((x) => x.id === current) ?? THEMES[0]!
    button.innerHTML = `${themeChip(t.id)}<span>${t.name}</span>`
    list.innerHTML = THEMES.map(
        (x) =>
            `<li id="theme-opt-${x.id}" class="theme-option" role="option" data-theme-id="${x.id}" aria-selected="${x.id === current}">${themeChip(x.id)}${x.name}</li>`,
    ).join("")
}
export function setupThemePicker() {
    const button = document.getElementById("theme-button")!
    const list = document.getElementById("theme-list")!
    const options = () => [...list.querySelectorAll<HTMLElement>(".theme-option")]
    let activeIndex = -1
    const isOpen = () => !list.hidden

    const highlight = (i: number, preview = true) => {
        const opts = options()
        activeIndex = Math.max(0, Math.min(opts.length - 1, i))
        opts.forEach((o, k) => o.classList.toggle("is-active", k === activeIndex))
        const o = opts[activeIndex]
        if (!o) return
        list.setAttribute("aria-activedescendant", o.id)
        o.scrollIntoView({ block: "nearest" })
        if (preview) applyTheme(o.dataset.themeId)
    }
    const open = () => {
        list.hidden = false
        button.setAttribute("aria-expanded", "true")
        highlight(THEMES.findIndex((x) => x.id === themePref()), false)
        list.focus()
    }
    const close = (choice?: string) => {
        if (!isOpen()) return
        list.hidden = true
        button.setAttribute("aria-expanded", "false")
        if (choice) (window as any).setTheme(choice)
        else applyTheme() // back to the saved theme
        button.focus()
    }

    button.addEventListener("click", () => (isOpen() ? close() : open()))
    // Follow the pointer only when it really moves: scrolling the list under
    // a resting pointer must not switch the preview.
    let lastPointer = ""
    list.addEventListener("pointermove", (e) => {
        const at = `${e.clientX},${e.clientY}`
        if (at === lastPointer) return
        lastPointer = at
        const o = (e.target as HTMLElement).closest<HTMLElement>(".theme-option")
        if (o && options().indexOf(o) !== activeIndex) highlight(options().indexOf(o))
    })
    list.addEventListener("mouseleave", () => {
        lastPointer = ""
        // Back to the saved theme, highlighted as such.
        highlight(THEMES.findIndex((x) => x.id === themePref()), false)
        // As a preview of the saved theme, so the open list isn't rebuilt.
        applyTheme(themePref())
    })
    list.addEventListener("click", (e) => {
        const o = (e.target as HTMLElement).closest<HTMLElement>(".theme-option")
        if (o) close(o.dataset.themeId)
    })
    list.addEventListener("keydown", (e) => {
        const last = options().length - 1
        const keys: Record<string, () => void> = {
            ArrowDown: () => highlight(activeIndex + 1),
            ArrowUp: () => highlight(activeIndex - 1),
            Home: () => highlight(0),
            End: () => highlight(last),
            Enter: () => close(options()[activeIndex]?.dataset.themeId),
            " ": () => close(options()[activeIndex]?.dataset.themeId),
            Escape: () => close(),
        }
        const run = keys[e.key]
        if (run) {
            e.preventDefault()
            // Escape here closes the list, not the Settings dialog.
            e.stopPropagation()
            run()
        } else if (e.key === "Tab") close()
    })
    document.addEventListener("pointerdown", (e) => {
        if (isOpen() && !(e.target as HTMLElement).closest(".theme-picker")) close()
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
    document.getElementById("hanzi-clean")?.setAttribute("aria-pressed", String(style === "clean"))
    document.getElementById("hanzi-book")?.setAttribute("aria-pressed", String(style === "book"))
}
;(window as any).setHanziStyle = (style: HanziStyle) => {
    localStorage.setItem(PREF_KEYS.hanzi, style)
    applyHanziStyle()
    updateToggles()
}

export function englishLayout(): "list" | "inline" {
    return localStorage.getItem(PREF_KEYS.english) === "inline" ? "inline" : "list"
}
export function applyEnglishLayout() {
    const layout = englishLayout()
    document.documentElement.dataset.english = layout
    document.getElementById("english-list")?.setAttribute("aria-pressed", String(layout === "list"))
    document.getElementById("english-inline")?.setAttribute("aria-pressed", String(layout === "inline"))
}
;(window as any).setEnglishLayout = (layout: "list" | "inline") => {
    localStorage.setItem(PREF_KEYS.english, layout)
    applyEnglishLayout()
    renderAppearancePreviews()
}

export function updateSizeControls() {
    for (const group of document.querySelectorAll<HTMLElement>("[data-size-group]")) {
        const t = group.dataset.sizeGroup as SizeTarget
        if (!group.firstElementChild) group.innerHTML = sizeControlsHtml(t)
        for (const f of SIZE_FIELDS) {
            const input = document.getElementById(`size-${t}-${f}`) as HTMLInputElement | null
            const out = document.getElementById(`size-${t}-${f}-out`)
            if (input) input.value = String(textSizes[t][f])
            if (out) out.textContent = `${textSizes[t][f]}%`
        }
    }
    setPrintSizeVars(document.getElementById("preview-print"))
}
;(window as any).setTextSize = (t: SizeTarget, field: SizeField, value: string) => {
    textSizes[t][field] = Number(value)
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    if (t === "screen") fitScreenPreview()
    else fitPrintPreview()
}
;(window as any).resetTextSizes = (t: SizeTarget) => {
    textSizes[t] = defaultSizes()[t]
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    if (t === "screen") fitScreenPreview()
    else fitPrintPreview()
}

export function previewCard(): any {
    const fromCollection = getMyCards().find((c: any) => !c.hidden)
    const anyCard = Object.values(app.collections)
        .flatMap((col) => col.cards)
        .find((c: any) => !c.hidden)
    return (
        fromCollection ||
        anyCard || { id: "preview", simp: "你好", pinyin: "nǐ hǎo", english: "hello; hi", hsk: 1, notes: "Most common greeting" }
    )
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
    screen.innerHTML = `<span class="ap-scale">${cardHtml(previewCard(), "both", { preview: true })}</span>`
    fitScreenPreview()
}
export function renderPrintPreview() {
    const print = document.getElementById("preview-print")
    if (!print) return
    const card = previewCard()
    const layout = app.printSize === "a8" ? "a8-layout" : ""
    const orient = app.printOrientation === "landscape" ? "landscape-orientation" : ""
    const side = (s: "front" | "back") =>
        `<span class="pp-card"><span class="ap-scale"><div class="print-${s} ${layout} ${orient}"><div class="print-card-outer">${cardHtml(card, s, { preview: true })}</div></div></span></span>`
    print.innerHTML = `<span class="pp-pair">${side("front")}${side("back")}</span>`
    const cap = document.getElementById("preview-print-caption")
    if (cap) cap.textContent = `Front and back, ${printSizeText(app.printSize)}`
    fitPrintPreview()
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
    const room = (print?.parentElement?.clientWidth ?? 0) - 24
    if (!print || room <= 0) return
    const pxPerMm = 96 / 25.4
    const size = PRINT_SIZES[app.printSize]
    const pw = size.widthMm * pxPerMm // the card's slot on the A4 sheet
    const ph = size.heightMm * pxPerMm
    // Landscape cards are printed turned a quarter in their portrait slot;
    // the preview turns them back, so they read as they will once cut.
    const landscape = app.printOrientation === "landscape"
    const [w, h] = landscape ? [ph, pw] : [pw, ph]
    // Two cards side by side with a 10px gap, as large as there is room for.
    const scale = Math.min((room - 10) / (2 * w), maxPreviewH() / h, 0.9)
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

;(window as any).showSettingsTab = (tab: "appearance" | "sync" | "backup") => {
    const isAppearance = tab === "appearance"
    for (const t of ["appearance", "sync", "backup"]) {
        document.getElementById(`settings-tab-${t}`)?.setAttribute("aria-selected", String(t === tab))
        const panel = document.getElementById(`settings-${t}`)
        if (panel) panel.hidden = t !== tab
    }
    if (tab !== "sync") leaveSyncTab()
    if (tab === "sync") showSyncTab()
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
