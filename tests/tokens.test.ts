// Colours come from design tokens only: a raw colour (#hex, rgb(), rgba())
// may appear in a custom-property declaration (--name: …), never in a rule.
// A rule that needs a new colour gets a token first.
import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dir, "..")
// (a hex colour ends there: "#add-search" is an id, not the colour #add)
const RAW = /#[0-9a-fA-F]{3,8}(?![\w-])|rgba?\(/

test("CSS rules use colour tokens, not raw colours", () => {
    const html = readFileSync(join(root, "index.html"), "utf8")
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n")
    const offenders = css
        .split("\n")
        // Declarations of tokens are where colours live; split a line into
        // declarations so "--a: #fff; color: #000" still catches the second.
        .flatMap((line) => line.split(";").map((d) => [line.trim(), d.trim()] as const))
        .filter(([, decl]) => RAW.test(decl) && !/^[^:{]*\{?\s*--[\w-]+\s*:/.test(decl.replace(/^.*\{\s*/, "")))
        .map(([line]) => line.slice(0, 120))
    expect(offenders).toEqual([])
})

test("markup has no inline raw colours", () => {
    const html = readFileSync(join(root, "index.html"), "utf8")
    const inline = [...html.matchAll(/style="([^"]*)"/g)].map((m) => m[1]!).filter((s) => RAW.test(s))
    expect(inline).toEqual([])
})

// Text sizes come from the named scale in index.html :root (--text-micro …
// --text-display). A rule sets a size in rem or px only through a token;
// sizes relative to their text (em), scaled by the reader's settings
// (calc with --ui-*, --p-*, --list-scale) and the few glyph sizes below are
// the exceptions. A new size gets a token, or joins this list with a reason.
const SIZE_ALLOWED = new Set([
    ".side-logo", // the logo's one glyph, sized to its 30px tile
    ".pg-value", // Progress's big numbers, a figure rather than text
    ".big-plus", // the add card's plus sign, a glyph
    ".quiz-options.is-hanzi .quiz-option .quiz-text", // hanzi answers, glyphs
    ':root[data-vp="short"] .study-card .sc-hanzi', // a study card's hanzi on a short screen
    "top: 5px !important; right: 5px !important;", // the printed card's HSK badge (print CSS)
    "font-size: 0.5rem !important;", // its text on an A8 card (print CSS)
])
test("CSS rules size text with the --text-* scale", () => {
    const html = readFileSync(join(root, "index.html"), "utf8")
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n")
    const RAW_SIZE = /font-size:\s*[\d.]+(rem|px)\b|\bfont:\s*(\d{3}\s+)?[\d.]+(rem|px)\b/
    const offenders = css
        .split("\n")
        .filter((line) => RAW_SIZE.test(line) && ![...SIZE_ALLOWED].some((a) => line.trim().startsWith(a)))
        .map((line) => line.trim().slice(0, 120))
    expect(offenders).toEqual([])
})
test("the text-size scale is defined, smallest to largest", () => {
    const html = readFileSync(join(root, "index.html"), "utf8")
    const names = ["micro", "caption", "label", "small", "body", "body-lg", "lead", "title", "heading", "display", "figure"]
    const sizes = names.map((n) => Number(new RegExp(`--text-${n}:\\s*([\\d.]+)rem`).exec(html)?.[1]))
    expect(sizes.every((v) => v > 0)).toBe(true)
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
})
