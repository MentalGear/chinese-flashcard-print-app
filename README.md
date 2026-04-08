# Chinese Flashcards Printing App

To Fix:
- 'add card' modal should clear its search input on close
- collection cards edit/delete should have some proper modals like cards
- card definition displays are not coherent: in the search / add card modal the symbol 'Shuǐ' shows 'water', when that is added it displays on the card 'English surname Shui'
- card definitions should show a [...] if there are more definitions available

Print Layout:
- card background should be transparent (no color to print)
- the layout is inconsistent based on how many cards there are: if there 5, not all backsides are display, if there is only 1, the second page with the backside has it on the wrong side

----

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
