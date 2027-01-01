# Roadmap

## Done
- Collections, dictionary search, A6/A8 duplex printing and PDF, offline app (IndexedDB, service worker)
- Backup export and import (merged card by card)
- Card customization: pinyin and meanings, with the dictionary's originals one tap away
- Study: swipe cards with spaced repetition (FSRS), and a multiple-choice quiz
- Audio: recorded words from audio-cmn where available, else the browser's Mandarin voices, with a voice and speed choice in Settings → Voice
- The dictionary in a Web Worker (no main-thread stalls)
- Sync between devices without accounts (pairing code, encrypted through Nostr relays)
- Themes, text sizes, hanzi styles, list and card views
- Searching and adding in the page, topic collections, the Progress page and review log, study sounds
- Two bars (main actions under the thumb on phones), editing in place with floating buttons
- iOS: safe areas on every edge, keyboard-aware layout, swipes drawn on the GPU

## Backlog
- **Word composition: show what a word is made of.**
  - (1) *Tap a character*: in a multi-character word (e.g. 邮件), each character on the card is tappable and shows a small tooltip/popover with that character's pinyin and main meaning. This works everywhere the card shows, study mode included, without revealing the answer early: on the question side it shows only if the user taps, and tapping doesn't count as an answer. The characters are peer entries in the dictionary (about 99% present), so no new data is needed.
  - (2) *Character composition*: each character's components/radicals (e.g. 件 = 亻 person + 牛 ox) with their meanings. This needs a decomposition data source; research options, licence and size (e.g. Make Me a Hanzi dictionary.txt, CJK-decomp, Unihan kRSUnicode radicals) before building.
  - Open questions: whether the character tooltip competes with the hanzi tap-to-speak target (split it: speak button vs per-character taps), touch behaviour, and whether the composition belongs in the detail card only.
- **Reorder list columns** (asked 2026-12-31): drag a column's header (Word, Pinyin, HSK, Meaning, Memory) to move it, kept per device. Every word list draws its cells from one place (render.ts wordCells) and one grid, so the order can be one list of keys driving both; keyboard: move a focused header with Alt+← / →.
- **Match, a Mahjong-style pairing game** (after the three-pane redesign; design on the canvas's Study page): a third Study mode next to Flashcards and Quiz, playing the open collection.
  - Plain cards, not Mahjong tiles (the "simple" style on the design canvas).
  - A flat board (Shisen-sho): two tiles match when a path with at most two turns joins them through empty space. No stacks.
  - Characters pair with pinyin, sound (a speaker tile) or the first meaning, never pinyin with meaning.
  - Exactly one right partner per tile: no two words on a board share a pinyin, and no two meanings both fit.
  - Only words already studied; about 15% of tiles are deliberate look-alikes (similar characters, the same syllable in another tone, near meanings).
  - Boards of 12, 18 or 24 pairs, built in reverse removal order so they can always be cleared; tiles at least 54 × 62 px on a phone.
  - It records nothing on the schedule and nothing toward the daily goal. Slips are explained on the spot and listed at the end under "Worth another look", with a button to study those words.
- **Reset progress and delete all data** (Settings → Backup): two separate actions, each confirmed by typing a word, not by a button alone.
  - *Reset progress*: clears every word's schedule, the review log and the daily goal, keeping collections and cards. Confirmed by typing "reset".
  - *Delete all data*: deletes the database, preferences and sync pairing on this device, leaving a fresh install. Confirmed by typing "delete all".
  - Both offer a backup export first, and say whether paired devices are affected (sync would bring the data back unless pairing is reset too).
- **Undo the last answer** in Study (only a word's first answer of the day counts, so a mis-swipe otherwise sticks): waiting for a decision.
- **Weekly streak** on Progress.
- **Tablet layout (768–1099px)**: the bar's search with grouped results, and the collections behind a header button (no room for the sidebar).
- **Start over with a new pairing**: a "Reset sync" that makes a new pairing secret and asks every device to pair again; the way to shut out a lost device.
- **Passkey pairing**: switched off (passkey.ts `PASSKEYS_ENABLED`) until it works on the browsers and password managers people use.
- **Per-field sync merging**: merge a card's pinyin, meanings and note separately (see the sync notes in the README).
- **One print stylesheet** driven by PRINT_SIZES (card sizes are still written in the print CSS by hand).
- **Search**: animate removing a picked word.
- **Landscape print**: hanzi are still sized from the portrait width; they could use the wider card.
- Example sentences, stroke order, handwriting search.
