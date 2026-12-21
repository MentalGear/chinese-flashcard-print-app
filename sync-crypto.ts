// The cryptography of sync, all WebCrypto: no library, no network.
//
// Every paired device holds the same 32-byte secret. From it come three keys
// (HKDF-SHA-256, one "info" string each):
// - the Nostr signing key: relays file the events under its public key, and
//   only devices with the secret can write there;
// - an AES-GCM key: relays store only ciphertext;
// - an HMAC key for labels: each collection's events are tagged with a
//   keyed hash of its id, so relays can't tell collections apart by name
//   or link them to the app.
// Contents are gzipped before encryption (cards compress about 5:1).

const enc = new TextEncoder()
const dec = new TextDecoder()

export interface SyncKeys {
    /** Nostr secret key (secp256k1, 32 bytes). */
    signing: Uint8Array
    aes: CryptoKey
    label: CryptoKey
}

export function newSecret(): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(32))
}

// ── base64url, for links and QR codes (no padding) ─────────────────────────

export function toBase64Url(bytes: Uint8Array): string {
    let s = ""
    for (const b of bytes) s += String.fromCharCode(b)
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function fromBase64Url(text: string): Uint8Array {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4))
    return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

/** Reads a secret from a pairing link, or the bare code; null if it isn't one. */
export function secretFromText(text: string): Uint8Array | null {
    const m = text.trim().match(/(?:[#&?]pair=)?([A-Za-z0-9_-]{43})(?:[&\s]|$)/)
    if (!m) return null
    try {
        const bytes = fromBase64Url(m[1]!)
        return bytes.length === 32 ? bytes : null
    } catch {
        return null
    }
}

// ── keys ────────────────────────────────────────────────────────────────────

const SALT = enc.encode("chinese-cards sync v1")
const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: SALT, info: enc.encode("chinese-cards/" + info) })

export async function deriveKeys(secret: Uint8Array): Promise<SyncKeys> {
    if (secret.length !== 32) throw new Error("A sync secret is 32 bytes")
    const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveBits", "deriveKey"])
    const signing = new Uint8Array(await crypto.subtle.deriveBits(hkdf("nostr"), base, 256))
    const aes = await crypto.subtle.deriveKey(hkdf("aes"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    const label = await crypto.subtle.deriveKey(hkdf("label"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"])
    return { signing, aes, label }
}

/** The tag a collection's events carry: a keyed hash of its id. */
export async function labelFor(keys: SyncKeys, id: string): Promise<string> {
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", keys.label, enc.encode(id)))
    return toBase64Url(mac.slice(0, 16))
}

// ── sealing ─────────────────────────────────────────────────────────────────

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
    const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream))
    return new Uint8Array(await out.arrayBuffer())
}

/** JSON -> gzip -> AES-GCM -> base64url. `context` is bound in (the label). */
export async function seal(keys: SyncKeys, value: unknown, context: string): Promise<string> {
    const plain = await pipe(enc.encode(JSON.stringify(value)), new CompressionStream("gzip"))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const cipher = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(context) }, keys.aes, plain as BufferSource),
    )
    const out = new Uint8Array(iv.length + cipher.length)
    out.set(iv)
    out.set(cipher, iv.length)
    return toBase64Url(out)
}

/** The reverse of seal; throws if the text was not sealed with these keys and context. */
export async function unseal(keys: SyncKeys, text: string, context: string): Promise<any> {
    const bytes = fromBase64Url(text)
    const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: enc.encode(context) },
        keys.aes,
        bytes.slice(12),
    )
    return JSON.parse(dec.decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip"))))
}

// ── splitting ───────────────────────────────────────────────────────────────
// Relays limit event size (often 64 KB, some less). A sealed collection is
// split into parts of at most PART_CHARS; each part names its generation so
// parts of different versions are never joined.

export const PART_CHARS = 30000

export interface Part {
    gen: string
    index: number
    count: number
    data: string
}

export function splitSealed(sealed: string, gen: string): string[] {
    const count = Math.max(1, Math.ceil(sealed.length / PART_CHARS))
    return Array.from({ length: count }, (_, i) => `${gen}:${i}:${count}:${sealed.slice(i * PART_CHARS, (i + 1) * PART_CHARS)}`)
}

export function parsePart(content: string): Part | null {
    const m = content.match(/^([A-Za-z0-9_-]{1,32}):(\d{1,4}):(\d{1,4}):([A-Za-z0-9_-]*)$/)
    if (!m) return null
    const index = Number(m[2])
    const count = Number(m[3])
    if (count < 1 || index >= count) return null
    return { gen: m[1]!, index, count, data: m[4]! }
}
