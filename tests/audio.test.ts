import { expect, test } from "bun:test"
import { AUDIO_WORDS } from "../audio-words.ts"
import { clipUrl, AUDIO_CMN_COMMIT } from "../audio-cmn.ts"

const words = new Set(AUDIO_WORDS.split(" "))

test("recorded words: common words with one reading are there", () => {
    expect(words.size).toBeGreaterThan(8000)
    for (const w of ["谢谢", "再见", "朋友", "学习", "水"]) expect(words.has(w)).toBe(true)
})

test("recorded words: words with several readings are left out", () => {
    // the recording says one reading, and which one isn't known
    for (const w of ["上", "中", "为", "东西", "长"]) expect(words.has(w)).toBe(false)
})

test("clips come from one pinned commit, by the word's characters", () => {
    expect(clipUrl("你好")).toBe(`https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@${AUDIO_CMN_COMMIT}/64k/hsk/cmn-%E4%BD%A0%E5%A5%BD.mp3`)
})
