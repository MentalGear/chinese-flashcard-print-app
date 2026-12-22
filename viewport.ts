// Which layout a screen gets (index.html :root[data-vp]), and whether the
// on-screen keyboard is open. Pure, so tests can check them without a page.

export const VIEWPORT_SHORT_PX = 520
export const VIEWPORT_NARROW_PX = 600

export const viewportClass = (w: number, h: number) => (h < VIEWPORT_SHORT_PX ? "short" : w < VIEWPORT_NARROW_PX ? "narrow" : "wide")

/** The keyboard is open when a text field has focus and the visible part is
 *  well short of the page. Typing then keeps the screen's class: a phone's
 *  keyboard took its height below "short", which turned it into the landscape
 *  layout (bar on top, field squeezed to its icon). */
export const keyboardOpen = (typing: boolean, visibleH: number, pageH: number) => typing && pageH - visibleH > 80
