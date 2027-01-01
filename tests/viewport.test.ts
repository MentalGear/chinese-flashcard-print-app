import { expect, test } from "bun:test"



const g = globalThis as any
g.window ??= g
g.__appearance ??= new Proxy({}, { get: (_t, k) => (typeof k === "string" ? `test-${k}` : undefined) })
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { viewportClass, keyboardOpen } = await import("../viewport.ts")

test("a phone stays a phone while its keyboard is open", () => {
    // iPhone portrait: 390 × 750 visible, about 400 once the keyboard is up.
    expect(viewportClass(390, 750)).toBe("narrow")
    expect(keyboardOpen(true, 400, 750)).toBe(true)
    // the class is taken from the height before the keyboard opened
    expect(viewportClass(390, Math.max(400, 750))).toBe("narrow")
    // without that, the keyboard alone made it the landscape layout
    expect(viewportClass(390, 400)).toBe("short")
})

test("the keyboard is open only while typing, and only when it takes room", () => {
    expect(keyboardOpen(false, 400, 750)).toBe(false) // pinch-zoom, not typing
    expect(keyboardOpen(true, 740, 750)).toBe(false) // a hardware keyboard
    // a phone turned sideways is short without any keyboard
    expect(viewportClass(844, 390)).toBe("short")
})

test("Android: the page shrinks with the keyboard, and it still counts as open", () => {
    // resizes-content: visible and page heights are both 400 with the keyboard
    // up; the reference is what was visible before typing (750).
    expect(keyboardOpen(true, 400, 750)).toBe(true)
    // nothing measured yet: not assumed open
    expect(keyboardOpen(true, 400, 0)).toBe(false)
})

test("the sidebar from a tablet's width up; below three panes' width it gives way to the card", async () => {
    const { panesFit, sidebarTucks } = await import("../viewport.ts")
    expect(panesFit(390, 844)).toBe(false) // a phone
    expect(panesFit(700, 900)).toBe(false) // a small tablet keeps the bars
    expect(panesFit(900, 700)).toBe(true)
    expect(sidebarTucks(900, 700)).toBe(true)
    expect(sidebarTucks(1024, 768)).toBe(true)
    expect(panesFit(1440, 900) && !sidebarTucks(1440, 900)).toBe(true) // three panes, the sidebar stays
    expect(panesFit(1024, 500)).toBe(false) // too short: the landscape layout
})
