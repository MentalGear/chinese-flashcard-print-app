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
- **Start over with a new pairing**: a "Reset sync" that makes a new pairing secret and asks every device to pair again; the way to shut out a lost device.
- **Passkey pairing**: switched off (passkey.ts `PASSKEYS_ENABLED`) until it works on the browsers and password managers people use.
- **Per-field sync merging**: merge a card's pinyin, meanings and note separately (see the sync notes in the README).
- **One print stylesheet** driven by PRINT_SIZES (card sizes are still written in the print CSS by hand).
- **Search**: animate removing a picked word.
- **Landscape print**: hanzi are still sized from the portrait width; they could use the wider card.
- Example sentences, stroke order, handwriting search.
