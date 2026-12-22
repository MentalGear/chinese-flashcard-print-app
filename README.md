# Chinese Cards

**Use it at https://chinese-cards.netlify.app/** (it moved there from GitHub Pages; cards saved at the old address can be brought over with a backup or with sync).
A web-based application for browsing HSK-leveled dictionary entries, selecting them for study, and printing them as professional-grade A6 cards on A4 paper.

# add some later point
[] convert to sveltekit adapter static and VITE PWA
    - svelte 5 runes
    - use shadcn svelte (preinstall all)
      - [] use modal/drawer for add new itemss
      - use popover for print button
    - import from 'chinese-learning-app'
      - the database build and esm dictionary under /packages
      - quiz interface
      - HSK downloader from this
[] later make spanish version

## Features

- **A6 Dimensions:** All cards are exactly 105mm x 148.5mm (1/4 A4).
- **Mirrored Duplex Printing:** "Double-Sided" mode automatically mirrors the back-sheet layout for perfect front-to-back alignment on duplex printers.
- **Themes:** Linen (default) and Linen Dark, chosen automatically from the system setting, plus the classic Aged Paper, Antique and Warm Sepia. Every theme meets WCAG AA contrast. Printed cards always use light paper colors.
- **Search & Filter:** Find words by HSK level or search by character, Pinyin, and English.
- **Study mode:** Tap Study in a collection for a deck of the cards that are due. Tap (or Space) to reveal the pinyin, then the meaning; swipe up (↑) if you knew it, down (↓) to see it again. How you answered sets the grade: knowing it at once without revealing anything counts as easy, a long think (10 s or more) before the first tap as hard, anything else as good. Spaced repetition (FSRS) decides when each card comes back; the review state is stored on the card, so backups keep it. **Hear it** (or S) says the word with the device's Chinese voice, in study and on every card.
- **Quiz:** In Study, switch from Cards to Quiz for multiple choice: the meaning of the characters, or their pinyin with the right tones by default; meaning → characters and listening can be switched on in Options. Answers count toward the review schedule (a right answer as "good", never "easy"); a missed card is asked again at the end of the round. Options also has "Say the word when its pinyin shows", on by default.
- **Voice:** Audio uses the browser's speech voices. Safari and iPhone use Apple's voices on the device; Chrome's Google voices and Edge's "Online (Natural)" voices are made on Google's or Microsoft's servers and need internet. Settings → Voice picks one (Mandarin only; Cantonese voices are left out) and the speed; Automatic prefers a mainland voice, the best-sounding first, and skips online voices while offline.
- **Editing:** Click a card to edit it where it is (on a touchscreen, press and hold it). The collection's Edit button opens every card and the name at once, saved or cancelled together. Delete asks nothing: the card fades with **Undo delete** over it and goes for good when you leave the collection.
- **Quiz all:** On the home page, a quiz on the words of every collection. A word in several collections is asked once, and an answer counts for every copy.
- **Progress belongs to the word:** What you remember is kept per word (its characters and reading), not per card. Deleting a card keeps it, adding the word again picks it up, and a word in several collections has one progress. Older data is converted when loaded.
- **Edit in place:** Tap a card to edit it where it is; tap a word on it to start typing right there. In the list, the row itself turns into the editor, column by column.
- **Visual Print Preview:** A dedicated preview mode to simulate physical sheets in-browser.
- **Sync without an account:** **Settings → Sync** keeps your devices the same. Start on one device, then scan its pairing code (or open its link) on the others. (Pairing with a passkey is built but switched off for now.) Each collection travels as one encrypted, signed event through three public [Nostr](https://nostr.com) relays, which store it but can't read it. Every device merges card by card: a card's text comes from the device that edited it last and its study progress from the one that studied it last, so studying on the phone never undoes an edit made on the laptop; deletions are remembered for a year. A device waits for every relay before it publishes, refills a relay that lost data, and corrects its change clock by the web server's time when its own is far off.
- **Persistence:** Your collections are saved in the browser (IndexedDB). Use **Settings → Export backup** to keep a copy, since browsers (Safari especially) may clear site data when disk space runs low. Importing a backup merges it card by card: cards changed since keep their changes, and anything deleted since comes back.
- **Offline:** After the first visit, a service worker keeps the app working without a network connection.

## Getting Started

### Installation

```bash
bun install
```

### Development

Start a local development server on port 3000:

```bash
bun dev
```

The application will be available at `http://localhost:3000`.

### Building and deploying

```bash
bun run build
```
Output: `docs/`, which GitHub Pages serves from the `main` branch (`/docs` folder). Commit the updated `docs/` folder to deploy.

The build also writes `docs/sw.js`, a service worker that precaches every built file so the installed app opens offline. Its cache name is a hash of the built files, so each new build replaces the old cache.

To build somewhere else (for example to test locally without touching `docs/`):

```bash
bun run build:static   # writes to dist/static/
```

The build type-checks first (`bun run typecheck` on its own), minifies, and splits the PDF libraries into chunks that load only when a PDF is made.

### Tests

```bash
bun run test
```
Builds into `dist/test/`, serves it under a sub-path like GitHub Pages, and runs the browser tests in `tests/` with Chromium (install it once with `bunx playwright install chromium`, or point `CHROME_PATH` at an installed Chrome). They cover saving and loading, offline use, backup export and import, the fixes from the code review (names with quotes, damaged backups, same-name collections, the Back button after dialogs, keyboard access), and sync between two devices through a relay that runs inside the test (`tests/test-relay.ts`), including a passkey through Chrome's virtual authenticator. Merging, change tracking and the sync cryptography have unit tests (`bun test tests/`).

#### Standalone HTML (Experimental)
To build the entire application into a **single standalone HTML file** (with all JS/CSS inlined), use Bun's experimental standalone feature (requires Bun Canary):

```bash
bun build index.html --outfile dist/standalone.html
```
This produces a single portable file that works without a server or additional asset files.

## Project Structure

- `index.html`: The main entry point and UI structure.
- `app.ts`: Start-up, navigation between pages, Back button, keyboard and click handling.
- `state.ts`: The app's shared state (collections, open collection, view and print choices).
- `render.ts`: Cards, list rows and collection tiles.
- `editor.ts`: Editing a card in place.
- `search.ts`, `search-dialog.ts`, `dictionary.ts`: Dictionary search, the add-words dialog, loading the dictionary on demand.
- `collections.ts`: Creating, renaming, archiving, restoring and deleting collections.
- `print.ts`: Print layout, choosing cards to print, PDF.
- `appearance.ts`: Themes, hanzi style, texture, text sizes, the Settings previews.
- `dialogs.ts`, `transitions.ts`: Dialogs and history; page and card animations.
- `quiz.ts`, `pinyin.ts`, `study-prefs.ts`: The quiz, pinyin tones (for its wrong answers), and study settings.
- `memory.ts`: Study progress per word: stored and synced in 16 parts, merged per word (the later study wins).
- `pending-delete.ts`: Cards waiting to be deleted, and `inUse`, the one test for whether a card counts.
- `repair.ts`: Repairs cards that received another card's edits (a bug fixed in PR #34).
- `voice.ts`: Speech: choosing a Mandarin voice, speed, and Settings → Voice.
- `study.ts`, `review.ts`: Study mode (deck, gestures, animations); spaced-repetition scheduling and the Chinese voice.
- `prefs.ts`, `ui.ts`: Saved preferences and print sizes; icons and small HTML helpers.
- `persist.ts`, `storage.ts`, `backup.ts`: Saving (IndexedDB, other windows), backup export/import.
- `changes.ts`, `merge.ts`: Change times and deletion markers, stamped at each save; merging two copies card by card (sync and backup import).
- `sync.ts`, `relay.ts`, `sync-crypto.ts`, `passkey.ts`, `sync-ui.ts`: Sync: publishing and merging collections, a small Nostr relay client, keys and encryption (WebCrypto), the passkey (WebAuthn PRF), and Settings → Sync.
- `starters.ts`: The collections a new user starts with (generated by `scripts/make-starters.ts`).
- `sw.js`: Service worker source (the build fills in the file list).
- `scripts/build.ts`, `scripts/dev.ts`, `scripts/test.ts`: Build, development server and test runner.
- `tests/`: Browser tests.
- `types.d.ts`: Types for the dictionary package and the functions `index.html` calls.
- `docs/`: Built site for GitHub Pages (generated, do not edit).
- `ROADMAP.md`: Prioritized list of future features and improvements.

## Design rules

- **What animates in animates out.** A dialog fades out as it faded in, an editor slides shut as it slid open (whatever ends it), a held card eases back. A CSS transition goes on the element's base rule, not only on the state it enters, or leaving the state snaps. Exceptions are one-shot feedback, like the shake of a wrong quiz answer.
- **View and edit are the same elements.** Card fields become editable in place (no form controls), so nothing moves when editing starts in any browser. A check measures every text line before and after.
- **Colours are tokens.** Raw colours appear only in token definitions; a test fails otherwise.
- **No page transition under a dialog.** A View Transition snapshots the whole page, dialogs included; none starts while a dialog fades or is open (transitions.ts).

## Credits and licenses

- Dictionary data comes from [chinese-lexicon](https://github.com/peterolson/chinese-lexicon) by Peter Olson (ISC license), which includes:
  - definitions from [CC-CEDICT](https://cc-cedict.org/wiki/), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The built site in `docs/` contains this data; it is redistributed under the same license.
  - word frequencies from [SUBTLEX-CH](https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexch/overview.htm)
  - pronunciation frequencies from the [Unicode Unihan database](https://unicode.org/charts/unihan.html)
- Spaced repetition: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT). The scheduling rules and the Chinese-voice check are adapted from [chinese-learning-app](https://github.com/MentalGear/chinese-learning-app).
- Sync: [nostr-tools](https://github.com/nbd-wtf/nostr-tools) (Unlicense) signs events; [uqr](https://github.com/unjs/uqr) (MIT) draws the pairing code and [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) reads it from the camera.
- Fonts: Playfair Display, Source Sans 3 and Noto Sans SC via Google Fonts (SIL Open Font License).
