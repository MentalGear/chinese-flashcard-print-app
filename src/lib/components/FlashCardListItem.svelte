<script lang="ts">
	import { ui, modalCtx, openModal, updatePrintSession } from '$lib/store.svelte'
	import DefinitionList from './DefinitionList.svelte'
	import type { Card } from '$lib/types'

	interface Props {
		card: Card
		collectionName: string
	}
	let { card, collectionName }: Props = $props()

	const pinyinToShow = $derived(card.customPinyin || card.pinyin)
	const englishToShow = $derived(card.customEnglish || card.english)
	const isSelected = $derived(ui.selectedCardIds.has(card.id))

	function handleClick() {
		if (ui.printSelectionMode) {
			toggleSelection()
			return
		}
		modalCtx.editCardId = card.id
		modalCtx.editCardCollectionName = collectionName
		openModal('editCard')
	}

	function toggleSelection() {
		if (ui.selectedCardIds.has(card.id)) {
			ui.selectedCardIds.delete(card.id)
		} else {
			ui.selectedCardIds.add(card.id)
		}
		updatePrintSession()
	}
</script>

<div
	class="dict-item collection-list-item {card.hidden ? 'card-hidden' : ''} {ui.printSelectionMode ? 'in-selection' : ''}"
	data-id={card.id}
	style="{card.hidden && !ui.showHiddenCards ? 'display:none;' : ''}{card.hidden ? 'opacity:0.5;' : ''}"
	onclick={handleClick}
	role="button"
	tabindex="0"
	onkeydown={(e) => e.key === 'Enter' && handleClick()}
>
	{#if ui.printSelectionMode}
		<div class="print-checkbox-wrapper show">
			<input type="checkbox" class="print-checkbox" checked={isSelected} onchange={toggleSelection}>
		</div>
	{/if}
	<div class="dict-item-char" style="--char-count:{card.simp.length}">{card.simp}</div>
	<div class="dict-item-details">
		<div class="dict-item-pinyin">{pinyinToShow}</div>
		<div class="dict-item-english">
			<DefinitionList english={englishToShow} truncate={true} />
		</div>
		{#if card.notes}
			<div style="font-size:0.8rem;color:var(--label);margin-top:2px;font-style:italic;">{card.notes}</div>
		{/if}
	</div>
	<div class="dict-item-hsk">HSK {card.hsk ?? '?'}</div>
</div>
