<script lang="ts">
	import { page } from '$app/stores'
	import { ui, setPrintSelection } from '$lib/store.svelte'
	import { isIOS } from '$lib/utils'

	const ICON_PRINT = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" style="flex-shrink:0"><path d="M4 2h6l3 3v9a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5"/><path d="M10 2v3h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 8h5M6 11h3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`

	const collectionName = $derived(
		$page.params.name ? decodeURIComponent($page.params.name) : ''
	)

	let open = $state(false)
	const ios = isIOS()

	const sizeOptions = [
		{ value: 'a6', label: 'A6 — 4 / page' },
		{ value: 'a8', label: 'A8 — 16 / page' }
	]

	const orientationOptions = [
		{ value: 'portrait', label: 'Portrait' },
		{ value: 'landscape', label: 'Landscape' }
	]

	function toggle() { open = !open }
	function close() { open = false }

	async function mainPrint() {
		close()
		const { downloadPdf, printNow } = await import('$lib/print')
		if (ui.pdfDownloadMode) {
			await downloadPdf(collectionName)
		} else {
			printNow(collectionName)
		}
	}

	function handleSize(e: Event) {
		const val = (e.target as HTMLSelectElement).value as 'a6' | 'a8'
		ui.printSize = val
		localStorage.setItem('chinese-flashcards-print-size', val)
	}

	function handleOrientation(e: Event) {
		const val = (e.target as HTMLSelectElement).value as 'portrait' | 'landscape'
		ui.printOrientation = val
		localStorage.setItem('chinese-flashcards-print-orientation', val)
	}

	function handleNotes(e: Event) {
		const val = (e.target as HTMLInputElement).checked
		ui.includeNotesInPrint = val
		localStorage.setItem('chinese-flashcards-print-notes', val ? '1' : '0')
	}

	function handleCutLines(e: Event) {
		const val = (e.target as HTMLInputElement).checked
		ui.showCutLines = val
		localStorage.setItem('chinese-flashcards-cut-lines', val ? '1' : '0')
	}

	function setMode(mode: 'print' | 'pdf') {
		ui.pdfDownloadMode = mode === 'pdf'
		if (!ios) localStorage.setItem('chinese-flashcards-print-mode', mode)
	}

	function handleSelection(mode: 'manual' | 'new' | 'all') {
		setPrintSelection(mode, collectionName)
		close()
	}

	function handleClickOutside(e: MouseEvent) {
		const target = e.target as HTMLElement
		if (!target.closest('.print-dropdown-container')) {
			close()
		}
	}
</script>

<svelte:window onclick={handleClickOutside} />

<div class="print-dropdown-container" style="position:relative;">
	<button
		class="btn btn-secondary"
		onclick={(e) => { e.stopPropagation(); toggle() }}
		style="height:32px;padding:0 15px;font-size:0.85rem;gap:6px;"
	>
		{@html ICON_PRINT}
		<span class="btn-label">Print</span>
	</button>

	{#if open}
		<div
			class="dropdown-menu show"
			style="min-width:220px;"
		>
			{#if !ios}
				<div class="print-only-item dropdown-mode-row">
					<button
						class="dropdown-mode-btn {!ui.pdfDownloadMode ? 'active' : ''}"
						onclick={() => setMode('print')}
					>Print</button>
					<button
						class="dropdown-mode-btn {ui.pdfDownloadMode ? 'active' : ''}"
						onclick={() => setMode('pdf')}
					>PDF</button>
				</div>
			{/if}

			<div style="border-bottom:1px solid var(--border);padding:10px 15px;display:flex;flex-direction:column;gap:8px;">
				<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.85rem;color:var(--ink);">
					<input
						type="checkbox"
						checked={ui.includeNotesInPrint}
						onchange={handleNotes}
						style="accent-color:var(--secondary);"
					/>
					Add Personal Note
				</label>
				<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.85rem;color:var(--ink);">
					<input
						type="checkbox"
						checked={ui.showCutLines}
						onchange={handleCutLines}
						style="accent-color:var(--secondary);"
					/>
					Show Cut Lines
				</label>
				<label style="display:flex;align-items:center;gap:8px;cursor:default;font-size:0.85rem;color:var(--ink);">
					Layout
					<select
						value={ui.printSize}
						onchange={handleSize}
						style="margin-left:auto;border:1px solid var(--border);background:var(--card-bg);color:var(--ink);font-size:0.8rem;padding:2px 6px;border-radius:4px;cursor:pointer;font-family:var(--font-body);"
					>
						{#each sizeOptions as opt}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</label>
				<label style="display:flex;align-items:center;gap:8px;cursor:default;font-size:0.85rem;color:var(--ink);">
					Orientation
					<select
						value={ui.printOrientation}
						onchange={handleOrientation}
						style="margin-left:auto;border:1px solid var(--border);background:var(--card-bg);color:var(--ink);font-size:0.8rem;padding:2px 6px;border-radius:4px;cursor:pointer;font-family:var(--font-body);"
					>
						{#each orientationOptions as opt}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</label>
			</div>

			<div style="padding:8px;display:flex;flex-direction:column;gap:6px;">
				<button
					class="btn btn-secondary"
					style="width:100%;justify-content:center;"
					onclick={() => handleSelection('manual')}
				>Select Cards</button>
				<button
					class="btn btn-secondary"
					style="width:100%;justify-content:center;"
					onclick={() => handleSelection('new')}
				>Pre-Select New Cards</button>
				<button
					class="btn btn-secondary"
					style="width:100%;justify-content:center;"
					onclick={() => handleSelection('all')}
				>All Cards</button>
			</div>

			<div style="padding:0 8px 8px;">
				<button
					class="btn btn-primary"
					style="width:100%;justify-content:center;"
					onclick={mainPrint}
				>{ui.pdfDownloadMode ? 'Download PDF' : 'Print Now'}</button>
			</div>
		</div>
	{/if}
</div>
