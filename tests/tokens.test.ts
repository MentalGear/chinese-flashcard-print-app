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
