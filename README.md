# Chinese Flashcards Printing App

## Corrections needed:
search modal:
- title: place 'Add Card' and close button into a first row, below search and hsk toggle
- if item already in collection: change bg color and show - instead of plus as icon
- animation when an item is added to collection.
- search results should be ordered by highest frequency and smallest amount of characters
- some results are missing like normal "water" one symbol - why is that ?
- search: place scrolling position to top once results are available
- if hsk toggle is changed, and search has input, it should filter on that search
- if search input is set, show a banner before the results: "n Search Results found ..." 

- Show modal to confirm deleting cards from collections
- Place "Add Card" btn next to Print Selection


css
- search bar background and hsk toggle should also be themed, instead of white
- cards should fill rows

------

A web-based application for browsing HSK-leveled dictionary entries, selecting them for study, and printing them as professional-grade A6 flashcards on A4 paper.

## Features

- **A6 Dimensions:** All cards are exactly 105mm x 148.5mm (1/4 A4).
- **Mirrored Duplex Printing:** "Double-Sided" mode automatically mirrors the back-sheet layout for perfect front-to-back alignment on duplex printers.
- **Antique Aesthetic:** A beautiful parchment-style UI with coffee-brown accents.
- **Search & Filter:** Find words by HSK level or search by character, Pinyin, and English.
- **Usage Examples:** Compounds and usage examples included on the back of each card.
- **Visual Print Preview:** A dedicated preview mode to simulate physical sheets in-browser.
- **Persistence:** Your selected flashcards are saved to `localStorage`.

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
