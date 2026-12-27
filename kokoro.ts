// ── Kokoro: a second voice, on trial (A/B) ─────────────────────────────────
// Kokoro-82M v1.1-zh (Apache-2.0), the Chinese build of Kokoro (100 Chinese
// speakers, >100 hours; v1.0 had little Chinese and sounded off), runs in
// the browser through kokoro-js. A card
// has a second Hear button for it, at the bottom left of its top section
// (kokoroButtonHtml), beside the usual Hear it (recording or device voice),
// so the two can be compared.
//
// Kokoro's own text front end guesses readings. Here it never guesses: the
// card's own pinyin becomes Kokoro's phonemes through kokoro-zh-v11.json
// and the tone changes of speech (kokoro-pinyin.ts), so the readings are
// the dictionary's and the sounds are the ones the model knows. On the
// 4,976 HSK words this matches Kokoro's own converter (misaki 0.9.4) for
// 97.4%; most of the rest are neutral tones it guesses differently.
//
// Loaded on the first press only: kokoro-js (copied into the build as
// __KOKORO__, not precached), the table, then the model from Hugging Face
// (onnx-community/Kokoro-82M-v1.1-zh-ONNX, 16-bit, 164 MB: the 8-bit one
// is smaller but audibly further from the full model), which the browser
// keeps after that. Nothing of it loads for anyone who never presses it.
import { setSaying } from "./audio.ts"
import { ratePref } from "./voice.ts"
import { PREF_KEYS } from "./prefs.ts"
import { phonemesFor } from "./kokoro-pinyin.ts"

declare const __KOKORO__: string
declare const __KOKORO_TABLE__: string

const MODEL = "onnx-community/Kokoro-82M-v1.1-zh-ONNX"
export const KOKORO_VOICE = "zf_001"

/** Whether cards show the Kokoro button (Settings → Voice; on while on trial).
 *  The button is always drawn; html.kokoro-off hides it, so switching needs
 *  no redraw. */
export const kokoroOn = () => localStorage.getItem(PREF_KEYS.kokoro) !== "off"
export function setKokoroOn(on: boolean) {
    localStorage.setItem(PREF_KEYS.kokoro, on ? "on" : "off")
    applyKokoroPref()
}
export const applyKokoroPref = () => document.documentElement.classList.toggle("kokoro-off", !kokoroOn())

const SPEAKER = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>`
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)

/** The Kokoro button, drawn in a card's and its editor's top section alike
 *  (so it fades with the editor instead of vanishing). */
export function kokoroButtonHtml(c: { id?: string; simp: string; pinyin?: string; customPinyin?: string }): string {
    const py = c.customPinyin || c.pinyin || ""
    if (!py) return ""
    return `<button type="button" class="kokoro-speak" data-kokoro="${esc(c.simp)}" data-pinyin="${esc(py)}" title="Hear it with Kokoro (test voice)" aria-label="Hear ${esc(c.simp)} with Kokoro">${SPEAKER}</button>`
}

// ── loading and saying ──────────────────────────────────────────────────────
let engine: Promise<{ tts: any; table: Record<string, string> }> | null = null
function load() {
    engine ??= (async () => {
        const lib = new URL(__KOKORO__, location.href).href
        const [mod, table] = await Promise.all([import(/* @vite-ignore */ lib), fetch(__KOKORO_TABLE__).then((r) => r.json())])
        // 16-bit where the browser runs it, else the 8-bit model
        const open = (dtype: string) => mod.KokoroTTS.from_pretrained(MODEL, { dtype, device: "wasm" })
        const model = open("fp16").catch((err: unknown) => {
            console.warn("Kokoro: the 16-bit model didn't open, trying the 8-bit one:", err)
            return open("q8")
        })
        const [tts] = await Promise.all([model, stageVoice()])
        return { tts, table }
    })()
    engine.catch(() => (engine = null)) // a failed load can be tried again
    return engine
}
// kokoro-js 1.2 fetches every voice from the v1.0 repo, whatever the model
// (https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/…/voices/<name>.bin),
// after looking in its cache "kokoro-voices" under that address. v1.1-zh's
// voices are only in its own repo, so the voice is put in that cache under
// the address kokoro-js will ask for (no v1.0 voice has the name).
async function stageVoice() {
    const asked = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${KOKORO_VOICE}.bin`
    const cache = await caches.open("kokoro-voices")
    // kokoro-js caches whatever came back, a 404 page too, so a cached
    // voice counts only if it is one: float32 numbers, 510 × 256 of them
    const held = await cache.match(asked)
    if (held) {
        const size = (await held.arrayBuffer()).byteLength
        if (size % 4 === 0 && size >= 100_000) return
        await cache.delete(asked)
    }
    const r = await fetch(`https://huggingface.co/${MODEL}/resolve/main/voices/${KOKORO_VOICE}.bin`)
    if (!r.ok) throw new Error(`voice ${KOKORO_VOICE}: HTTP ${r.status}`)
    await cache.put(asked, new Response(await r.arrayBuffer(), { headers: { "content-type": "application/octet-stream" } }))
}
const made = new Map<string, { audio: Float32Array; rate: number }>()
let ctx: AudioContext | null = null
let playing: AudioBufferSourceNode | null = null

/** Says a word with Kokoro from its pinyin. */
export async function sayWithKokoro(word: string, pinyin: string, btn?: HTMLElement) {
    try {
        ctx ??= new AudioContext()
        if (ctx.state === "suspended") await ctx.resume()
        let clip = made.get(word + pinyin)
        if (!clip) {
            btn?.classList.add("is-loading")
            btn?.setAttribute("aria-busy", "true")
            const { tts, table } = await load()
            const ph = phonemesFor(pinyin, table, word)
            if (!ph) throw new Error(`No phonemes for “${pinyin}”`)
            const { input_ids } = tts.tokenizer(ph, { truncation: true })
            const out = await tts.generate_from_ids(input_ids, { voice: KOKORO_VOICE, speed: ratePref() })
            clip = { audio: out.audio as Float32Array, rate: out.sampling_rate as number }
            made.set(word + pinyin, clip)
            ;(window as any).__lastKokoro = { word, phonemes: ph, samples: clip.audio.length, rate: clip.rate }
        }
        playing?.stop()
        const buf = ctx.createBuffer(1, clip.audio.length, clip.rate)
        buf.copyToChannel(clip.audio as Float32Array<ArrayBuffer>, 0)
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(ctx.destination)
        src.onended = () => {
            if (playing === src) {
                playing = null
                setSaying(null)
            }
        }
        playing = src
        setSaying(word)
        src.start()
    } catch (err) {
        console.warn("Kokoro couldn't say it:", err)
        // the reason, in the button's own words (read out, and shown on hover)
        const why = `Kokoro couldn't load (${err instanceof Error ? err.message : String(err)}). Try again.`
        btn?.setAttribute("title", why)
        btn?.setAttribute("aria-label", why)
    } finally {
        btn?.classList.remove("is-loading")
        btn?.removeAttribute("aria-busy")
    }
}

export function setupKokoro() {
    applyKokoroPref()
    document.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-kokoro]")
        if (!btn) return
        e.stopPropagation() // not the card's click (editing, the characters' Hear)
        void sayWithKokoro(btn.dataset.kokoro!, btn.dataset.pinyin!, btn)
    }, true)
}
