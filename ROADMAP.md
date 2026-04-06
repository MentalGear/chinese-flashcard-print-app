# Chinese Flashcards - Future Roadmap

This document outlines the planned improvements for the Chinese Flashcards printing application, prioritized by impact on usability, learning outcomes, and physical print quality.

---

### 🔴 High Priority (P0) — Immediate Usability & Core Value
*Fundamental features that solve the most common user frustrations.*

1.  **🔍 Search Bar (by Pinyin/English):** Currently, users can only browse by HSK level. A search bar is essential for finding specific words quickly without scrolling through hundreds of entries.
2.  **✍️ Custom Card Creator:** Allows users (especially teachers) to create cards for words not found in the HSK dictionary, making the app viable for specific textbook lessons.
3.  **🧹 Batch Actions ("Clear All" / "Add All HSK"):** Essential for list management. "Clear All" is needed to start new sets, and "Add All" allows for rapid creation of level-specific print packs.
4.  **✂️ Crop Marks:** Adds subtle corner guides or dashed lines on print sheets. This is critical for ensuring that manual paper trimmers produce perfectly sized 105mm x 148.5mm cards.

---

### 🟡 Medium Priority (P1) — Advanced Learning & Portability
*Features that transform the app from a simple list into a comprehensive study tool.*

5.  **📖 Example Sentences:** Context is vital for learning. Adding a "Context" section on the back of the card with an example sentence significantly increases retention.
6.  **🀄 Traditional Character Toggle:** Expands the user base to students studying in Taiwan or Hong Kong by allowing a one-click switch from Simplified to Traditional characters.
7.  **🔊 Pronunciation (TTS):** Integration with the browser’s Speech Synthesis API to hear the word's tones, reinforcing the Pinyin printed on the back.
8.  **📥 Export/Import (JSON):** Allows teachers to "Save" a specific vocabulary set as a file and share it with students, who can then import it into their own browser.

---

### 🟢 Low Priority (P2) — Polish & Specific Edge Cases
*Quality-of-life improvements and specialized printing needs.*

9.  **🖼️ Visual Print Preview:** A dedicated UI toggle to see the 2x2 grid layout on the screen *before* triggering the browser's print dialog, reducing "print anxiety."
10. **📑 Multi-Size Presets:** Flexibility for users who prefer smaller A7 cards (8 per page) or Business Card sizes (10 per page) for more portability.
11. **🖨️ Margin Calibration:** A slider to adjust the "safe zone" for printers with large unprintable margins, preventing cards near the edge from being cut off.
12. **🌀 Loading States:** Implementing skeleton loaders or progress bars for the dictionary, ensuring the app feels responsive even when processing the large `allEntries` dataset.
