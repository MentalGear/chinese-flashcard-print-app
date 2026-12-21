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
export let sizeTarget: SizeTarget = "screen"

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
    document.querySelectorAll<HTMLButtonElement>("[data-size-target]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.sizeTarget === sizeTarget)),
    )
    for (const f of SIZE_FIELDS) {
        const input = document.getElementById(`size-${f}`) as HTMLInputElement | null
        const out = document.getElementById(`size-${f}-out`)
        if (input) input.value = String(textSizes[sizeTarget][f])
        if (out) out.textContent = `${textSizes[sizeTarget][f]}%`
    }
    setPrintSizeVars(document.getElementById("preview-print"))
    const sizeLabel = document.getElementById("ap-size-label")
    if (sizeLabel) sizeLabel.textContent = sizeTarget === "screen" ? "Text size on screen" : "Text size for print and PDF"
    const cap = document.getElementById("preview-print-caption")
    if (cap) cap.textContent = `Print and PDF: ${printSizeText(app.printSize)} (front and back)`
    document.querySelectorAll<HTMLElement>(".ap-preview").forEach((p) =>
        p.classList.toggle(
            "is-active",
            (p.dataset.preview === "screen") === (sizeTarget === "screen"),
        ),
    )
}
;(window as any).setSizeTarget = (t: SizeTarget) => {
    sizeTarget = t
    updateSizeControls()
    fitPreviewFrames() // on small screens only the selected preview shows
}
;(window as any).setTextSize = (field: SizeField, value: string) => {
    textSizes[sizeTarget][field] = Number(value)
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    fitPreviewFrames()
}
;(window as any).resetTextSizes = () => {
    textSizes[sizeTarget] = defaultSizes()[sizeTarget]
    localStorage.setItem(PREF_KEYS.textSizes, JSON.stringify(textSizes))
    applyTextSizes()
    updateSizeControls()
    fitPreviewFrames()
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

// Previews are drawn at full size and scaled down so the screen card and the
// printed front and back fit side by side in the dialog.
export const SCREEN_PREVIEW_SCALE = 0.5 // at most
export function renderAppearancePreviews() {
    const card = previewCard()
    const screen = document.getElementById("preview-screen")
    if (screen) {
        screen.innerHTML = `<span class="ap-scale">${cardHtml(card, "both", { preview: true })}</span>`
    }
    const print = document.getElementById("preview-print")
    if (print) {
        const isA8 = app.printSize === "a8"
        const layout = isA8 ? "a8-layout" : ""
        const orient = app.printOrientation === "landscape" ? "landscape-orientation" : ""
        const side = (s: "front" | "back") =>
            `<span class="pp-card"><span class="ap-scale"><div class="print-${s} ${layout} ${orient}"><div class="print-card-outer">${cardHtml(card, s, { preview: true })}</div></div></span></span>`
        print.innerHTML = `<span class="pp-pair">${side("front")}${side("back")}</span>`
    }
    fitPreviewFrames()
}
export function fitPreviewFrames() {
    const screen = document.getElementById("preview-screen")
    const inner = screen?.querySelector<HTMLElement>(".ap-scale")
    const stage = document.querySelector<HTMLElement>(".ap-stage")
    if (!screen || !inner || !stage) return
    const pxPerMm = 96 / 25.4
    const pw = PRINT_SIZES[app.printSize].widthMm * pxPerMm
    const ph = PRINT_SIZES[app.printSize].heightMm * pxPerMm
    const sw = inner.offsetWidth
    const sh = inner.offsetHeight
    const room = stage.clientWidth - 32 /* stage padding */ - 34 /* gaps and frame padding */
    if (room <= 0 || sw === 0) return // dialog not visible yet
    // Print cards are drawn as tall as the screen card: width per print card = sh * pw / ph.
    const printPairWidth = 2 * sh * (pw / ph) + 10
    const vp = document.documentElement.dataset.vp
    const single = vp === "narrow" || vp === "short" // only the selected preview shows
    const maxH = vp === "short" ? 220 : 340 // keep the controls reachable
    let scale: number
    if (!single) scale = Math.min(SCREEN_PREVIEW_SCALE, room / (sw + printPairWidth))
    else if (sizeTarget === "screen") scale = Math.min(room / sw, maxH / sh)
    else scale = Math.min(room / printPairWidth, maxH / sh)
    inner.style.transform = `scale(${scale})`
    screen.style.width = `${sw * scale}px`
    screen.style.height = `${sh * scale}px`
    const printScale = (sh * scale) / ph
    document.querySelectorAll<HTMLElement>("#preview-print .pp-card").forEach((c) => {
        c.style.width = `${pw * printScale}px`
        c.style.height = `${ph * printScale}px`
        const s = c.querySelector<HTMLElement>(".ap-scale")
        if (s) s.style.transform = `scale(${printScale})`
    })
}

;(window as any).showSettingsTab = (tab: "appearance" | "backup") => {
    const isAppearance = tab === "appearance"
    document.getElementById("settings-tab-appearance")?.setAttribute("aria-selected", String(isAppearance))
    document.getElementById("settings-tab-backup")?.setAttribute("aria-selected", String(!isAppearance))
    const a = document.getElementById("settings-appearance")
    const b = document.getElementById("settings-backup")
    if (a) a.hidden = !isAppearance
    if (b) b.hidden = isAppearance
    if (isAppearance) {
        applyTexture()
        renderThemeSwatches()
        applyHanziStyle()
        applyEnglishLayout()
        renderAppearancePreviews()
        updateSizeControls()
    } else {
        updateStorageStatus()
    }
}
