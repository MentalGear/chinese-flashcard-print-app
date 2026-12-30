# Design chat log: the three-pane redesign (Version 2)

The design was worked out in one long Claude chat:
https://claude.ai/chat/3234bebb-2e67-3a54-96ba-21ed2be34026 (private to the owner).

This file keeps what was asked and what was decided, so the reasons stay next to the code.
It is not the full transcript: the chat runs to about 600 turns, most of them tool calls,
and the earlier sessions (storage, sync, study, quiz, print and so on) are recorded in the
PRs they produced. The owner's messages below are from the design sessions, in order,
lightly trimmed. Messages that were comments on a board say so.

## Decisions

**Layout**
- Three panes on desktop: collections, words, and the card.
- The card is a true overlay (Overlay 8). It floats at the right with a 12px margin and covers the end of the list. The list never moves or narrows.
- The first row's top lines up with the card's top.
- The active sidebar item points into the list with an arrow (Arrow 1).
- List columns follow Fit A: Word, Pinyin over level, Meaning, Memory. The view and sort button sits at the end of the column header.
- The top bar stays as on the main board. A global Mac-style bar and a bottom bar were explored and kept as references only.
- Tablet: collections sit behind a button, with the same floating card.
- Phone: one pane at a time. Each word shows its memory under it. On the card, Edit word and Remove from list sit at the bottom.

**Highlight**
- The selected row and collection use the light wash (22% teal on paper) with dark text.
- Later, Settings gets an intensity slider: a light wash from 12% to about 60%, capped where dark text keeps ≥4.5:1 contrast, with Solid as the last stop. It also gets an accent colour choice.

**States**
- Removing a word puts Undo over that word's row.
- Search in the bar shows two groups: "In this list", where an on-list word gets a teal "On list" chip with a check, and "Add from the dictionary", with HSK 1–6 filters. The card previews the highlighted dictionary word with "Add to <collection>".
- An empty collection offers "Find or add a word" and an example collection.
- Edit mode:
  - The collection name becomes a field, and Done replaces the other bar buttons.
  - Rows get a checkbox in front and a drag handle at the end; the header checkbox selects all.
  - The selection bar reads "n selected · Move to… · Copy to… · Print · Remove from list · ✕".
- The ⋯ menu holds actions on the whole collection: Print or save as PDF, Export, Duplicate, then Archive and Delete.

**Study (after the redesign)**
- "Study" becomes "Learn", with a bigger mode toggle.
- Taps and swipes work anywhere on the page.
- Swipes get enough resistance.
- Autoplay can be shown with a subtle timer; the button-ring timer and step-by-step reveal were preferred.
- Spaced repetition:
  - FSRS-6 with a fixed daily goal, and weekly streaks met by reaching the goal on 4 days.
  - Directions open per word once the previous one is stable (≥21 days), in the order read → listen → speak.
  - Which directions to practise is the user's choice, asked as a goal. The default is reading and listening. Speaking is opt-in because it is self-graded, and each extra direction costs new words per year.
- Match, a Mahjong-style pairing game, is backlogged in `ROADMAP.md`. About 15% of its pairs are look-alikes.

## Messages, in order

- "very good, a much bettr design now. Let's also consider how the view transitions work and change across viewport sizes."
- "The player needs an allocation of a daily challenge quantity … displayed as an archivement. Plus, we need to check if the spaced repetition algo works correctly and optimally. … Give them to a fable sub-agent to come up with the ideal design."
- "for chinese the question is: whether to have relations between pinyin -> hanzi -> meanings … how to weigh this."
- "rename Study -> "Cards" to "Learn" and maybe make the toggle more obvious / bigger. Also Flashcards (Learn mode) should have as option which to show first and in what order … by default all should be mixed."
- "for the open questions, deconstruct them and see if the recommendations hold or if there are better structural answers"
- Comment: "an A/b artefact only of this screen, and with a overlay Dev control to change the highlight color ? Also the sidebar active state should also change accordingly."
- Comment: "remember that desktop version also needs to be coherently update"
- "the print btn we can fold in a submenu or so as its not so relevant anymore"
- "A/B test: lets go with a A-E-F, actually a slider in the app settings for the intensity, default to light wash / we should also add the accent color selection from the a/b to the app's settings"
- "Arrow: I actually meant a reverse arrow from the background container of the next view … Flashcard adjustments: swipes/taps on the full page … timer mode … swiping flashcards must have enough resistance"
- "omit the arrow here in the original, but duplicate the screen and do some arrow variations"
- Comment: "filter btn and edge fade seems somewhat off … What are the best constructions?"
- Comment: "we need to keep the option to scroll, but indicate it differently than the fade"
- "what do you think about a Mahjong version for learning … Evaluate"
- Comment: "a version where we treat the detail side panel as overlaying", then full-height and full-viewport versions, and the card's buttons on the card.
- "I concur with your Mahjong suggestion, but I would take just about 15% or so of confusable symbols."
- "doesnt look like mahjong" / "also kep the old version"
- "copy those over as image composites in an a/b interface for me to chose"
- Comment: "assume a Mac OS single global menu bar, depending on what view or item is focused"
- "find or add should not be always visible. also a new vesion that is more like the macos bar, left aligned, and i think the btn shape/fill shuld be always same."
- "what if there would be a buttom bar, or all the acton items are only visible when the focus is in that view"
- "let's favorite the last bottom bar version as the best of the variation batch of this category."
- Comment: "I think we will go with this version. Can you fold it back into the main artboards?" (Overlay 8)
- "can we align the first list item y and the card y tops?"
- Comment: "lets use the arrow of this version for the left sidebar in our main artboards" (Arrow 1)
- Comment: "based on this filter bar approach, change the main artboards" (Fit A)
- "1 overlay / 2 keep top as in main / 3 ok / 4 undo overlay appears over item / 5 ok / Let's do a new version number … duplicate our main line to a new page, make the adjustments and add the not drawn yet artboards"
- "'on list' label must be stronger."
- "also show me the edit mode of the collection as artwork incl checkmarks in front of items"
- "maybe a container items is also placed where archive item is, and general print can be folded with archive in that submenu" → tried, then: "no, undo change on selection bar. we keep print in the ellipsis menu. add an artboard with the open … menu"
- "is it now time to build? (dont deploy to production without my approval)"
- "go ahead with all phases … whats the best by construction answer [on directions]? or should it be a user choice?"
- "also add our artboards to the repo" / "and this chatlog"
