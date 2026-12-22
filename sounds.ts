// ── Study sounds: a soft cue for each answer ──────────────────────────────
// Made here with the Web Audio API (no files): a short rising two-note chime
// when you knew a word (swipe up, a right answer), a low soft tap when it
// comes again (swipe down, a wrong answer). Kept from becoming annoying:
// quiet, a soft start and a quick fade, a new cue cuts the last one off
// rather than piling up, and each is pitched a hair differently so a run of
// answers doesn't drill the same note. Study options can switch them off.
import { soundsOn } from "./study-prefs.ts"

export type Cue = "known" | "again"
let ctx: AudioContext | null = null
let last: GainNode | null = null
const VOLUME = 0.07

function audio(): AudioContext | null {
    try {
        ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)()
        if (ctx.state === "suspended") void ctx.resume()
        return ctx
    } catch (err) {
        console.warn("Study sounds unavailable", err)
        return null
    }
}

// One soft note: sine, a 8ms start, an exponential fade.
function note(a: AudioContext, out: GainNode, freq: number, at: number, length: number, level: number) {
    const osc = a.createOscillator()
    const g = a.createGain()
    osc.type = "sine"
    osc.frequency.setValueAtTime(freq, at)
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(level, at + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + length + 0.02)
}

/** Plays the cue for an answer, if sounds are on. Returns whether it did. */
export function playCue(cue: Cue): boolean {
    if (!soundsOn() || document.hidden) return false
    const a = audio()
    if (!a) return false
    const now = a.currentTime
    // The last cue, if still sounding, fades out at once.
    if (last) {
        last.gain.cancelScheduledValues(now)
        last.gain.setTargetAtTime(0, now, 0.01)
    }
    const out = a.createGain()
    out.gain.value = 1
    out.connect(a.destination)
    last = out
    const jitter = 1 + (Math.random() - 0.5) * 0.03
    if (cue === "known") {
        note(a, out, 660 * jitter, now, 0.16, VOLUME)
        note(a, out, 990 * jitter, now + 0.07, 0.22, VOLUME * 0.8)
    } else {
        note(a, out, 220 * jitter, now, 0.18, VOLUME * 0.9)
        note(a, out, 185 * jitter, now + 0.05, 0.2, VOLUME * 0.6)
    }
    ;(window as any).__lastCue = cue // for the checks
    return true
}
