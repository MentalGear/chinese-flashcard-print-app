# Design boards

Snapshots of the design canvas the app is built from. The live canvas, which has every
variant that was tried, is a Claude artifact:
https://claude.ai/artifact/HT2Xyswv7DifQD1HVBzAjc (the "Version 2" page is the one to build).

Each board is kept twice:

- `*.html`: a standalone page with inline styles. Open it in a browser at the board's size.
  It loads Source Sans 3 and Noto Sans SC from Google Fonts.
- `*.png`: a render of that page at 1×, for reading on GitHub and in reviews.

## v2: the main line

| Board | What it shows |
|---|---|
| `V2Desktop` | Collections, words and the card. The card floats over the list, and the list never moves. The chosen row and collection use the light wash with dark text. |
| `V2DesktopUndo` | A word removed: Undo sits over its row. |
| `V2DesktopSearch` | Searching in the bar: "In this list" and "Add from the dictionary", with HSK filters. The card previews the highlighted dictionary word. |
| `V2DesktopEmpty` | A collection with no words. |
| `V2DesktopEdit` | Edit mode: the name is a field, rows get checkboxes and a drag handle, and a selection bar holds the bulk actions. |
| `V2DesktopMore` | The ⋯ menu open: actions on the whole collection. |
| `V2DesktopDark` | Dark theme. |
| `V2Tablet` | Tablet: collections behind the button, the same floating card. |
| `V2PhoneCollections`, `V2PhoneWords`, `V2PhoneCard` | Phone: one pane at a time. Words show memory under each; the card has Edit word and Remove from list at the bottom. |

Decisions behind these boards are in [`CHATLOG.md`](CHATLOG.md).
