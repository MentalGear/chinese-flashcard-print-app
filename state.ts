// The app's shared, changing state: one object, so every module reads and
// writes the same values (an imported `let` can't be reassigned elsewhere).
// Preferences that only one module uses stay in that module.
import type { Collection } from "./storage.ts"
import type { PrintSize } from "./prefs.ts"

export const app = {
    collections: Object.create(null) as Record<string, Collection>,
    archivedCollections: Object.create(null) as Record<string, Collection>,
    /** Deleted collection id -> when (see changes.ts). */
    removedCollections: {} as Record<string, number>,
    /** Name of the open collection, or "" on the start and archive pages. */
    currentCollection: "",
    currentView: "start" as "start" | "collection" | "archive" | "progress",
    searchTerm: "",
    currentFilterHsk: "all" as number | "all",
    /** Card being edited in place, if any. */
    editingCardId: null as string | null,
    /** The editor's extra parts (note, actions) are open. Part of the state,
     *  not only a class on the page, so a redraw while editing draws the
     *  editor as it was instead of half of it. */
    editorOpen: false,
    /** Study progress per word (memory.ts). */
    memory: Object.create(null) as import("./memory.ts").Memory,
    /** What Study and Quiz draw from: the open collection, or every one. */
    studyScope: "collection" as "collection" | "all",
    /** Every card of the collection and its name are being edited. */
    editingCollection: false,
    /** Cards or list, on every page. */
    collectionListView: false,
    showHiddenCards: false,
    /** The collection page is the search for words to add (search-page.ts). */
    searching: false,
    /** Ids of the cards added during this search (Undo, and Done's count). */
    searchAdded: new Set<string>(),
    /** Showing only the words you struggle with (review.ts isStruggling). */
    showStruggling: false,
    /** Choosing cards to print: the ids picked. */
    printSelectionMode: false,
    selectedForPrint: new Set<string>(),
    includeNotesInPrint: true,
    showCutLines: false,
    pdfDownloadMode: false,
    printSize: "a6" as PrintSize,
    printOrientation: "portrait" as "portrait" | "landscape",
}

export function getMyCards(): any[] {
    return app.currentCollection ? app.collections[app.currentCollection]?.cards || [] : []
}
