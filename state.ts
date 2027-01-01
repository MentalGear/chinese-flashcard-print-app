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
    currentView: "start" as "start" | "collection" | "archive" | "progress" | "custom" | "allcards",
    // The page being shown, set as soon as showView is called: its change
    // waits inside a transition, and currentView changes only then.
    nextView: "start" as "start" | "collection" | "archive" | "progress" | "custom" | "allcards",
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
    studying: false, // Study (study.ts) covers the page it was opened from
    creating: false, // New collection (new-collection.ts): the home page with its search
    /** Every card of the collection and its name are being edited. */
    editingCollection: false,
    /** Cards or list, on every page. */
    collectionListView: false,
    /** The collection page is the search for words to add (search-page.ts). */
    searching: false,
    /** The search's own Cards/List choice, or null for the collection's. On
     *  a phone the search starts as rows (about 7 a screen instead of one
     *  card); the switch changes it for this search only (listShown). */
    searchView: null as "card" | "list" | null,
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

/** Whether the cards area shows rows: the search's own choice while
 *  searching, else the saved Cards/List choice. */
export const listShown = () => (app.searching && app.searchView ? app.searchView === "list" : app.collectionListView)

/** An archived collection open on its own page: shown as it is, to read,
 *  study and print, never edited (Restore brings it back to edit). */
export const viewingArchived = () =>
    !!app.currentCollection && !Object.hasOwn(app.collections, app.currentCollection) && Object.hasOwn(app.archivedCollections, app.currentCollection)
/** The open collection: an active one, or an archived one being read. */
export const currentColl = (): Collection | undefined =>
    !app.currentCollection ? undefined : Object.hasOwn(app.collections, app.currentCollection) ? app.collections[app.currentCollection] : viewingArchived() ? app.archivedCollections[app.currentCollection] : undefined
/** The collection page can't be edited: an archived collection is open. */
export const readOnly = () => app.currentView === "collection" && viewingArchived()

export function getMyCards(): any[] {
    return currentColl()?.cards || []
}
