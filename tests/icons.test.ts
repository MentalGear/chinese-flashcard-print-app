// The committed app icons (app-icons/, drawn by scripts/make-icons.ts) carry
// the app's default accent (accent.ts DEFAULT_ACCENT) in the line under 字.
// Change the default without running `bun scripts/make-icons.ts` and this
// fails: the icon on a home screen can't keep the old colour.
import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { inflateSync } from "node:zlib"
import { DEFAULT_ACCENT } from "../accent.ts"
import { linePoint } from "../scripts/icon-svg.ts"

const root = join(import.meta.dir, "..")

/** A PNG's pixels (8-bit RGB or RGBA, not interlaced: what Chromium writes). */
function decodePng(buf: Buffer): { w: number; h: number; at: (x: number, y: number) => number[] } {
    expect(buf.subarray(1, 4).toString()).toBe("PNG")
    let pos = 8, w = 0, h = 0, channels = 4
    const idat: Buffer[] = []
    while (pos < buf.length) {
        const len = buf.readUInt32BE(pos), type = buf.subarray(pos + 4, pos + 8).toString()
        const data = buf.subarray(pos + 8, pos + 8 + len)
        if (type === "IHDR") {
            w = data.readUInt32BE(0)
            h = data.readUInt32BE(4)
            expect(data[8]).toBe(8) // bit depth
            channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0
            expect(channels).toBeGreaterThan(0)
            expect(data[12]).toBe(0) // not interlaced
        } else if (type === "IDAT") idat.push(data)
        pos += 12 + len
    }
    const raw = inflateSync(Buffer.concat(idat))
    const stride = w * channels, px = Buffer.alloc(h * stride)
    for (let y = 0; y < h; y++) {
        const f = raw[y * (stride + 1)]!, row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
        for (let i = 0; i < stride; i++) {
            const a = i >= channels ? px[y * stride + i - channels]! : 0
            const b = y ? px[(y - 1) * stride + i]! : 0
            const c = y && i >= channels ? px[(y - 1) * stride + i - channels]! : 0
            const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
            const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c
            px[y * stride + i] = (row[i]! + pred) & 255
        }
    }
    return { w, h, at: (x, y) => [...px.subarray(y * stride + x * channels, y * stride + x * channels + 3)] }
}
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))

for (const name of ["icon-512.png", "icon-512-maskable.png", "icon-192.png", "icon-192-maskable.png", "apple-touch-icon.png"]) {
    test(`${name}: the line under 字 is the default accent (${DEFAULT_ACCENT})`, () => {
        const img = decodePng(readFileSync(join(root, "app-icons", name)))
        const { x, y } = linePoint(img.w)
        // the line's middle, and its brightest-coloured pixel a row either side
        // (a thin line at 180px falls between two rows)
        const picks = [-1, 0, 1].map((d) => img.at(Math.round(x), Math.round(y) + d))
        const want = hex(DEFAULT_ACCENT)
        const dist = (c: number[]) => Math.hypot(...c.map((v, i) => v - want[i]!))
        const best = picks.reduce((a, b) => (dist(b) < dist(a) ? b : a))
        expect({ name, best, near: dist(best) < 40 }).toEqual({ name, best, near: true })
    })
}
