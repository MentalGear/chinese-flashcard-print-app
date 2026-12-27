// Where the recordings come from: audio-cmn (https://github.com/hugolpz/audio-cmn,
// recorded by Yue Tan, CC BY-SA), pinned to one commit and served by jsDelivr,
// so the clips never change under the app. Used by audio.ts and
// scripts/make-audio-words.ts.
export const AUDIO_CMN_COMMIT = "3b48e380c5eb5d23c1d3d815d52c182a812c81c8"
export const CLIP_HOST = "cdn.jsdelivr.net"
export const CLIP_BASE = `https://${CLIP_HOST}/gh/hugolpz/audio-cmn@${AUDIO_CMN_COMMIT}/64k/hsk/`
export const clipUrl = (word: string) => `${CLIP_BASE}cmn-${encodeURIComponent(word)}.mp3`

// Where a clip's word ends, in seconds, for the few clips with a sound after
// it: a short, quieter noise after a silence (一's sounds like something
// dropped). Measured on all 8,198 clips (loudness every 10 ms): only
// single-character words are cut, as a syllable has no silence inside it,
// so nothing after one is speech; and only noises loud enough to hear
// (−36 dB or louder; dozens more at −37 to −40 dB are not). Each stops
// 60 ms after its word falls silent.
export const CLIP_ENDS: Record<string, number> = {
    一: 0.71, 裹: 0.87, 而: 0.72, 阳: 0.75, 旧: 0.77, 缩: 0.79, 酸: 0.78, 皮: 0.71, 蹲: 0.71, 齐: 0.81,
}
