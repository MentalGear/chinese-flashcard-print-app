// Which layout a screen gets (index.html :root[data-vp]), and whether the
// on-screen keyboard is open. Pure, so tests can check them without a page.

export const VIEWPORT_SHORT_PX = 520
export const VIEWPORT_NARROW_PX = 600

/** Wide enough for the three panes: collections, words, and the card over them. */
export const VIEWPORT_PANES_PX = 1100
/** A tablet: the sidebar too, but no room for it and the open card at
 *  once. Between this and VIEWPORT_PANES_PX the sidebar slides away while
 *  the card is open (index.html, PANES: :root[data-tuck]). */
export const VIEWPORT_TABLET_PX = 768
export const panesFit = (w: number, h: number) => h >= VIEWPORT_SHORT_PX && w >= VIEWPORT_TABLET_PX
/** The sidebar gives way to the open card (a tablet's width). */
export const sidebarTucks = (w: number, h: number) => panesFit(w, h) && w < VIEWPORT_PANES_PX

export const viewportClass = (w: number, h: number) => (h < VIEWPORT_SHORT_PX ? "short" : w < VIEWPORT_NARROW_PX ? "narrow" : "wide")

/** The keyboard is open when a text field has focus and the visible part is
 *  well short of what was visible before typing began. Typing then keeps the
 *  screen's class: a phone's keyboard took its height below "short", which
 *  turned it into the landscape layout (bar on top, field squeezed to its
 *  icon). The reference is measured, not the page's height: on Android
 *  (interactive-widget=resizes-content) the page shrinks with the keyboard,
 *  so measured against the page the keyboard never looked open. */
export const keyboardOpen = (typing: boolean, visibleH: number, restH: number) => typing && restH > 0 && restH - visibleH > 80
