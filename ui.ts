import { parseMeanings, shownIndices } from "./meanings.ts"



export function isIOS(): boolean {
    return (
        (/iPad|iPhone|iPod/.test(navigator.userAgent) &&
            !(window as any).MSStream) ||
        // iPadOS 13+ reports as macOS Safari; detect via touch support
        (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
    )
}

// Icons
export const ICON_EYE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
export const ICON_EYE_OFF = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
export const ICON_TRASH = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`
export const ICON_CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`
export const ICON_EDIT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`
export const ICON_X = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`
export const ICON_STUDY = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="13" height="17" rx="2" transform="rotate(8 12 12)"/><rect x="4" y="5" width="13" height="17" rx="2"/></svg>`
export const ICON_ARROW_LEFT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`
export const ICON_GRID = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>`
export const ICON_LIST = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="2" width="3" height="3" rx="0.5"/><rect x="6" y="2.5" width="9" height="2" rx="1"/><rect x="1" y="6.5" width="3" height="3" rx="0.5"/><rect x="6" y="7" width="9" height="2" rx="1"/><rect x="1" y="11" width="3" height="3" rx="0.5"/><rect x="6" y="11.5" width="9" height="2" rx="1"/></svg>`
export const ICON_PALETTE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`

// Helpers
export function esc(s: string) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}


export function uiIconButton(
    icon: string,
    onClick: string,
    title = "",
    extraClass = "",
    id = "",
    style = "",
) {
    return `<button ${id ? `id="${id}"` : ""} class="btn-icon-filled ${extraClass}" onclick="${onClick}" title="${esc(title)}" style="${style}">${icon}</button>`
}


/** The meanings as a list. `cap`: a card on screen, which shows the main
 *  meanings and a "…" chip that slides the rest open (meanings.ts); `open`:
 *  the rest are showing (openMeanings, kept across redraws). */
export function formatEnglish(eng: string, isUI: boolean, cap = false, open = false): string {
    const { list: parts, more: hasMore } = parseMeanings(eng)
    if (parts.length === 0 && !hasMore) return ""
    const keep = cap ? new Set(shownIndices(parts)) : new Set(parts.map((_, i) => i))
    const item = (p: string) => `<li class="definition-item">${esc(p)}</li>`
    let listHtml = parts.filter((_, i) => keep.has(i)).map(item).join("")
    const rest = parts.filter((_, i) => !keep.has(i))
    if (isUI && rest.length) {
        // The chip opens the rest below it, in its own row, the way the
        // editor's chip does, so the two look the same.
        const label = `${rest.length} more ${rest.length === 1 ? "meaning" : "meanings"}`
        listHtml += `<li class="definition-item def-more${open ? " is-open" : ""}"><button type="button" class="def-more-chip" data-action="more-meanings" aria-expanded="${open}" aria-label="Show ${label}" title="${label}">…</button><div class="ce-reveal def-more-reveal"><div class="ce-reveal-inner"><ul class="definition-list">${rest.map(item).join("")}</ul></div></div></li>`
    } else if (isUI && hasMore) {
        // Meanings left out when the card was added: the editor has them.
        listHtml += `<li class="definition-item def-more" title="More meanings: edit the card to pick them"><span class="def-more-chip" aria-hidden="true">…</span><span class="sr-only">More meanings</span></li>`
    }
    return `<ul class="definition-list">${listHtml}</ul>`
}
/** Cards whose "…" chip is open (by id), so a redraw or the editor keeps it. */
export const openMeanings = new Set<string>()

/** A speaker: say the word (study mode, cards). */
export const ICON_SPEAKER = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`
