# Design

`canvas/` is the Claude Design canvas this app's recent screens were worked
out in, exported as files: `canvas.json` (its pages, boards and notes) and
one `.dc.html` file per artboard.

They are static HTML mockups with inline styles, not app code: nothing here
is imported, bundled, tested or deployed (the build starts from
`index.html`, the token tests read only `index.html`, and `tsconfig.json`
leaves this folder out). The artboards load a `support.js` from the design
tool that is not included, so opened on their own they show their markup
without the tool's frame. Their raw colours and pixel sizes are the
mockups'; the app's own styles use its tokens.

## Approved

What the app builds from:

- `Approved.dc.html`, `ApprovedTablet.dc.html`, `ApprovedPhone.dc.html`: the
  home page's Today card, at desktop, tablet and phone widths.
- `ApprovedDoneCards.dc.html`, `ApprovedDoneQuiz.dc.html`: the end of a
  Flashcards session and of a quiz round.
- `MeasureWord.dc.html`: the card "Meaning in the table too, larger text",
  the card's data rows (`card-rows.ts`).
- `WeeklyGoal-2.dc.html`: the weekly goal, simpler, in its five states
  (`weekly-goal.ts`).

Every other artboard is an exploration that led to these.
