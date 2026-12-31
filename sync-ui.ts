// Settings → Sync: pairing (code, link, scan, passkey), status, relays.
import { esc, patchHtml } from "./ui.ts"
import { app } from "./state.ts"
import { confirmDialog, replaceHistory } from "./dialogs.ts"
import { newSecret, secretFromText, toBase64Url } from "./sync-crypto.ts"
import { onSyncChange, pairingSecret, syncInfo, turnOff, turnOn, type PairMethod, type SyncInfo } from "./sync.ts"
import { newPasskeySecret, PasskeyError, passkeysMaybeWork, secretFromPasskey } from "./passkey.ts"

const CODE_SHOWN_FOR = 60

let passkeys = false
let pasting = false
let error = ""
let codeShownUntil = 0
let codeTimer: ReturnType<typeof setInterval> | null = null
let busy = false
let relaysOpen = false // the relay list stays open while the status redraws

const panel = () => document.getElementById("sync-panel")

export function pairingLink(secret: Uint8Array): string {
    return `${location.origin}${location.pathname}#pair=${toBase64Url(secret)}`
}

/** Draws the Sync tab (when it is open). */
export function renderSync(info: SyncInfo = syncInfo()) {
    const el = panel()
    if (!el || el.closest("[hidden]")) return
    if (document.getElementById("sync-video")) return // the scanner is showing
    // Patched, not rewritten: a relay's status changing redrew the whole
    // tab, emptying the QR code until it was drawn again (a flicker).
    patchHtml(el, (info.on ? onHtml(info) : offHtml()) + (error ? `<p class="sync-error" role="alert">${esc(error)}</p>` : ""))
    if (info.on && Date.now() < codeShownUntil && !document.querySelector("#sync-pair .sync-qr")) drawCode()
}

function offHtml(): string {
    const passkey = (label: string, action: string) =>
        passkeys ? `<button class="btn btn-secondary" onclick="window.${action}()">${label}</button>` : ""
    return `
<p class="ap-note sync-lead">Keep your cards the same on your phone, tablet and computer. There is no account: your devices pair with each other, and changes travel encrypted through public Nostr relays, which can't read them.</p>
<ol class="sync-steps" aria-label="How to pair two devices">
  <li><b>On the device with your cards</b>, choose <em>Start syncing</em>. It shows a pairing code.</li>
  <li><b>On each other device</b>, choose <em>Scan its code</em> (or paste its link).</li>
</ol>
<div class="sync-roles">
<section class="sync-role" aria-labelledby="sync-first">
  <h3 id="sync-first">This is my first device</h3>
  <p class="ap-note">Nothing syncs yet. This device starts it, then shows the code for the others.</p>
  <div class="sync-actions">
    <button class="btn btn-primary" onclick="window.syncStart()"${busy ? " disabled" : ""}>Start syncing</button>
    ${passkey("Start with a passkey", "syncStartPasskey")}
  </div>
</section>
<section class="sync-role" aria-labelledby="sync-join">
  <h3 id="sync-join">Another device already syncs</h3>
  <p class="ap-note">${esc(localSummary())} Nothing is replaced: you are asked first.</p>
  <div class="sync-actions">
    <button class="btn btn-secondary" onclick="window.syncScan()">Scan its code</button>
    <button class="btn btn-secondary" onclick="window.syncPaste()" aria-expanded="${pasting}">Paste its link</button>
    ${passkey("Use your passkey", "syncJoinPasskey")}
  </div>
  ${
      pasting
          ? `<form class="sync-paste" onsubmit="event.preventDefault(); window.syncJoinText(this.elements.code.value)">
    <input class="field" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Pairing link or code" aria-label="Pairing link or code">
    <button class="btn btn-primary">Join</button>
  </form>`
          : ""
  }
</section>
</div>`
}

/** What this device holds, in words: what joining would combine. */
function localCounts() {
    const cols = Object.values(app.collections ?? {}) as any[]
    return { cols: cols.length, cards: cols.reduce((n, c) => n + (c.cards?.length ?? 0), 0) }
}
function localSummary(): string {
    const { cols, cards } = localCounts()
    return cards
        ? `This device's ${cards} card${cards === 1 ? "" : "s"} in ${cols} collection${cols === 1 ? "" : "s"} get combined with the synced ones.`
        : "This device has no cards yet: it takes the synced ones."
}

function statusLine(info: SyncInfo): { tone: string; text: string } {
    const connected = info.relays.filter((r) => r.status === "connected").length
    const when = info.lastSynced ? ` · last change ${new Date(info.lastSynced).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""
    if (connected === 0 && info.relays.some((r) => r.status === "connecting")) return { tone: "wait", text: "Connecting…" }
    if (connected === 0) return { tone: "off", text: "Offline. Changes are kept here and sent when a relay is reachable." }
    if (info.waiting) return { tone: "wait", text: `${info.waiting} collection${info.waiting === 1 ? "" : "s"} still to send…` }
    return { tone: "ok", text: `Syncing${when}` }
}

function onHtml(info: SyncInfo): string {
    const s = statusLine(info)
    const connected = info.relays.filter((r) => r.status === "connected").length
    const shown = Date.now() < codeShownUntil
    return `
<p class="sync-state" role="status"><span class="sync-dot is-${s.tone}" aria-hidden="true"></span>${esc(s.text)}</p>
<p class="ap-note">Changes reach your other devices within seconds while the app is open there, and when it next opens otherwise.</p>
<div class="sync-block">
  <p class="ap-label">Add a device</p>
  <p class="ap-note">On the other device, open Settings → Sync and choose <em>Scan its code</em>${
      info.method === "passkey" ? `, or <em>Use your passkey</em> if it has your passkeys` : ""
  }.</p>
  ${
      shown
          ? `<div class="sync-pair" id="sync-pair" data-keep></div>`
          : `<div class="sync-actions"><button class="btn btn-secondary" onclick="window.syncShowCode()">Show pairing code</button></div>`
  }
</div>
<details class="sync-relays"${relaysOpen ? " open" : ""} ontoggle="window.syncRelaysToggle(this.open)">
  <summary>Relays: ${connected} of ${info.relays.length} connected</summary>
  <ul>${info.relays
      .map(
          (r) =>
              `<li><span class="sync-dot is-${r.status === "connected" ? "ok" : r.status === "connecting" ? "wait" : "off"}" aria-hidden="true"></span><span class="sync-url">${esc(r.url.replace(/^wss:\/\//, ""))}</span> <span class="sync-detail">${esc(r.status === "offline" && r.detail ? r.detail : r.status)}</span></li>`,
      )
      .join("")}</ul>
  <p class="ap-note">Relays store your collections encrypted and pass them on. They see that some data changed, and when, but not what.</p>
</details>
<div class="sync-actions sync-stop">
  <button class="btn btn-secondary" onclick="window.syncStop()">Stop syncing on this device</button>
</div>`
}

async function drawCode() {
    const box = document.getElementById("sync-pair")
    const secret = pairingSecret()
    if (!box || !secret) return
    const link = pairingLink(secret)
    const { renderSVG } = await import("uqr")
    const left = Math.max(0, Math.ceil((codeShownUntil - Date.now()) / 1000))
    box.innerHTML = `
<div class="sync-qr" role="img" aria-label="Pairing code">${renderSVG(link, { ecc: "M", border: 2, pixelSize: 6 })}</div>
<div class="sync-pair-side">
  <p class="ap-note"><strong>Anyone with this code can see and change your cards.</strong> Show it only to your own devices.</p>
  <div class="sync-link"><input class="field" readonly value="${esc(link)}" aria-label="Pairing link" onfocus="this.select()"><button class="btn btn-secondary" onclick="window.syncCopyLink(this)">Copy</button></div>
  <p class="ap-note" id="sync-code-left">Hidden in ${left} s. <button class="link-btn" onclick="window.syncHideCode()">Hide now</button></p>
</div>`
}

function setError(text: string) {
    error = text
    renderSync()
}

/** Every way of joining another device (scan, paste, passkey, link) asks
 *  first, saying who sends to whom and what happens to this device's cards. */
function askToJoin(secret: Uint8Array, method: PairMethod) {
    const already = syncInfo().on
    const { cards } = localCounts()
    confirmDialog({
        title: "Join the other device?",
        desc:
            (already ? "This device stops syncing with its current devices and joins the ones that made this code. " : "") +
            (cards
                ? `${localSummary()} Both sides keep everything; where the same card was changed on both, the later change is kept. Your other devices receive this device's cards too.`
                : "This device receives the cards of the devices that already sync.") +
            " Only use codes from your own devices.",
        confirmLabel: "Join and combine",
        onConfirm: () => join(secret, method),
    })
}
async function join(secret: Uint8Array, method: PairMethod) {
    error = ""
    busy = true
    pasting = false
    try {
        await turnOn(secret, method)
    } catch (err) {
        console.error("Sync: turning on failed", err)
        error = "Sync could not be turned on. Try again."
    } finally {
        busy = false
        renderSync()
    }
}

;(window as any).syncRelaysToggle = (open: boolean) => (relaysOpen = open)

;(window as any).syncStart = async () => {
    await join(newSecret(), "code")
    ;(window as any).syncShowCode()
}

;(window as any).syncStartPasskey = async () => {
    try {
        await join(await newPasskeySecret(), "passkey")
    } catch (err) {
        setError(err instanceof PasskeyError ? err.message : "The passkey could not be used.")
    }
}

;(window as any).syncJoinPasskey = async () => {
    try {
        askToJoin(await secretFromPasskey(), "passkey")
    } catch (err) {
        setError(err instanceof PasskeyError ? err.message : "The passkey could not be used.")
    }
}

;(window as any).syncPaste = () => {
    pasting = !pasting
    error = ""
    renderSync()
    if (pasting) (panel()?.querySelector(".sync-paste input") as HTMLInputElement | null)?.focus()
}

;(window as any).syncJoinText = (text: string) => {
    const secret = secretFromText(text)
    if (!secret) return setError("That isn't a pairing link or code. Copy the whole link from the other device.")
    askToJoin(secret, "code")
}

;(window as any).syncShowCode = () => {
    codeShownUntil = Date.now() + CODE_SHOWN_FOR * 1000
    renderSync()
    if (codeTimer) clearInterval(codeTimer)
    codeTimer = setInterval(() => {
        const left = Math.ceil((codeShownUntil - Date.now()) / 1000)
        const el = document.getElementById("sync-code-left")
        if (left <= 0 || !el) return (window as any).syncHideCode()
        el.firstChild!.textContent = `Hidden in ${left} s. `
    }, 1000)
}

;(window as any).syncHideCode = () => {
    codeShownUntil = 0
    if (codeTimer) clearInterval(codeTimer)
    codeTimer = null
    renderSync()
}

;(window as any).syncCopyLink = async (btn: HTMLButtonElement) => {
    const secret = pairingSecret()
    if (!secret) return
    try {
        await navigator.clipboard.writeText(pairingLink(secret))
        btn.textContent = "Copied"
    } catch (err) {
        console.warn("Copy failed:", err)
        ;(btn.previousElementSibling as HTMLInputElement | null)?.select()
        btn.textContent = "Press Ctrl+C"
    }
    setTimeout(() => (btn.textContent = "Copy"), 2000)
}

;(window as any).syncStop = () => {
    confirmDialog({
        title: "Stop syncing on this device?",
        desc: "Your cards stay on this device, and your other devices keep syncing. To sync again, add this device from one of them.",
        confirmLabel: "Stop syncing",
        onConfirm: async () => {
            ;(window as any).syncHideCode()
            await turnOff()
            renderSync()
        },
    })
}

// ── scanning a code with the camera ─────────────────────────────────────────

let stream: MediaStream | null = null
let scanning = false

;(window as any).syncScan = async () => {
    const el = panel()
    if (!el) return
    error = ""
    if (!navigator.mediaDevices?.getUserMedia) return setError("This browser can't use the camera here. Paste the link instead.")
    el.innerHTML = `
<div class="sync-scan">
  <video id="sync-video" playsinline muted></video>
  <p class="ap-note">Point the camera at the pairing code on your other device.</p>
  <button class="btn btn-secondary" onclick="window.syncStopScan()">Cancel</button>
</div>`
    const video = document.getElementById("sync-video") as HTMLVideoElement
    try {
        const [media, mod] = await Promise.all([
            navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }),
            import("jsqr"),
        ])
        stream = media
        video.srcObject = media
        await video.play()
        scanning = true
        loop(video, mod.default)
    } catch (err) {
        console.warn("Camera:", err)
        stopCamera()
        setError(
            (err as Error)?.name === "NotAllowedError"
                ? "The camera wasn't allowed. Allow it in the browser's settings, or paste the link instead."
                : "The camera couldn't be started. Paste the link instead.",
        )
    }
}

function loop(video: HTMLVideoElement, jsQR: typeof import("jsqr").default) {
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    const tick = () => {
        if (!scanning || !video.isConnected) return stopCamera()
        if (video.readyState >= 2 && video.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
            canvas.width = Math.round(video.videoWidth * scale)
            canvas.height = Math.round(video.videoHeight * scale)
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const found = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })
            const secret = found && secretFromText(found.data)
            if (secret) {
                stopCamera()
                askToJoin(secret, "code")
                return
            }
        }
        requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
}

function stopCamera() {
    scanning = false
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    document.getElementById("sync-video")?.closest(".sync-scan")?.remove()
}

;(window as any).syncStopScan = () => {
    stopCamera()
    renderSync()
}

/** Settings → Sync was opened. */
export async function showSyncTab() {
    passkeys = await passkeysMaybeWork()
    renderSync()
}

/** Leaving the tab or closing Settings: camera off, code hidden. */
export function leaveSyncTab() {
    if (scanning || stream) stopCamera()
    if (codeShownUntil) (window as any).syncHideCode()
    pasting = false
    error = ""
}

onSyncChange((info) => renderSync(info))
document.getElementById("settings-modal")?.addEventListener("close", leaveSyncTab)
// A pairing link opened while the app is already open in this tab.
window.addEventListener("hashchange", () => {
    const hash = location.hash
    if (!/^#pair=/.test(hash)) return
    replaceHistory({ view: "start" }, "#start")
    offerPairingFromLink(hash)
})

/** A pairing link was opened (#pair=…): offer to join. */
export function offerPairingFromLink(hash: string): boolean {
    const secret = secretFromText(hash)
    if (!secret) return false
    askToJoin(secret, "code")
    return true
}
