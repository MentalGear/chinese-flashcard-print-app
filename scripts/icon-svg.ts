// The app's icon as an SVG: a flashcard with 字 on linen, a second card
// behind it, and under the character a line in the app's default accent
// (accent.ts DEFAULT_ACCENT). scripts/make-icons.ts renders it to the PNGs
// in app-icons/; tests/icons.test.ts checks the committed PNGs' line is that
// accent, so a new default can't ship with the old icon.
//
// Drawn on a 512 grid. `maskable`: the linen fills the square (the platform
// cuts its own shape, keeping the middle 80%); else a rounded square.

/** The front card: centre, size, tilt (degrees), corner. */
export const CARD = { cx: 252, cy: 255, w: 268, h: 338, tilt: -4.8, r: 24 }
/** The accent line under the character, in the card's own (untilted) frame. */
export const LINE = { x1: 181, x2: 326, y: 349, width: 5 }

/** Where the line's middle lands on an icon `size` px wide (the tilt applied). */
export function linePoint(size: number): { x: number; y: number } {
    const a = (CARD.tilt * Math.PI) / 180
    const dx = (LINE.x1 + LINE.x2) / 2 - CARD.cx, dy = LINE.y - CARD.cy
    const x = CARD.cx + dx * Math.cos(a) - dy * Math.sin(a)
    const y = CARD.cy + dx * Math.sin(a) + dy * Math.cos(a)
    return { x: (x * size) / 512, y: (y * size) / 512 }
}

export function iconSvg(accent: string, { maskable = false, size = 512 } = {}): string {
    const { cx, cy, w, h, tilt, r } = CARD
    const x = cx - w / 2, y = cy - h / 2
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <filter id="linen" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.12 0.95" numOctaves="3" seed="7" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.11"/></feComponentTransfer>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="4" dy="7" stdDeviation="7" flood-color="#5a4a38" flood-opacity="0.22"/>
    </filter>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="2" dy="4" stdDeviation="5" flood-color="#5a4a38" flood-opacity="0.18"/>
    </filter>
    <linearGradient id="back" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e4dccd"/>
      <stop offset="1" stop-color="#dcd1bf"/>
    </linearGradient>
    <clipPath id="tile">${maskable ? `<rect width="512" height="512"/>` : `<rect width="512" height="512" rx="112"/>`}</clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <rect width="512" height="512" fill="#eee9e1"/>
    <rect width="512" height="512" fill="#000" filter="url(#linen)"/>
    <rect x="${x + 7}" y="${y + 8}" width="${w}" height="${h}" rx="${r}" fill="url(#back)" filter="url(#soft)" transform="rotate(5 ${cx + 7} ${cy + 8})"/>
    <g transform="rotate(${tilt} ${cx} ${cy})">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fbf9f5" stroke="#d8cfc2" stroke-width="1.5" filter="url(#shadow)"/>
      <text x="${cx + 1.5}" y="${cy + 70}" text-anchor="middle" font-family="Noto Sans CJK SC, Noto Sans SC, sans-serif" font-size="184" font-weight="400" fill="#221d19" stroke="#221d19" stroke-width="2.6" stroke-linejoin="round">字</text>
      <line x1="${LINE.x1}" y1="${LINE.y}" x2="${LINE.x2}" y2="${LINE.y}" stroke="${accent}" stroke-width="${LINE.width}" stroke-linecap="round"/>
    </g>
  </g>
</svg>`
}
