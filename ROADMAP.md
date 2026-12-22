# Roadmap

## Done
- Collections, dictionary search, A6/A8 duplex printing and PDF, offline app (IndexedDB, service worker)
- Backup export and import (merged card by card)
- Card customization: pinyin and meanings, with the dictionary's originals one tap away
- Study: swipe cards with spaced repetition (FSRS), and a multiple-choice quiz
- Audio: the device's Chinese voice, on cards and in study
- Sync between devices without accounts (pairing code, encrypted through Nostr relays)
- Themes, text sizes, hanzi styles, list and card views

## Backlog
- **Start over with a new pairing**: a "Reset sync" that makes a new pairing secret and asks every device to pair again; the way to shut out a lost device.
- **Passkey pairing**: switched off (passkey.ts `PASSKEYS_ENABLED`) until it works on the browsers and password managers people use.
- **Per-field sync merging**: merge a card's pinyin, meanings and note separately (see the sync notes in the README).
- **Voice choice**: pick among the device's Chinese voices and set the speaking rate.
- **One print stylesheet** driven by PRINT_SIZES (card sizes are still written in the print CSS by hand).
- **Search**: animate removing a picked word.
- Example sentences, stroke order, handwriting search.
