// ── Speaking Chinese ────────────────────────────────────────────────────────
// Audio is the browser's speech synthesis (Web Speech API), with whichever
// voices the browser offers. What they are depends on the device:
//   • Safari, iPhone, Mac: Apple's voices, on the device (Tingting, Meijia…;
//     "Enhanced"/"Premium" ones after a download in the system settings).
//   • Chrome: the system's voices plus "Google 普通话", which Chrome makes on
//     Google's servers (localService false): needs internet.
//   • Edge: "Microsoft … Online (Natural)", neural voices made on Microsoft's
//     servers: the most natural, also only online.
// Cards are Mandarin, so Cantonese voices (zh-HK, yue) are never used.

import { PREF_KEYS } from "./prefs.ts"

export const DEFAULT_RATE = 0.85
export const SAMPLE_TEXT = "你好，我在学习中文。"

export function voicePref(): string {
    return localStorage.getItem(PREF_KEYS.voice) || "auto"
}
export function ratePref(): number {
    const r = Number(localStorage.getItem(PREF_KEYS.voiceRate))
    return r >= 0.5 && r <= 1.25 ? r : DEFAULT_RATE
}

const tag = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace(/_/g, "-")
/** Mandarin voices only: zh/cmn, but not Hong Kong or Macau (Cantonese). */
export function isMandarin(v: SpeechSynthesisVoice): boolean {
    const l = tag(v)
    if (/^(yue|zh-hk|zh-mo|zh-yue)\b/.test(l) || /canton|粵|粤/i.test(v.name)) return false
    return /^(zh|cmn)\b/.test(l)
}
export type Region = "mainland" | "taiwan" | "other"
export function region(v: SpeechSynthesisVoice): Region {
    const l = tag(v)
    if (/\b(cn|hans|sg)\b/.test(l)) return "mainland"
    if (/\b(tw|hant)\b/.test(l)) return "taiwan"
    return "other"
}
const GOOD = /natural|neural|premium|enhanced/i
// Best first: mainland, then by quality, then on the device before online.
function rank(v: SpeechSynthesisVoice): number {
    const r = { mainland: 0, other: 1, taiwan: 2 }[region(v)]
    return r * 10 + (GOOD.test(v.name) ? 0 : 4) + (v.localService ? 0 : 1)
}
export function mandarinVoices(): SpeechSynthesisVoice[] {
    if (!("speechSynthesis" in window)) return []
    return speechSynthesis
        .getVoices()
        .filter(isMandarin)
        .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

/** The voice to use for a choice ("auto" or a voiceURI). An online voice is
 *  skipped while offline, so speech still works without a connection. */
export function resolveVoice(choice: string): SpeechSynthesisVoice | null {
    const usable = mandarinVoices().filter((v) => v.localService || navigator.onLine !== false)
    if (choice !== "auto") {
        const chosen = usable.find((v) => v.voiceURI === choice)
        if (chosen) return chosen
    }
    return usable[0] ?? null
}

// The voice list loads late in some browsers (an empty list means "not
// loaded yet", not "none installed"), so wait for it once.
let loaded: Promise<void> | null = null
export function voicesReady(): Promise<void> {
    if (!("speechSynthesis" in window)) return Promise.resolve()
    if (speechSynthesis.getVoices().length > 0) return Promise.resolve()
    if (loaded) return loaded
    loaded = new Promise<void>((resolve) => {
        const done = () => {
            clearTimeout(timer)
            speechSynthesis.removeEventListener("voiceschanged", done)
            loaded = null // a slow list is no proof that none exists
            resolve()
        }
        const timer = setTimeout(done, 1500)
        speechSynthesis.addEventListener("voiceschanged", done)
    })
    return loaded
}

/** A voice that can speak Mandarin, or null. */
export async function chineseVoice(): Promise<SpeechSynthesisVoice | null> {
    await voicesReady()
    return resolveVoice(voicePref())
}

export async function speak(text: string, opts: { voice?: string; rate?: number; onEnd?: () => void } = {}) {
    await voicesReady()
    const voice = resolveVoice(opts.voice ?? voicePref())
    if (!voice) return false
    // A voice can go between listing and speaking (a system voice removed,
    // a stand-in): nothing is said, and the page carries on.
    try {
        speechSynthesis.cancel()
        const u = new SpeechSynthesisUtterance(text)
        u.voice = voice
        u.lang = voice.lang
        u.rate = opts.rate ?? ratePref()
        if (opts.onEnd) u.onend = u.onerror = opts.onEnd
        speechSynthesis.speak(u)
        return true
    } catch (err) {
        console.warn("Could not say it:", err)
        return false
    }
}

// ── Settings → Voice ────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
const SPEAKER = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>`
const REGION_TEXT: Record<Region, string> = { mainland: "Mainland", taiwan: "Taiwan", other: "Mandarin" }
// Names like "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)" are
// long and say the region twice; keep the part that tells voices apart.
export function shortName(v: SpeechSynthesisVoice): string {
    return v.name
        .replace(/\s*[-–]\s*Chinese.*$/i, "")
        .replace(/^Microsoft\s+/i, "")
        .replace(/\s+Online\s*\(Natural\)/i, " (Natural)")
        .trim()
}
function detail(v: SpeechSynthesisVoice): string {
    return `${REGION_TEXT[region(v)]} · ${v.localService ? "on this device" : "online, needs internet"}`
}

// A Mac, not an iPad (which also says "Macintosh", but has touch).
const onMac = () => typeof navigator !== "undefined" && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2
// macOS 26 Tahoe's steps (Apple's guide, "Change the voice your Mac uses to
// speak text"): Spoken Content became Read & Speak.
const MAC_VOICE_STEPS = `<ol class="voice-steps">
              <li>Apple menu → System Settings → Accessibility → <strong>Read &amp; Speak</strong>.</li>
              <li>Click <strong>ⓘ</strong> next to “System voice”.</li>
              <li>Choose <strong>Chinese (China mainland)</strong> on the left, then click a voice to download it (Tingting, say; an Enhanced or Premium one sounds better).</li>
              <li>Quit the browser and open it again, then this page: browsers read the list of voices when they start.</li>
            </ol>
            <p class="voice-sub">Before macOS 26: Accessibility → Spoken Content → System voice → Manage Voices.</p>`
export function voicePanelHtml(choice: string, rate: number, recorded: boolean, recordedCount: number): string {
    const voices = mandarinVoices()
    const auto = resolveVoice("auto")
    const ratePct = Math.round(rate * 100)
    const row = (value: string, name: string, sub: string) => `
        <label class="voice-row">
            <input type="radio" name="voice-choice" value="${esc(value)}"${value === choice ? " checked" : ""}>
            <span class="voice-text"><span class="voice-name">${esc(name)}</span><span class="voice-sub">${esc(sub)}</span></span>
            <button type="button" class="voice-try" data-try="${esc(value)}" aria-label="Hear ${esc(name)}">${SPEAKER}</button>
        </label>`
    const list = voices.length
        ? `<div class="voice-list" role="radiogroup" aria-labelledby="voice-label">
            ${row("auto", "Automatic", auto ? `Now: ${shortName(auto)}` : "")}
            ${voices.map((v) => row(v.voiceURI, shortName(v), detail(v))).join("")}
          </div>`
        : `<div class="voice-none">
            <p><strong>This device has no Mandarin voice yet.</strong> Add one in the system settings, then reopen this page:</p>
            ${onMac() ? MAC_VOICE_STEPS : ""}
            <ul>
              ${onMac() ? "" : "<li>Mac: System Settings → Accessibility → Read &amp; Speak → ⓘ next to “System voice” → Chinese (China mainland)</li>"}
              <li>iPhone, iPad: Settings → Accessibility → Read &amp; Speak (Spoken Content before iOS 26) → Voices → Chinese (China mainland)</li>
              <li>Windows: Time &amp; language → Speech → Add voices → Chinese (Simplified, China)</li>
              <li>Android: Text-to-speech output → install Chinese for the speech engine</li>
            </ul>
            <p>In Microsoft Edge, its online Chinese voices work without installing anything.</p>
          </div>`
    return `
        <div class="ap-group">
            <div class="voice-recorded">
                <label class="voice-recorded-label" for="voice-recorded">
                    <span class="voice-name">Recorded voice where available</span>
                    <span class="voice-sub">A person says the word${recordedCount ? ` (${recordedCount.toLocaleString("en")} words recorded for audio-cmn)` : ""}; the voice below says the rest.</span>
                </label>
                <button type="button" class="voice-try" data-try="recording" aria-label="Hear a recording">${SPEAKER}</button>
                <input type="checkbox" role="switch" class="switch" id="voice-recorded"${recorded ? " checked" : ""}>
            </div>
        </div>
        <div class="ap-group">
            <p class="ap-label" id="voice-label">Voice</p>
            ${list}
        </div>
        <div class="ap-group voice-speed">
            <div class="ap-slider">
                <label for="voice-rate">Speed</label>
                <input type="range" id="voice-rate" min="50" max="120" step="5" value="${ratePct}" aria-valuetext="${ratePct}% of normal speed">
                <output id="voice-rate-out" for="voice-rate">${ratePct}%</output>
                <button type="button" class="voice-try" data-try="current" aria-label="Hear this speed">${SPEAKER}</button>
            </div>
            <p class="ap-note">100% is the voice's normal speed. Slower makes tones easier to hear.</p>
        </div>`
}
