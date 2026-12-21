# Chinese Cards
[] add quiz mode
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
- **Visual Print Preview:** A dedicated preview mode to simulate physical sheets in-browser.
- **Persistence:** Your collections are saved in the browser (IndexedDB). Use **Settings → Export backup** to keep a copy, since browsers (Safari especially) may clear site data when disk space runs low.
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
Builds into `dist/test/`, serves it under a sub-path like GitHub Pages, and runs the browser tests in `tests/` with Chromium (install it once with `bunx playwright install chromium`, or point `CHROME_PATH` at an installed Chrome). They cover saving and loading, offline use, backup export and import, and the fixes from the code review (names with quotes, damaged backups, same-name collections, the Back button after dialogs, keyboard access).

#### Standalone HTML (Experimental)
To build the entire application into a **single standalone HTML file** (with all JS/CSS inlined), use Bun's experimental standalone feature (requires Bun Canary):

```bash
bun build index.html --outfile dist/standalone.html
```
This produces a single portable file that works without a server or additional asset files.

## Project Structure

- `index.html`: The main entry point and UI structure.
- `app.ts`: Core application logic, including state management and layout generation.
- `storage.ts`: Saving and loading collections (IndexedDB), backup export/import.
- `sw.js`: Service worker source (the build fills in the file list).
- `scripts/build.ts`, `scripts/dev.ts`, `scripts/test.ts`: Build, development server and test runner.
- `tests/`: Browser tests.
- `types.d.ts`: Types for the dictionary package and the functions `index.html` calls.
- `docs/`: Built site for GitHub Pages (generated, do not edit).
- `ROADMAP.md`: Prioritized list of future features and improvements.

## Credits and licenses

- Dictionary data comes from [chinese-lexicon](https://github.com/peterolson/chinese-lexicon) by Peter Olson (ISC license), which includes:
  - definitions from [CC-CEDICT](https://cc-cedict.org/wiki/), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The built site in `docs/` contains this data; it is redistributed under the same license.
  - word frequencies from [SUBTLEX-CH](https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexch/overview.htm)
  - pronunciation frequencies from the [Unicode Unihan database](https://unicode.org/charts/unihan.html)
- Fonts: Playfair Display, Source Sans 3 and Noto Sans SC via Google Fonts (SIL Open Font License).
