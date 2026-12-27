// ── Saying a word ───────────────────────────────────────────────────────────
// A card's word is said by a person where audio-cmn has a recording of it
// (https://github.com/hugolpz/audio-cmn, recorded by Yue Tan, CC BY-SA): one
// speaker in one breath, so tone changes between syllables come out as
// spoken (你好 is said ní hǎo). Otherwise, or with recordings switched off,
// the device's Chinese voice says it (voice.ts).
//
// Clips come from jsDelivr, pinned to one commit, so they never change under
// the app. The page fetches each clip itself (the service worker keeps it,
// so it plays offline next time) and plays it from memory: Safari can't play
// audio a service worker serves to an <audio> element from another site.
import { PREF_KEYS } from "./prefs.ts"
import { DEFAULT_RATE, chineseVoice, ratePref, speak } from "./voice.ts"
import { CLIP_ENDS, clipUrl } from "./audio-cmn.ts"
const CLIP_TIMEOUT_MS = 4000

export const recordingsOn = () => localStorage.getItem(PREF_KEYS.recorded) !== "off"
export function setRecordingsOn(on: boolean) {
    localStorage.setItem(PREF_KEYS.recorded, on ? "on" : "off")
}

// The words with a recording (audio-words.ts, generated): loaded the first
// time a word is said, so the app starts without it.
let words: Promise<Set<string>> | null = null
export const recordedWords = (): Promise<Set<string>> =>
    (words ??= import("./audio-words.ts").then((m) => new Set(m.AUDIO_WORDS.split(" "))).catch((err) => {
        console.warn("Recorded words list not loaded:", err)
        words = null
        return new Set<string>()
    }))
export const hasRecording = async (word: string) => recordingsOn() && (await recordedWords()).has(word)

// Clips fetched this session, as object URLs.
const clips = new Map<string, string>()
async function clip(word: string): Promise<string> {
    const have = clips.get(word)
    if (have) return have
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), CLIP_TIMEOUT_MS)
    try {
        const res = await fetch(clipUrl(word), { mode: "cors", signal: ctl.signal })
        if (!res.ok) throw new Error(`clip ${word}: HTTP ${res.status}`)
        const url = URL.createObjectURL(await res.blob())
        clips.set(word, url)
        return url
    } finally {
        clearTimeout(timer)
    }
}

// One player for every word. iOS lets an element play without a tap only
// after a tap has started it once: the first tap anywhere starts it, silent.
let player: HTMLAudioElement | null = null
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="
function getPlayer(): HTMLAudioElement {
    if (player) return player
    player = new Audio()
    player.preload = "auto"
    ;(player as any).preservesPitch = true // slower, not lower
    return player
}
if (typeof document !== "undefined") {
    const unlock = () => {
        const p = getPlayer()
        if (!p.src) {
            p.src = SILENT
            p.play().then(() => p.pause(), () => {})
        }
        document.removeEventListener("pointerdown", unlock, true)
        document.removeEventListener("keydown", unlock, true)
    }
    document.addEventListener("pointerdown", unlock, true)
    document.addEventListener("keydown", unlock, true)
}

let saying = 0
/** Stops the player at a clip's end where it has noise after its word
 *  (CLIP_ENDS), checking every frame while it plays. */
function stopAtEnd(p: HTMLAudioElement, word: string, n: number) {
    const end = CLIP_ENDS[word]
    if (end === undefined) return
    const watch = () => {
        if (n !== saying || p.paused || p.ended) return
        if (p.currentTime >= end) p.pause()
        else requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
}
// Which word is being said, for whoever shows it (say-target.ts): a
// "saying" event on document with the word, then with null when it stops.
let sayingNow: string | null = null
let sayingGuard: ReturnType<typeof setTimeout> | undefined
export function setSaying(word: string | null) {
    clearTimeout(sayingGuard)
    // never lit for good: an end that never comes (a voice that reports none)
    if (word) sayingGuard = setTimeout(() => setSaying(null), 8000)
    if (sayingNow === word) return
    sayingNow = word
    document.dispatchEvent(new CustomEvent("saying", { detail: word }))
}
/** Says a card's word: its recording if there is one, else the device's
 *  voice. False when neither could say it. */
export async function sayWord(word: string): Promise<boolean> {
    const n = ++saying
    const p = getPlayer()
    p.pause()
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel()
    const stopped = () => {
        if (n === saying) setSaying(null)
    }
    if (await hasRecording(word)) {
        try {
            const url = await clip(word)
            if (n !== saying) return true // another word was asked for meanwhile
            p.src = url
            p.playbackRate = ratePref() // the Speed setting: % of normal speed
            await p.play()
            setSaying(word)
            stopAtEnd(p, word, n)
            p.addEventListener("ended", stopped, { once: true })
            p.addEventListener("pause", stopped, { once: true })
            ;(window as any).__lastSaid = { word, how: "recording" }
            return true
        } catch (err) {
            console.warn(`Recording of ${word} not played, using the device's voice:`, err)
            if (n !== saying) return true
        }
    }
    setSaying(word)
    const ok = await speak(word, { onEnd: stopped })
    if (ok) (window as any).__lastSaid = { word, how: "voice" }
    else stopped()
    return ok
}
/** Plays a recording for Settings → Voice, at a given speed. */
export async function trySample(word: string, rate = DEFAULT_RATE): Promise<boolean> {
    try {
        const p = getPlayer()
        p.src = await clip(word)
        p.playbackRate = rate
        await p.play()
        return true
    } catch (err) {
        console.warn("Sample recording not played:", err)
        return false
    }
}

/** Whether words can be said at all here: recordings, or a Chinese voice
 *  (speaker buttons show then). */
export const canSay = async () => recordingsOn() || !!(await chineseVoice())
