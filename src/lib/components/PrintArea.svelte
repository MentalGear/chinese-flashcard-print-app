<script lang="ts">
	import { page } from '$app/stores'
	import { data, ui } from '$lib/store.svelte'
	import FlashCard from './FlashCard.svelte'
	import { getPack } from '$lib/language-packs'
	import type { Card } from '$lib/types'

	const A6_OFFSETS = [1, 0, 3, 2]
	const A8_OFFSETS = [3, 2, 1, 0, 7, 6, 5, 4, 11, 10, 9, 8, 15, 14, 13, 12]

	const collectionName = $derived(
		$page.params.name ? decodeURIComponent($page.params.name) : ''
	)

	const pack = $derived(getPack(data.collections[collectionName]?.lang ?? 'chinese'))

	const allCards = $derived(
		collectionName ? (data.collections[collectionName]?.cards ?? []) : []
	)

	const cardsToPrint = $derived(
		allCards.filter((c) => {
			if (c.hidden) return false
			if (!ui.printSelectionMode) return true
			return ui.selectedCardIds.has(c.id)
		})
	)

	const isA8 = $derived(ui.printSize === 'a8')
	const cardsPerSheet = $derived(isA8 ? 16 : 4)
	const mirroredOffsets = $derived(isA8 ? A8_OFFSETS : A6_OFFSETS)
	const layoutClass = $derived(isA8 ? 'a8-layout' : '')
	const orientationClass = $derived(ui.printOrientation === 'landscape' ? 'landscape-orientation' : '')
	const cutLinesClass = $derived(ui.showCutLines ? 'show-cut-lines' : '')

	const sheets = $derived.by(() => {
		if (cardsToPrint.length === 0) return []
		const numSheets = Math.ceil(cardsToPrint.length / cardsPerSheet)
		const padded: (Card | null)[] = [...cardsToPrint]
		while (padded.length < numSheets * cardsPerSheet) padded.push(null)

		const result: Array<{ front: (Card | null)[]; back: (Card | null)[] }> = []
		for (let s = 0; s < numSheets; s++) {
			const start = s * cardsPerSheet
			const front = padded.slice(start, start + cardsPerSheet)
			const back = mirroredOffsets.map((offset) => padded[start + offset])
			result.push({ front, back })
		}
		return result
	})
</script>

<div id="print-area" aria-hidden="true">
	{#each sheets as sheet, s}
		<!-- Front sheet -->
		<div class="print-sheet print-front {layoutClass} {orientationClass} {cutLinesClass}">
			{#if ui.showCutLines}
				{#if isA8}
					<div class="cut-line-h" style="top:25%"></div>
					<div class="cut-line-h" style="top:50%"></div>
					<div class="cut-line-h" style="top:75%"></div>
					<div class="cut-line-v" style="left:25%"></div>
					<div class="cut-line-v" style="left:50%"></div>
					<div class="cut-line-v" style="left:75%"></div>
				{:else}
					<div class="cut-line-h"></div>
					<div class="cut-line-v"></div>
				{/if}
			{/if}
			{#each sheet.front as card}
				{#if card}
					<div class="print-card-outer">
						<FlashCard
							{card}
							{collectionName}
							{pack}
							mode="front"
							printSize={ui.printSize}
							includeNotes={ui.includeNotesInPrint}
						/>
					</div>
				{:else}
					<div class="print-card-outer empty" style="visibility:hidden"></div>
				{/if}
			{/each}
		</div>

		<!-- Back sheet (mirrored for duplex) -->
		<div class="print-sheet print-back {layoutClass} {orientationClass} {cutLinesClass}">
			{#if ui.showCutLines}
				{#if isA8}
					<div class="cut-line-h" style="top:25%"></div>
					<div class="cut-line-h" style="top:50%"></div>
					<div class="cut-line-h" style="top:75%"></div>
					<div class="cut-line-v" style="left:25%"></div>
					<div class="cut-line-v" style="left:50%"></div>
					<div class="cut-line-v" style="left:75%"></div>
				{:else}
					<div class="cut-line-h"></div>
					<div class="cut-line-v"></div>
				{/if}
			{/if}
			{#each sheet.back as card}
				{#if card}
					<div class="print-card-outer">
						<FlashCard
							{card}
							{collectionName}
							{pack}
							mode="back"
							printSize={ui.printSize}
							includeNotes={ui.includeNotesInPrint}
						/>
					</div>
				{:else}
					<div class="print-card-outer empty" style="visibility:hidden"></div>
				{/if}
			{/each}
		</div>
	{/each}
</div>
