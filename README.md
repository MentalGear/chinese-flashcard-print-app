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

- **Three panes on a wide screen** (1100px and wider; `sidebar.ts`, `list-detail.ts`): a sidebar down the left with the app's name; **Study** (what is due across every collection, with its count) and **Custom Study**; every collection (the open one in the selection's light wash, an arrow pointing into its words); and Progress, All my cards (the home page), Archive and Settings at its foot. It is the way back, so the top bar has no back button and there is no bottom bar: the top bar holds the page's title and count at its start, and on a collection **Edit list**, a **⋯** menu (Print or save as PDF, Export collection, Duplicate, Archive, Delete), Add and Study. Cards / List, Struggling and the hanzi style are in a View menu (the sliders button at the end of the list's header, or in the bar in Cards view). The design boards are in `design/`.
- **Find or add a word, in the bar** (three panes; `search-page.ts`): the field sits in the top bar ("/" goes to it). Typing shows the collection's own words that match ("In this list", each marked **On list**), then the dictionary's others ("Add from the dictionary", each with **+ Add**, and HSK 1–6 to look in). A row shows its word on the floating card; a dictionary word's card has **Add to** the collection. Adding is at once, and a note at the bottom says so, with **Undo**. Emptying the field or Escape ends the search. Narrower screens keep Add, its field sliding in above the first row.
- **Custom Study** (`custom-study.ts`), a page of its own: study beyond the day's set. The collections to study from come first (every collection, or the ones chosen, kept for next time), then four choices with what each brings: learn 5 more new words, catch up on words past their day, review tomorrow's words early, or practise freely (answers count in the day, never in the schedule).
- **All my cards** (three panes; the sidebar's foot): every word of every collection, once, as the list with its card floating over it. The card names the collections the word is in, each a button that opens it.
- **Tone marks under the search field** (three panes): while the field has focus, a strip of the marks alone (ˉ ˊ ˇ ˋ and ¨). A mark chosen goes on the next vowel typed; the two dots and a tone can wait together, so u becomes ǚ.
- **Edit list** (three panes; `edit-list.ts`): the collection's name becomes editable in the bar, Done is the bar's only button, and each row gets a checkbox in front and a handle at its end (drag it, or ↑ ↓ on it; with the list in its own order). Ticking words brings a bar to the page's foot: **Move to…** and **Copy to…** another collection, **Print** them, **Remove from list**, ✕ to clear. Each happens at once, with Undo. A word removed from its card (Remove from list) closes the card; its row stays, faded under a red outline, "Removed from …" and **Undo** over it.
- **The daily goal** (review.ts, SRS design 3.2): one number, words a day (10, 20, 40 or 60 on Progress; a change starts the next study day). At the day's first look its set is fixed: the words due across every collection, then new words for what is left, at most half the goal; it never rises during the day. A word counts once, at its first rated answer of the day, in Flashcards or Quiz, in any collection, on any device. New words come from this one budget wherever Study is opened. The sidebar says "12 of 20 today"; a finished session says where the day stands and offers Custom Study or Done for today; Progress shows the week as seven dots (goal done, studied, rest day, nothing).
- **Reading, listening, speaking** (review.ts `Dir`, SRS design 3.4): three memories per word, each with its own schedule. What to practise is chosen on Progress (reading; reading and listening, the default; or all three), with what each costs in new words a year. Listening opens for a word once reading holds 21 days, speaking once listening does; a word gets one direction a day. Listening cards say the word and show the characters on the first tap; speaking cards show the meaning first. In Quiz, listening asks from the sound and speaking from the meaning. Turning a direction off pauses its words.
- **The schedule rebuilt from the history** (history.ts): every rated answer is kept in the review log's monthly parts (synced, merged by union), and a word whose whole life is in that history has its progress replayed from it, so two devices' answers both count (a lapse on the phone no longer vanishes under a pass on the laptop). Progress's retention counts only the first answer of the day on words already studied, and says how well the schedule fits once there are 200 reviews.
- **Study's modes are Flashcards and Quiz**, on a larger switch.
- **An empty collection says what it is for** (three panes): "… has no words yet", with **Find or add a word** (the bar's field) and **Choose an example collection**.
- **List view: the word's card floats over the list.** Rows show the word, pinyin over its level, the meanings on one line, and memory with when it is next due ("in 3 days"); the column headers sort (again for the other way, a third time for newest first). Picking a row brings its card into a pane that floats over the list's right side, 12px from the page's edges, its top level with the first row's; the list itself never moves or narrows. ✕ or Esc closes the card and the whole row shows. Each card has its own **Edit word** and **Remove from list** on a strip along its bottom edge. Tablets get the same, under a narrower card; on a phone a row opens the word as a page of its own.
- **A6 Dimensions:** All cards are exactly 105mm x 148.5mm (1/4 A4).
- **Mirrored Duplex Printing:** "Double-Sided" mode automatically mirrors the back-sheet layout for perfect front-to-back alignment on duplex printers.
- **Themes:** Linen (default) and Linen Dark, chosen automatically from the system setting, plus the classic Aged Paper, Antique and Warm Sepia. Every theme meets WCAG AA contrast. Printed cards always use light paper colors.
- **Two bars:** the main bar holds the screen's main actions (Study in gold, Add and New collection in light teal), the secondary bar Settings, Print and the view switches. On a computer the main bar is on top; on a phone it moves to the bottom, under the thumb. The bar on top is also the page's head (render.ts `pageHead`): the way back on the left on every page (named for where it goes: "Collections"; Cancel while editing a collection), the page's title in the middle (a collection's name and count, Progress, Archive), and on a collection Edit / Done before Study and Add (both sets of a collection's actions share one cell, so Edit / Done never moves when they swap). Cards / List carry their names where there is room. On a phone the way back is in the bottom bar, first, with the main actions under the thumb (Cancel there while editing a collection); the top bar keeps the title, Edit / Done and a ⋯ menu with the secondary bar's buttons.
- **No Hide: Delete keeps what you made of a card.** A card that leaves its collection (deleted, removed while searching, its collection deleted) leaves its pinyin, note, chosen meanings and their order, and your own meanings with the word (memory.ts keepOwn), as its study progress already stays; adding the word again brings them back. Reset card (in the edit bar, on a card that differs from the dictionary) puts back the dictionary's pinyin and meanings, the note kept; each field's ↺ does one. Cards hidden in older data leave the same way, their edits kept.
- **Add is a mode of the collection:** **Add** slides a search field in above the first row of cards (English, pinyin or characters, with an HSK filter; pinyin as typed, with or without spaces, tone marks or numbers; several English words each match a whole word of one meaning). What it finds shows as the collection's own cards or rows, dashed until added, with **Add** on a card's edge or at a row's end; below them, under "In this collection", the collection's own cards, each with **Remove**, the same button as Delete in Edit. The bar holds **Cancel** (puts the collection back as it was when Add began) and **Done**; Back and Escape end it too. On a phone results are rows, about seven a screen; the Cards/List switch changes it for that search.
- **New collection is a mode of the home page:** a search field slides in above the home page, which shows the **Example Collections** in a grid, every one in view: one for each HSK level (HSK 1–6, the official words, each in its common reading from the dictionary) and the topic lists (food, travel, shopping and more). Typing a name filters them and slides in **My Collections** above them (the collections whose names match, or where Add New is). **Add New** in the main bar makes an empty collection by the typed name (Enter too). Choosing an example opens a panel under its row: a topic's levels as toggles (a tick in a box when taken, an empty box and the level struck through when left out) and one full-width Create button under them; the collection opens in Add, to trim or add to.
- **Search fields' ✕:** the app's own clear button, a round ✕ in a 44px target, there only while the field has text (the browser's was 16px, faint, and missing in Firefox).
- **Long collections stay quick:** cards far off screen are neither laid out nor painted (`content-visibility`), and the transition that moves cards measures them all before marking any (marking between measures laid the page out once per card: 17 seconds for HSK 6, now under one).
- **Room for the keyboard (touch):** a card held open on a phone has the field you touched scrolled up to just under the top bar before it takes focus, so the keyboard opens below it and the page doesn't jump while it grows; the last cards get room under them for that, gone when the editor closes (editor.ts `clearOfKeyboard`).
- **Study has the app's top bar:** the same full-width band, height, gutters and edge as every page's bar (the way back at the left, Options at the right, Cards / Quiz in the middle, where a page's title is), with the Options panel under its button.
- **iOS swipe back:** Safari animates its own swipe between pages; when it says so (`hasUAVisualTransition`), the app changes the page at once instead of sliding it a second time. Back by button or key still slides.
- **Hear-it tint centred on the characters:** the hover and playing tint around a card's or the quiz's characters is trimmed to the glyphs (`text-box: trim-both cap alphabetic`, with the room given back as padding), so it centres on the ink in any hanzi font rather than sitting high, as a font's line box puts CJK low.
- **A new collection is seen where it lands:** the home page scrolls to the top, the others slide along, the new one grows into first place and a ring around it fades away.
- **Paper cards:** a collection on the home page and a card in a collection are one surface (`.paper`): resting on the page, lifting a little under the pointer when clicking does something (not on touch screens, not an open editor or a card waiting to go). A card with an edit bar is drawn above its neighbours, also while cards animate.
- **One card's editor stays until you say:** a click outside it changes nothing; Save, Cancel (or Escape) and Back close it. Opening another card without Save discards the first card's edits.
- **Push transitions:** a page that opens below another (Progress, Archive, a collection, Study) slides in from the right on an iOS-style curve (400 ms, moving from the first frame), while the page under it moves back and fades to a quarter; the bars' contents fade through with it. A collection set to grow from its card does so on the same curve, the box turning from the card's paper into the page. Within a page, Add keeps the collection's cards on screen (they glide under the search field) and New collection keeps the heading; the bars fade through rather than snap. All checked frame by frame at a tenth of the speed.
- **Two weights of one teal:** the main action (Study) in the theme's teal, the second (Add, New collection) in the same teal, darker; on dark themes darker still, with light text.
- **Pinyin a syllable at a time** (Settings → Appearance → Pinyin: By syllable, or By word as the dictionary writes it): everywhere it shows (cards, list, print, Study, quiz, topics, the editor), pinyin has a space between syllables, one per character: zǎo shang hǎo, not zǎoshanghǎo. Pinyin typed without spaces or with apostrophes (nǐhǎo, xī'ān) is split against the syllables of Mandarin (`pinyin.ts`); a spelling that differs only in spacing is still the dictionary's reading, not your own.
- **Every meaning behind the "…":** a card's face shows the meanings chosen for it; its "…" holds all the dictionary's others (the minor ones, and those past a new card's first few), but not those switched off in the editor (`offDefs`). Editing a card shows them all, unfolded with the editor. Cards saved before get the missing ones behind their "…" on start (`completedMeanings`).
- **Clean recordings:** ten single-character recordings (一 among them) have a noise after the word; playback stops at the word's end (`audio-cmn.ts` CLIP_ENDS, measured on all 8,198 clips).
- **Print & PDF is a page:** the preview fills one side and the options the other when there's room; on a phone the preview stays in the top half while the options scroll. The preview is always the same sample card (学习, several meanings and a note), so all that changes in it is an option's effect; what happens to your own cards (a word at the card's full width, a back printed smaller or ending early) is said under it. Text sizes come first, then the checkboxes. Options that would change nothing are switched off and shown off, with the reason beside them ("Add card notes", when no card has one: the sample drops its note too). The preview fits the stage inside its padding, so nothing scrolls sideways in landscape.
- **A card's "…" meanings stay open into its editor:** a card whose chip was open keeps those meanings in place as the editor opens (it used to shrink by their height for a frame and grow back).
- **Hearing a word:** Hear it on a card, or a click or tap on its big characters, says it; in a quiz, a click on the characters does too, once the answer shows. The characters take a faint tint under the pointer, and while the word is said its characters and the speaker that says it light up in teal (one shared piece, `say-target.ts`: `data-say` says a word, `data-say-scope` lights while it plays).
- **Toggles look pressed:** a bar button that switches something on (progress on cards, the book font 字) is sunk and tinted teal while it is on.
- **Home:** the app's name is the title, in the middle of the top bar, where a collection's name is.
- **Long meanings:** a card shows the meanings chosen for it; the dictionary's minor ones nobody chose (a measure word, a dialect, old or literary sense, a cross-reference) wait behind a **…** chip that opens them in place. A new word starts with its main meanings chosen (at most four). Print, study and the quiz show exactly the card's meanings, never the chip's.
- **Progress:** the home page shows how studying is going above its heading (the streak, what there is to study, today's answers and the words by strength) and opens the Progress page, which starts with **Study now** (saying what a session holds) and shows answers per day and what is coming due. "To study" is one count everywhere (review.ts `studyOutlook`): what a session would bring now, the words due and new ones up to a session's share; the Study badge, the home strip, Progress and each collection's tile all show it. "New" means never studied; "known" means established (FSRS stability of 21 days or more, the usual "mature" line), so a word answered once is "learning", however it went. A word is due by study day, not by the hour, and every count on screen is redrawn together when one comes due. A switch in the bottom bar adds each collection's own count and strength bar to its tile or row. A collection's list shows each word's strength: a bar filled by how established it is (review.ts `memoryStrength`: its FSRS stability, full at the 21 days of "known", times today's chance of recall), so a word just got wrong shows low rather than full; the tooltip says how long the memory holds and the recall now. It can show only struggling words. The review log is kept per device and synced.
- **Study mode:** Tap Study in a collection for a deck of the cards that are due. Tap (or Space) to reveal the pinyin, then the meaning; swipe up (↑) if you knew it, down (↓) to see it again. Taps and swipes work anywhere on the page, not only on the card; a swipe has resistance, so a short drag springs back and only a clear swipe or flick answers. **Autoplay** (the round play button beside Options, Flashcards only) runs the cards by themselves: the pinyin after 3 s, the meaning after 3 more, then the next card, with a ring filling over each step. Watching records nothing: a card that goes by unanswered comes round once more at the end, and only a swipe (or ↑/↓) answers, after which autoplay carries on. A tap shows the next step at once and restarts the ring. How you answered sets the grade: knowing it at once without revealing anything counts as easy (at a word's first sight only; on a review it is good), a long think (10 s or more) before the first tap as hard, anything else as good. Spaced repetition (FSRS) decides when each word comes back, in days: the shortest interval is a day, a word is due on its study day at any hour, and a study day runs from 04:00 to 04:00 (so a late session is one day). Only a word's first answer of the study day moves its schedule; answering it again that day (a retry, Study all again, the quiz after flashcards) is practice, counted in the day's answers but not in its memory. The review state is kept per word, so backups keep it. **Hear it** (or S) says the word with the device's Chinese voice, in study and on every card.
- **Sounds:** Study plays a soft, short sound for each answer (Options → Sounds).
- **Splash:** while the app opens, its icon and name on the theme's page colour; it fades out once the first screen is drawn (and never takes a tap).
- **Study is a page:** it slides in over the collection, the whole screen with the bars, and back out, and the collection waits under it scrolled where it was. It has its own address (`#collection=Greetings&study=quiz`; Quiz all: `#all&study=quiz`), so Back leaves it, Forward or a reload brings it back, and switching Cards / Quiz changes the address in place. ✕ and Escape go up to the collection.
- **Study's header:** Options at the left, Cards / Quiz in the middle, ✕ at the right, where every dialog has it.
- **Quiz:** In Study, switch from Cards to Quiz for multiple choice: the meaning of the characters, or their pinyin with the right tones by default; meaning → characters and listening can be switched on in Options. The first time Quiz opens, a sheet asks which kinds to ask (Start keeps the choice; it isn't asked again). Like a study card's "Tap to see the pinyin", the question card says what to do ("Pick the answer below") until an answer takes its place. Answers count toward the review schedule (a right answer as "good", never "easy"); a missed card is asked again at the end of the round. Options also has "Say the word when its pinyin shows", on by default.
- **Quiz, after a wrong answer:** the right answer, now shown, goes on as Next does: tap it (or Next) when ready. The other options are done; only the right one reacts to the pointer.
- **Recorded voice:** where a word has a recording in [audio-cmn](https://github.com/hugolpz/audio-cmn) (8,198 words, one speaker each, so tone changes between syllables come out as spoken), a person says it; otherwise the device's voice does. Words with several readings in the dictionary (上, 东西) are left out, as it isn't known which reading was recorded. Each clip is kept the first time it plays, so it plays offline after. Settings → Voice switches it off.
- **Voice:** Audio uses the browser's speech voices. Safari and iPhone use Apple's voices on the device; Chrome's Google voices and Edge's "Online (Natural)" voices are made on Google's or Microsoft's servers and need internet. Settings → Voice picks one (Mandarin only; Cantonese voices are left out) and the speed; Automatic prefers a mainland voice, the best-sounding first, and skips online voices while offline.
- **Meanings:** a card shows the meanings switched on in its editor, in the order left there, your own among them; switched-off ones leave no trace on the card, and one at least stays on. While a meaning has focus, ↑ and ↓ beside it move it (Alt+↑/↓ from the keyboard): past the end of its column, in the card's margin, so they cover no text, rewrap nothing and leave the checkbox and the pill's buttons where they are; dictionary meanings and your own share one order (meanings.ts `meaningLines`, synced and merged with the card). The meanings not on the card wait, unticked, behind the editor's **…**; ticking one adds it at the end. In the editor, a blank line under the meanings (it opens while you are in them) adds one of your own; a word the dictionary doesn't have gets all its meanings as lines of its own. Closing the editor without a change leaves the card exactly as it was.
- **Editing:** Click a field of a card (its pinyin, a meaning, the note) to edit it where it is; on a touchscreen, press and hold. Only the fields show the hand pointer, and only they start editing; the buttons on a card show it too. The card's buttons float on its lower edge, so nothing below moves; a card without a note gets **+ Note**. The collection's Edit button opens every card and the name at once, saved or cancelled together. Delete asks nothing: the card fades with **Undo delete** over it and goes for good when you leave the collection.
- **Quiz all:** On the home page, a quiz on the words of every collection. A word in several collections is asked once, and an answer counts for every copy.
- **Progress belongs to the word:** What you remember is kept per word (its characters and reading), not per card. Deleting a card keeps it, adding the word again picks it up, and a word in several collections has one progress. Older data is converted when loaded.
- **Edit in place:** Tap a card to edit it where it is; tap a word on it to start typing right there. In the list, the row turns into the editor, column by column, lying over the rows below so nothing moves; Row size scales the whole row.
- **Visual Print Preview:** A dedicated preview mode to simulate physical sheets in-browser.
- **Sync without an account:** **Settings → Sync** keeps your devices the same. Start on one device, then scan its pairing code (or open its link) on the others. (Pairing with a passkey is built but switched off for now.) Each collection travels as one encrypted, signed event through three public [Nostr](https://nostr.com) relays, which store it but can't read it. Every device merges card by card: a card's text comes from the device that edited it last and its study progress from the one that studied it last, so studying on the phone never undoes an edit made on the laptop; deletions are remembered for a year. A device waits for every relay before it publishes, refills a relay that lost data, and corrects its change clock by the web server's time when its own is far off.
- **Persistence:** Your collections are saved in the browser (IndexedDB). If the saved cards can't be opened, the app says so and saves nothing (it never starts over on the starter collections). Changes another window saves while you edit are merged in card by card when you finish, and only what you changed in the editor is written. Use **Settings → Export backup** to keep a copy, since browsers (Safari especially) may clear site data when disk space runs low. Importing a backup merges it card by card: cards changed since keep their changes, and anything deleted since comes back.
- **Offline:** After the first visit, a service worker keeps the app working without a network connection. An update downloads only the files that changed (built files carry a content hash, the dictionary worker included); the previous version's files stay one more version for pages still open on it; on a slow connection the kept app opens after a few seconds.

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
Output: `docs/`. Netlify builds it from source on every push to `main` and serves it at https://chinese-cards.netlify.app/ (`netlify.toml` pins the Bun version). GitHub Pages can still serve the committed `docs/` folder.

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
- `dictionary-worker.ts`, `dictionary-core.ts`, `dictionary.ts`: The dictionary lives in a Web Worker (built as `dictionary-worker.js`), which parses and searches it off the page's main thread; `dictionary-core.ts` is its pure logic (index, search, quiz pools, a card's own entry); `dictionary.ts` is the page's side, holding only the entries it asked for.
- `search-page.ts`: Searching and adding words in the page.
- `bars.ts`: The main and secondary bars, drawn from the app's state; with three panes, the collection's ⋯ menu and the View menu.
- `edit-list.ts`: Edit list with three panes: checkboxes, handles, the selection's bar (Move, Copy, Print, Remove).
- `custom-study.ts`: Custom Study: its dialog, the collections kept, what each choice brings (review.ts `customChoices`).
- `history.ts`: The schedule replayed from every device's answers; the calibration figure.
- `toast.ts`: The note at the bottom with Undo (an addition from the bar's search).
- `sidebar.ts`: The sidebar of the three panes: Home, the collections, Progress, Archive, Settings.
- `list-detail.ts`: List view's rows and the word's card: floating over the list on a wide screen, a page of its own on a phone.
- `meanings.ts`: Reading a card's meanings, which ones it shows, and which wait behind the … chip.
- `hsk.ts`, `hsk-words.ts`: A word's HSK level: only the official one (the HSK 2.0 lists, generated by `scripts/make-hsk-words.ts`). The dictionary's own level is the level of a word's hardest character for words not on the lists (生菜 read as HSK 1); cards, rows, print, the search filter and topics all use the official one, and a word not on the lists shows none.
- `topics.ts`: The topic word lists (generated by `scripts/make-topics.ts`), the Presets of a new collection.
- `new-collection.ts`: New collection: a search above the home page's collections, which become two rows, Existing Collections and Presets; Add New in the main bar.
- `progress.ts`, `reviewlog.ts`: Progress (the page, the home strip, each collection's bar; one rule for words by strength; what there is to study is review.ts `studyOutlook`); the review log (answers per day, per device, synced).
- `sounds.ts`: Study's answer sounds (Web Audio).
- `viewport.ts`: Which layout a screen gets (phone, short, wide) and whether the on-screen keyboard is open.
- `collections.ts`: Creating, renaming, archiving, restoring and deleting collections.
- `print.ts`, `print-fit.ts`: Print layout, choosing cards to print, PDF; fitting long text on the card backs.
- `appearance.ts`: Themes, hanzi style, texture, text sizes, the Settings previews.
- `dialogs.ts`, `transitions.ts`: Dialogs and history; page and card animations.
- `quiz.ts`, `pinyin.ts`, `study-prefs.ts`: The quiz, pinyin tones (for its wrong answers), and study settings.
- `memory.ts`: Study progress per word: stored and synced in 16 parts, merged per word (the later study wins).
- `pending-delete.ts`: Cards waiting to be deleted, and `inUse`, the one test for whether a card counts.
- `repair.ts`: Repairs cards that received another card's edits (a bug fixed in PR #34).
- `voice.ts`: Speech: choosing a Mandarin voice, speed, and Settings → Voice.
- `say-target.ts`: what says a word on a click, and lights while it plays.
- `audio.ts`, `audio-cmn.ts`, `audio-words.ts`: Saying a word: its audio-cmn recording where there is one (fetched from jsDelivr at a pinned commit, kept by the service worker), else the device's voice; `audio-words.ts` lists the recorded words (generated by `scripts/make-audio-words.ts`).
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
- `docs/`: The built site (generated, do not edit).
- `ROADMAP.md`: Prioritized list of future features and improvements.

## Design rules

- **What animates in animates out.** A dialog scales and fades out as it scaled and faded in, at its final size from the first frame (its size animates only for a change while it is open), an editor slides shut as it slid open (whatever ends it), a held card eases back. Nothing just appears or disappears: what a card has but its editor doesn't (Hear it, the hidden mark) stays in the markup and fades with the editor. A CSS transition goes on the element's base rule, not only on the state it enters, or leaving the state snaps. Exceptions are one-shot feedback, like the shake of a wrong quiz answer.
- **View and edit are the same elements.** Card fields become editable in place (no form controls), so nothing moves when editing starts in any browser. A check measures every text line before and after.
- **Colours are tokens.** Raw colours appear only in token definitions; a test fails otherwise.
- **Only fields look clickable.** The hand pointer shows over what a click acts on: a card's fields and its buttons, not the card around them.
- **Move with transform and opacity.** Anything that follows a finger, like a study card being swiped, changes only those two each frame, which the GPU does without repainting; colours fade in as layers rather than recolouring the element. Pointer moves are drawn once per frame.
- **Phones keep their layout while typing.** The on-screen keyboard shrinks what is visible, not the screen; the layout is chosen from the height before it opened (viewport.ts), and the app fits the visible part so the bar stays above the keyboard.
- **Safe areas on every edge.** The app is a frame fixed to the screen (not `100vh`, which iOS can measure wrong at launch). The top bar pads the status bar, the bottom one the home indicator, both the notch in landscape, and full-screen sheets do the same. A bar is its band plus its safe area (min-height adds the two), so its buttons are centred in the band; counted inside it, an iPad's bottom bar centred them above the middle.
- **One way back, in one place.** Every page below the home page has one way back, named for where it goes: top left on a computer, first in the bottom bar on a phone. The system Back does the same, and a mode with a history entry (editing, searching) ends on Back without leaving the page.
- **Navigation is a hierarchy.** Home, then a collection, Progress or Archive under it. The way back goes up: Back itself when the page below is the parent (dialogs.ts goUp), so the history is the hierarchy, going in and out adds nothing to it, and the system Back does exactly what the on-screen one does; a page opened by a link goes up to Home in its own place. The motion shows the move: pages below Home slide in from the right over it and back out; a collection too, or, with Settings → Opening a collection → Grow from card, it grows out of its card and shrinks back into it, its name gliding to the title. Study, Settings and Print are sheets over a page, not levels.
- **Updates arrive.** The app asks for a new version on launch, when shown again, when back online and every half hour (update.ts; the browser's own check is rare, and never while an installed app stays open), and says when one has arrived, with Reload. The service worker tells an open page when it had to serve the kept copy and the network then brought a different one. Settings → Backup names the version and checks on request.
- **A mode keeps its layout.** Entering a mode changes what controls say and do, not where they are: the top bar keeps its slots (Collections ↔ Cancel on the left, Edit ↔ Done at the right end), a button holds both of its labels so it is as wide as the wider one, and the collection's name is the same box shown and being edited (never redrawn while it is edited, so what was typed stays).
- **Bars crossfade, live buttons never animate.** When a bar's buttons change, a copy of the old ones, on the bar's own paper, fades out over the new ones (bars.ts `swapContent`). The new ones are never animated themselves: Chrome's hit-testing of a group under an opacity animation went stale when the group was redrawn mid-fade, and its buttons stopped taking clicks for good. Contents are compared as the browser writes them, so a redraw that changes nothing replaces nothing (a button replaced mid-click never acts). Editing marks (underlines, checkboxes) fade in and out with the editor; nothing unrolls.
- **Elevation is state.** Cards and tiles are paper: no border, a soft layered shadow at rest (`--el-rest`), a step higher under the pointer (`--el-raise`, shadow only, no lift), highest while being edited, with the focus ring (`--el-over`, also the pill and the ⋯ menu). Dark themes cast black, stronger.
- **One edge for every filled button.** Study (gold), primary (teal), Add (light teal), secondary and the study answers share one 1px edge: the fill 16% toward the text colour, an inset shadow so the focus ring (the outline) is never taken.
- **One base per kind of control.** Every text field and menu is a `.field` (height from `--control-h`, 16 px text so iOS doesn't zoom, focus on the box); every segmented control slides when it doesn't fit; full-width bands reach the screen's edges through the page's gutter tokens (`--gutter-l/r`).
- **One page column.** Every view's content is at most `--page-max` wide; cards are `--grid-gap` apart both ways, and a list's edges are the cards'. List rows take their layout from their table's width (a container query), not the screen's, so a narrow table anywhere lines up the same way.
- **One thumb bar on phones.** The main bar, study's answers and the quiz's buttons are one `.thumb-bar`: equal buttons, 52px tall, at the bottom, clear of the home indicator.
- **One reading of a card's meanings.** Everything that shows meanings reads them through `meanings.ts` (`cardMeanings`, `cardMainMeanings`), so a quiz prompt or study card shows what the card shows, never a note like "Kangxi radical 1".
- **Nothing an editor holds is under its pill.** A row's editor holds its pill inside, below its last field; a card's pill rides up the card while the card's foot is off screen, and the field being typed in (and the "Add a meaning" line) is scrolled clear of it, whether it is under the pill or below it, and again when the keyboard finishes opening. The pill's buttons take no focus, so one tap saves with the keyboard up.
- **A gesture acts once.** The touch that holds a card open ends with no effect: its release would land on the editor that just appeared under the finger (a meaning's tick box), so it is cancelled (app.ts `setupHoldToEdit`).
- **Nothing shut takes room.** A collapsed part of the editor (the meanings switched off, the "Add a meaning" line) is zero high, padding, borders and decoration included, and its buttons (↑ ↓ ↺) sit on a line without adding to its height; a check enters edit on a card with a meaning off and one changed and measures every card.
- **Content stays under the chrome.** The cards' grid is a stacking context of its own below the bars, and during a card transition a card moves as a layer of its own only when it is wholly inside the page (transitions.ts `markCut`): a transition's layers are drawn above everything, unclipped, so a card half under a bar showed over it whole in browsers that don't honour the bars' layer order. A cut card fades with the page instead. A bar's fading old buttons never take a click.
- **Heavy work off the main thread.** The 9 MB dictionary is parsed and searched in a worker; the page asks it for what it shows (a collection's words, search results, quiz pools), so loading it never stalls taps or swipes. A check fails if a fresh page has a long task over 300 ms.
- **No page transition under a dialog.** A View Transition snapshots the whole page, dialogs included; none starts while a dialog fades or is open (transitions.ts).

## Credits and licenses

- Dictionary data comes from [chinese-lexicon](https://github.com/peterolson/chinese-lexicon) by Peter Olson (ISC license), which includes:
  - definitions from [CC-CEDICT](https://cc-cedict.org/wiki/), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The built site in `docs/` contains this data; it is redistributed under the same license.
  - word frequencies from [SUBTLEX-CH](https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexch/overview.htm)
  - pronunciation frequencies from the [Unicode Unihan database](https://unicode.org/charts/unihan.html)
- Spaced repetition: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT). The scheduling rules and the Chinese-voice check are adapted from [chinese-learning-app](https://github.com/MentalGear/chinese-learning-app).
- Sync: [nostr-tools](https://github.com/nbd-wtf/nostr-tools) (Unlicense) signs events; [uqr](https://github.com/unjs/uqr) (MIT) draws the pairing code and [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) reads it from the camera.
- Recordings: [audio-cmn](https://github.com/hugolpz/audio-cmn) (hugolpz), words recorded by Yue Tan, licensed CC BY-SA as stated in its README; played from [jsDelivr](https://www.jsdelivr.com/), pinned to one commit.
- Fonts: Playfair Display, Source Sans 3 and Noto Sans SC via Google Fonts (SIL Open Font License).
