// Where the recordings come from: audio-cmn (https://github.com/hugolpz/audio-cmn,
// recorded by Yue Tan, CC BY-SA), pinned to one commit and served by jsDelivr,
// so the clips never change under the app. Used by audio.ts and
// scripts/make-audio-words.ts.
export const AUDIO_CMN_COMMIT = "3b48e380c5eb5d23c1d3d815d52c182a812c81c8"
export const CLIP_HOST = "cdn.jsdelivr.net"
export const CLIP_BASE = `https://${CLIP_HOST}/gh/hugolpz/audio-cmn@${AUDIO_CMN_COMMIT}/64k/hsk/`
export const clipUrl = (word: string) => `${CLIP_BASE}cmn-${encodeURIComponent(word)}.mp3`
