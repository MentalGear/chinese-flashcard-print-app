import { ui, modals, modalCtx, stampPrintedCards, clearPrintSession, cancelPrintSelection } from '$lib/store.svelte'
import { isIOS } from '$lib/utils'

export async function downloadPdf(collectionName: string): Promise<void> {
	const printArea = document.getElementById('print-area')
	if (!printArea) return

	const sheets = Array.from(printArea.querySelectorAll<HTMLElement>('.print-sheet'))
	if (sheets.length === 0) {
		alert('No cards to export.')
		return
	}

	ui.pdfLoading = true

	try {
		await document.fonts.ready
		document.documentElement.classList.add('pdf-rendering')

		await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

		const [{ snapdom }, { jsPDF }] = await Promise.all([
			import('@zumer/snapdom'),
			import('jspdf')
		])

		const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

		for (let i = 0; i < sheets.length; i++) {
			const canvas = await snapdom.toCanvas(sheets[i], {
				scale: 2,
				backgroundColor: '#ffffff',
				embedFonts: true
			})
			if (i > 0) pdf.addPage()
			pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297)
		}

		const url = pdf.output('bloburl') as unknown as string
		modalCtx.pdfBlobUrl = url
		modals.pdfReady = true
		stampPrintedCards(collectionName)
		clearPrintSession()
		ui.printSelectionMode = false
		ui.selectedCardIds = new Set()
	} catch (err) {
		console.error('PDF generation failed:', err)
		alert('PDF generation failed. Please try again.')
	} finally {
		document.documentElement.classList.remove('pdf-rendering')
		ui.pdfLoading = false
	}
}

export async function sharePdf(url: string): Promise<void> {
	try {
		const response = await fetch(url)
		const blob = await response.blob()
		const file = new File([blob], 'flashcards.pdf', { type: 'application/pdf' })
		await navigator.share({ files: [file], title: 'Chinese Flashcards' })
	} catch (err) {
		if ((err as Error).name !== 'AbortError') console.error(err)
	}
}

export function openPdf(url: string): void {
	window.open(url, '_blank')
}

export function downloadPdfFile(url: string): void {
	const a = document.createElement('a')
	a.href = url
	a.download = 'flashcards.pdf'
	a.click()
}

export function printNow(collectionName: string): void {
	window.print()
	stampPrintedCards(collectionName)
	clearPrintSession()
	cancelPrintSelection()
}

export { isIOS }
