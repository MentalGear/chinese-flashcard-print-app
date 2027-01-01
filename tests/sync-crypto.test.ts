// Sync's cryptography: bun test tests/
import { describe, expect, test } from "bun:test"
import { deriveKeys, fromBase64Url, labelFor, newSecret, parsePart, PART_CHARS, seal, secretFromText, splitSealed, toBase64Url, unseal } from "../sync-crypto.ts"

describe("sync crypto", async () => {
    const secret = newSecret()
    const keys = await deriveKeys(secret)

    test("the same secret gives the same keys on every device", async () => {
        const again = await deriveKeys(Uint8Array.from(secret))
        expect(toBase64Url(again.signing)).toBe(toBase64Url(keys.signing))
        expect(await labelFor(again, "c1")).toBe(await labelFor(keys, "c1"))
        expect(await unseal(again, await seal(keys, { a: 1 }, "L"), "L")).toEqual({ a: 1 })
    })

    test("labels hide ids and differ per pairing", async () => {
        const l = await labelFor(keys, "c1")
        expect(l).toMatch(/^[A-Za-z0-9_-]{22}$/)
        // a long id, so a random label can't contain it by chance (2 letters could)
        const id = "collection-4f2a9c"
        expect(await labelFor(keys, id)).not.toContain(id)
        expect(await labelFor(await deriveKeys(newSecret()), "c1")).not.toBe(l)
    })

    test("sealed data opens only with the same keys and label", async () => {
        const value = { cards: Array.from({ length: 50 }, (_, i) => ({ id: "x" + i, simp: "你好", english: "hello" })) }
        const sealed = await seal(keys, value, "L")
        expect(sealed).not.toContain("hello")
        expect(await unseal(keys, sealed, "L")).toEqual(value)
        await expect(unseal(keys, sealed, "M")).rejects.toThrow()
        await expect(unseal(await deriveKeys(newSecret()), sealed, "L")).rejects.toThrow()
        // gzip: 50 similar cards are much smaller sealed than as JSON
        expect(sealed.length).toBeLessThan(JSON.stringify(value).length / 3)
    })

    test("large data splits into parts that join back", () => {
        const sealed = "A".repeat(PART_CHARS * 2 + 5)
        const parts = splitSealed(sealed, "g1").map(parsePart)
        expect(parts.map((p) => p!.count)).toEqual([3, 3, 3])
        expect(parts.map((p) => p!.data).join("")).toBe(sealed)
        expect(parsePart("g1:3:3:AAA")).toBeNull()
        expect(parsePart("not a part")).toBeNull()
    })

    test("pairing links and codes", () => {
        const code = toBase64Url(secret)
        expect(code).toHaveLength(43)
        expect(fromBase64Url(code)).toEqual(secret)
        expect(secretFromText(`https://example.org/app/#pair=${code}`)).toEqual(secret)
        expect(secretFromText(`  ${code}\n`)).toEqual(secret)
        expect(secretFromText("https://example.org/app/")).toBeNull()
        expect(secretFromText(code.slice(1))).toBeNull()
    })
})

test("the pairing QR code reads back as the link (what the scanner does)", async () => {
    const { encode } = await import("uqr")
    const jsQR = (await import("jsqr")).default
    const link = `https://chinese-cards.netlify.app/#pair=${toBase64Url(newSecret())}`
    const { data } = encode(link, { ecc: "M", border: 2 })
    const px = 5
    const size = data.length * px
    const img = new Uint8ClampedArray(size * size * 4).fill(255)
    data.forEach((row, y) =>
        row.forEach((dark, x) => {
            if (!dark) return
            for (let dy = 0; dy < px; dy++)
                for (let dx = 0; dx < px; dx++) {
                    const i = ((y * px + dy) * size + x * px + dx) * 4
                    img[i] = img[i + 1] = img[i + 2] = 0
                }
        }),
    )
    const found = jsQR(img, size, size)
    expect(found?.data).toBe(link)
    expect(secretFromText(found!.data)).toEqual(secretFromText(link))
})
