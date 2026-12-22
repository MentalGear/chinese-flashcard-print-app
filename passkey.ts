// A sync secret from a passkey, through WebAuthn's PRF extension: the
// passkey computes a fixed 32-byte value from a salt, the same on every
// device the passkey is synced to (iCloud Keychain, Google Password Manager,
// 1Password…). Nothing is sent anywhere: there is no server, and the
// challenge is random because nothing checks it.

const SALT = new TextEncoder().encode("chinese-cards sync v1 passkey")

export class PasskeyError extends Error {}

/**
 * Off for now. A passkey only pairs devices whose password manager syncs it
 * and supports PRF, which differs by browser, platform and manager (and
 * changes with the app's address); pairing by code works everywhere. The
 * code stays, so turning this on is one line.
 */
export const PASSKEYS_ENABLED = false

/** False only when the browser says it can't (unknown counts as maybe). */
export async function passkeysMaybeWork(): Promise<boolean> {
    if (!PASSKEYS_ENABLED || !window.PublicKeyCredential || !window.isSecureContext) return false
    try {
        const caps = await (PublicKeyCredential as any).getClientCapabilities?.()
        if (caps && caps["extension:prf"] === false) return false
    } catch (err) {
        console.warn("Passkey capabilities unknown:", err)
    }
    return true
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

function prfResult(cred: PublicKeyCredential | null): Uint8Array | null {
    const first = (cred?.getClientExtensionResults() as any)?.prf?.results?.first
    return first ? new Uint8Array(first) : null
}

function explain(err: unknown): never {
    const name = (err as Error)?.name
    if (err instanceof PasskeyError) throw err
    if (name === "NotAllowedError" || name === "AbortError") throw new PasskeyError("")
    console.error("Passkey:", err)
    throw new PasskeyError("The passkey could not be used. You can pair with a code instead.")
}

const unsupported = () =>
    new PasskeyError("This browser or password manager can't use passkeys for sync yet. Pair with a code instead.")

/** Asks for the secret from an existing passkey (any device it synced to). */
export async function secretFromPasskey(allow?: BufferSource): Promise<Uint8Array> {
    let cred: PublicKeyCredential | null
    try {
        cred = (await navigator.credentials.get({
            publicKey: {
                challenge: random(32),
                userVerification: "required",
                ...(allow ? { allowCredentials: [{ type: "public-key", id: allow }] } : {}),
                extensions: { prf: { eval: { first: SALT } } } as any,
            },
        })) as PublicKeyCredential | null
    } catch (err) {
        explain(err)
    }
    const secret = prfResult(cred)
    if (!secret || secret.length < 32) throw unsupported()
    return secret.slice(0, 32)
}

/** Makes a passkey for sync and returns its secret. */
export async function newPasskeySecret(): Promise<Uint8Array> {
    let cred: PublicKeyCredential | null
    try {
        cred = (await navigator.credentials.create({
            publicKey: {
                rp: { name: "Chinese Cards" },
                user: { id: random(16), name: "Chinese Cards sync", displayName: "Chinese Cards sync" },
                challenge: random(32),
                pubKeyCredParams: [
                    { type: "public-key", alg: -7 },
                    { type: "public-key", alg: -257 },
                ],
                authenticatorSelection: { residentKey: "required", userVerification: "required" },
                extensions: { prf: { eval: { first: SALT } } } as any,
            },
        })) as PublicKeyCredential | null
    } catch (err) {
        explain(err)
    }
    // Some platforms return the value on creation; others only on use.
    const now = prfResult(cred)
    if (now && now.length >= 32) return now.slice(0, 32)
    if ((cred?.getClientExtensionResults() as any)?.prf?.enabled === false) throw unsupported()
    return secretFromPasskey(cred!.rawId)
}
