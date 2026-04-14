# Chinese Cards

A web-based application for browsing HSK-leveled dictionary entries, selecting them for study, and printing them as professional-grade A6 cards on A4 paper.


# add some later point
[] add a8 printing, needs new layout: defintions needs to flow in one line, separated by a bullet point. if Personal note, we need to reserve the last x px height of the card back to allow for the personal note. Maybe just overlay it with some max-height and a fade on top, so that the overlying exceeding definitions fade out.
[] convert to sveltekit adapter static and VITE PWA
    - svelte 5 runes
    - use shadcn svelte (preinstall all)
    - import from 'chinese-learning-app'
      - the database build and esm dictionary under /packages
      - quiz interface
      - HSK downloader from this

## Features

- **A6 Dimensions:** All cards are exactly 105mm x 148.5mm (1/4 A4).
- **Mirrored Duplex Printing:** "Double-Sided" mode automatically mirrors the back-sheet layout for perfect front-to-back alignment on duplex printers.
- **Antique Aesthetic:** A beautiful parchment-style UI with coffee-brown accents.
- **Search & Filter:** Find words by HSK level or search by character, Pinyin, and English.
- **Visual Print Preview:** A dedicated preview mode to simulate physical sheets in-browser.
- **Persistence:** Your selected cards are saved to `localStorage`.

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

### Building

#### Main Bundle
Bundle and minify the TypeScript source code:

```bash
bun run build
```
Output: `dist/app.js`

#### Static Site
Bundle the HTML file along with its dependencies (JS/CSS/Assets) into a single folder:

```bash
bun run build:static
```
Output: `dist/static/` (contains `index.html` and bundled assets).

#### Standalone HTML (Experimental)
To build the entire application into a **single standalone HTML file** (with all JS/CSS inlined), use Bun's experimental standalone feature (requires Bun Canary):

```bash
bun build index.html --outfile dist/standalone.html
```
This produces a single portable file that works without a server or additional asset files.

## Project Structure

- `index.html`: The main entry point and UI structure.
- `app.ts`: Core application logic, including state management and layout generation.
- `dist/app.js`: The bundled JavaScript output (not to be edited directly).
- `ROADMAP.md`: Prioritized list of future features and improvements.
