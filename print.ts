import { app, getMyCards } from "./state.ts"
import { PREF_KEYS, PRINT_SESSION_KEY, PRINT_SESSION_TTL, PRINT_SIZES } from "./prefs.ts"
import { isIOS } from "./ui.ts"
import { saveState } from "./persist.ts"
import { closeOverlay, openOverlay } from "./dialogs.ts"
import { cardHtml, renderMyCards } from "./render.ts"

export function updatePrintArea() {
    const printArea = document.getElementById("print-area")
    if (!printArea) return
    const myCards = getMyCards()
    const cardsToPrint = myCards.filter((c) => {
        if (c.hidden) return false
        if (!app.printSelectionMode) return true
        return app.selectedForPrint.has(c.id)
    })

    if (cardsToPrint.length === 0) {
        printArea.innerHTML = ""
        return
    }

    const isA8 = app.printSize === "a8"
    const cardsPerSheet = PRINT_SIZES[app.printSize].perPage
    const padded = [...cardsToPrint]
    const numSheets = Math.ceil(padded.length / cardsPerSheet)
    while (padded.length < numSheets * cardsPerSheet) padded.push(null)

    let html = ""
    // Real DOM nodes for cut lines — pseudo-elements on display:grid are unreliable in SVG foreignObject
    let cutLines = ""
    if (app.showCutLines) {
        if (isA8) {
            cutLines = `<div class="cut-line-h" style="top:25%"></div><div class="cut-line-h" style="top:50%"></div><div class="cut-line-h" style="top:75%"></div><div class="cut-line-v" style="left:25%"></div><div class="cut-line-v" style="left:50%"></div><div class="cut-line-v" style="left:75%"></div>`
        } else {
            cutLines = `<div class="cut-line-h"></div><div class="cut-line-v"></div>`
        }
    }
    const layoutClass = isA8 ? "a8-layout" : ""
    const orientationClass =
        app.printOrientation === "landscape" ? "landscape-orientation" : ""
    // Horizontal mirroring offsets for duplex back sheet
    // A6 (2×2): swap adjacent columns within each row: [1,0,3,2]
    // A8 (4×4): swap all 4 columns in each row: [3,2,1,0, 7,6,5,4, 11,10,9,8, 15,14,13,12]
    const mirroredOffsets = isA8
        ? [3, 2, 1, 0, 7, 6, 5, 4, 11, 10, 9, 8, 15, 14, 13, 12]
        : [1, 0, 3, 2]

    for (let s = 0; s < numSheets; s++) {
        const startIdx = s * cardsPerSheet

        // Front sheet
        html += `<div class="print-sheet print-front ${layoutClass} ${orientationClass} ${app.showCutLines ? "show-cut-lines" : ""}">${cutLines}`
        for (let j = 0; j < cardsPerSheet; j++) {
            const c = padded[startIdx + j]
            html += c
                ? `<div class="print-card-outer">${cardHtml(c, "front")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"

        // Back sheet (mirrored for duplex printing)
        html += `<div class="print-sheet print-back ${layoutClass} ${orientationClass} ${app.showCutLines ? "show-cut-lines" : ""}">${cutLines}`
        for (const offset of mirroredOffsets) {
            const c = padded[startIdx + offset]
            html += c
                ? `<div class="print-card-outer">${cardHtml(c, "back")}</div>`
                : `<div class="print-card-outer empty" style="visibility:hidden"></div>`
        }
        html += "</div>"
    }
    printArea.innerHTML = html
}

;(window as any).togglePrintDropdown = () => {
    const dropdown = document.getElementById("print-dropdown")
    const backdrop = document.getElementById("print-dropdown-backdrop")
    const open = dropdown?.classList.toggle("show")
    backdrop?.classList.toggle("show", !!open)
}

export function closePrintDropdown() {
    document.getElementById("print-dropdown")?.classList.remove("show")
    document.getElementById("print-dropdown-backdrop")?.classList.remove("show")
}

document.addEventListener("click", (e) => {
    const btn = document.getElementById("btn-print-main")
    const dropdown = document.getElementById("print-dropdown")
    if (
        btn &&
        dropdown &&
        !btn.contains(e.target as Node) &&
        !dropdown.contains(e.target as Node)
    ) {
        closePrintDropdown()
    }
})
export function isCardSelectedForPrint(cardId: string) {
    if (!app.printSelectionMode) return true
    return app.selectedForPrint.has(cardId)
}
export function togglePrintSelection(cardId: string) {
    if (app.selectedForPrint.has(cardId)) {
        app.selectedForPrint.delete(cardId)
    } else {
        app.selectedForPrint.add(cardId)
    }
    // A tap on the card (not only its checkbox) toggles it: keep the box in step.
    document
        .querySelectorAll<HTMLInputElement>(`#my-cards-grid [data-id="${CSS.escape(cardId)}"] .print-checkbox`)
        .forEach((b) => (b.checked = app.selectedForPrint.has(cardId)))
    updatePrintSession()
    updatePrintArea()
    updatePrintSelectionButton()
}
// The selection bar's button says what it will do: "Print 3 cards" (or
// "Save 3 cards as PDF"), and is off until a card is chosen.
export function updatePrintSelectionButton() {
    const btn = document.getElementById("btn-confirm-print") as HTMLButtonElement | null
    if (!btn) return
    const n = app.selectedForPrint.size
    const what = `${n} card${n === 1 ? "" : "s"}`
    btn.disabled = n === 0
    btn.textContent = n === 0 ? "Choose cards to print" : app.pdfDownloadMode ? `Save ${what} as PDF` : `Print ${what}`
}
;(window as any).togglePrintNotes = (val: boolean) => {
    app.includeNotesInPrint = val
    localStorage.setItem(PREF_KEYS.printNotes, val ? "1" : "0")
    updatePrintArea()
}
;(window as any).toggleCutLines = (val: boolean) => {
    app.showCutLines = val
    localStorage.setItem(PREF_KEYS.cutLines, val ? "1" : "0")
    updatePrintArea()
}
;(window as any).togglePrintSize = (size: string) => {
    app.printSize = size as "a6" | "a8"
    localStorage.setItem(PREF_KEYS.printSize, size)
    updatePrintArea()
}
;(window as any).togglePrintOrientation = (orientation: string) => {
    app.printOrientation = orientation as "portrait" | "landscape"
    localStorage.setItem(PREF_KEYS.printOrientation, orientation)
    updatePrintArea()
}

export async function downloadPdf(): Promise<void> {
    updatePrintArea()
    const printArea = document.getElementById("print-area")
    if (!printArea) return

    const sheets = Array.from(
        printArea.querySelectorAll<HTMLElement>(".print-sheet"),
    )
    if (sheets.length === 0) {
        alert("No cards to export.")
        return
    }

    const loadingEl = document.getElementById("pdf-loading-overlay")
    if (loadingEl) loadingEl.style.display = "flex"

    try {
        await document.fonts.ready

        // Apply print layout as real computed styles for Snapdom to read
        document.documentElement.classList.add("pdf-rendering")
        // Two rAF ticks so the browser recalculates layout before capture
        await new Promise<void>((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
        )

        const [{ snapdom }, { jsPDF }] = await Promise.all([
            import("@zumer/snapdom"),
            import("jspdf"),
        ])

        const pdf = new jsPDF({
            orientation: "portrait",
            unit: "mm",
            format: "a4",
        })

        for (let i = 0; i < sheets.length; i++) {
            const canvas = await snapdom.toCanvas(sheets[i]!, {
                scale: 2,
                backgroundColor: "#ffffff",
                embedFonts: true,
            })
            if (i > 0) pdf.addPage()
            pdf.addImage(
                canvas.toDataURL("image/jpeg", 0.92),
                "JPEG",
                0,
                0,
                210,
                297,
            )
        }

        const url = pdf.output("bloburl") as unknown as string
        showPdfReadyModal(url)
        stampPrintedCards()
        clearPrintSession()
        app.printSelectionMode = false
        app.selectedForPrint.clear()
    } catch (err) {
        console.error("PDF generation failed:", err)
        alert("PDF generation failed. Please try again.")
    } finally {
        document.documentElement.classList.remove("pdf-rendering")
        if (loadingEl) loadingEl.style.display = "none"
        renderMyCards()
    }
}

// ── PDF Ready Modal ─────────────────────────────────────────────────────────
export let pdfReadyBlobUrl: string | null = null

export function showPdfReadyModal(url: string): void {
    pdfReadyBlobUrl = url
    const modal = document.getElementById("pdf-ready-modal")
    if (!modal) return
    const ios = isIOS()
    const iosNote = document.getElementById("pdf-ready-ios-note")
    if (iosNote) iosNote.style.display = ios ? "block" : "none"
    const shareBtn = document.getElementById("pdf-ready-share-btn")
    if (shareBtn) shareBtn.style.display = "share" in navigator ? "block" : "none"
    openOverlay("pdf-ready-modal")
}

;(window as any).sharePdfFromModal = async () => {
    if (!pdfReadyBlobUrl) return
    try {
        const response = await fetch(pdfReadyBlobUrl)
        const blob = await response.blob()
        const file = new File([blob], "flashcards.pdf", {
            type: "application/pdf",
        })
        await navigator.share({ files: [file], title: "Chinese Flashcards" })
        ;(window as any).closePdfReadyModal()
    } catch (err) {
        if ((err as Error).name !== "AbortError") console.error(err)
    }
}
;(window as any).closePdfReadyModal = () => {
    closeOverlay("pdf-ready-modal")
    pdfReadyBlobUrl = null
}
;(window as any).openPdfFromModal = () => {
    if (pdfReadyBlobUrl) window.open(pdfReadyBlobUrl, "_blank")
    ;(window as any).closePdfReadyModal()
}
;(window as any).downloadPdfFromModal = () => {
    if (!pdfReadyBlobUrl) return
    const a = document.createElement("a")
    a.href = pdfReadyBlobUrl
    a.download = "flashcards.pdf"
    a.click()
    ;(window as any).closePdfReadyModal()
}
;(window as any).setDropdownMode = (mode: "print" | "pdf") => {
    app.pdfDownloadMode = mode === "pdf"
    localStorage.setItem(PREF_KEYS.printMode, mode)
    document.getElementById("mode-btn-print")?.setAttribute("aria-pressed", String(mode === "print"))
    document.getElementById("mode-btn-pdf")?.setAttribute("aria-pressed", String(mode === "pdf"))
}

export function startPrintSession() {
    const existing = localStorage.getItem(PRINT_SESSION_KEY)
    let startedAt = Date.now()
    if (existing) {
        try {
            const parsed = JSON.parse(existing)
            if (Date.now() - parsed.startedAt < PRINT_SESSION_TTL)
                startedAt = parsed.startedAt
        } catch {}
    }
    localStorage.setItem(
        PRINT_SESSION_KEY,
        JSON.stringify({
            selectedCardIds: [...app.selectedForPrint],
            startedAt,
        }),
    )
}

export function updatePrintSession() {
    const raw = localStorage.getItem(PRINT_SESSION_KEY)
    if (!raw) return
    try {
        const { startedAt } = JSON.parse(raw)
        localStorage.setItem(
            PRINT_SESSION_KEY,
            JSON.stringify({
                selectedCardIds: [...app.selectedForPrint],
                startedAt,
            }),
        )
    } catch {}
}

export function loadPrintSession(): string[] | null {
    const raw = localStorage.getItem(PRINT_SESSION_KEY)
    if (!raw) return null
    try {
        const { selectedCardIds, startedAt } = JSON.parse(raw)
        if (Date.now() - startedAt < PRINT_SESSION_TTL)
            return selectedCardIds as string[]
    } catch {}
    localStorage.removeItem(PRINT_SESSION_KEY)
    return null
}

export function clearPrintSession() {
    localStorage.removeItem(PRINT_SESSION_KEY)
}

export function stampPrintedCards() {
    const now = Date.now()
    const cards = getMyCards()
    let changed = false
    cards.forEach((card) => {
        if (app.selectedForPrint.has(card.id)) {
            card.lastPrintedAt = now
            changed = true
        }
    })
    if (changed) saveState()
}

;(window as any).setPrintSelection = (mode: "new" | "manual" | "all") => {
    const myCards = getMyCards()
    closePrintDropdown()

    // iOS always uses PDF regardless of toggle
    if (isIOS()) app.pdfDownloadMode = true

    if (mode === "all") {
        app.printSelectionMode = false
        myCards.forEach((c: any) => app.selectedForPrint.add(c.id))
        if (app.pdfDownloadMode) {
            downloadPdf()
        } else {
            renderMyCards()
            window.print()
            stampPrintedCards()
            app.selectedForPrint.clear()
        }
    } else {
        app.printSelectionMode = true
        app.selectedForPrint.clear()
        const savedSession = loadPrintSession()
        if (savedSession) {
            const validIds = new Set(myCards.map((c: any) => c.id))
            savedSession
                .filter((id) => validIds.has(id))
                .forEach((id) => app.selectedForPrint.add(id))
        } else if (mode === "new") {
            const cutoff = Date.now() - PRINT_SESSION_TTL
            myCards.forEach((c: any) => {
                if (!c.lastPrintedAt || c.lastPrintedAt >= cutoff) {
                    app.selectedForPrint.add(c.id)
                }
            })
        }
        startPrintSession()
        renderMyCards()
        updatePrintSelectionButton()
    }
}
;(window as any).cancelPrintSelection = () => {
    clearPrintSession()
    app.printSelectionMode = false
    app.selectedForPrint.clear()
    renderMyCards()
}
;(window as any).confirmPrintSelection = () => {
    if (app.selectedForPrint.size === 0) {
        alert("Please select at least one card to print.")
        return
    }
    if (app.pdfDownloadMode) {
        downloadPdf()
    } else {
        window.print()
        stampPrintedCards()
        clearPrintSession()
        app.printSelectionMode = false
        app.selectedForPrint.clear()
        renderMyCards()
    }
}

// Printing uses the same card rules as the PDF and the preview (index.html,
// PDF CAPTURE MODE); html.printing switches them on for the print itself,
// however printing was started (Print button or the browser's own menu).
window.addEventListener("beforeprint", () => {
    updatePrintArea()
    document.documentElement.classList.add("printing")
})
window.addEventListener("afterprint", () => document.documentElement.classList.remove("printing"))
