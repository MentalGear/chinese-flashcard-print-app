<script lang="ts">
	import { ui, modalCtx, openModal, updatePrintSession } from '$lib/store.svelte'
	import DefinitionList from './DefinitionList.svelte'
	import type { Card } from '$lib/types'
	import { getDifficultyLabel, type LanguagePack } from '$lib/language-pack'

	interface Props {
		card: Card
		collectionName: string
		pack: LanguagePack
	}
	let { card, collectionName, pack }: Props = $props()

	const phoneticToShow = $derived(card.customPhonetic || card.phonetic)
	const translationToShow = $derived(card.customTranslation || card.translation)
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
	style="{card.hidden ? 'opacity:0.5;' : ''}"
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
	{#if pack.frontFontFamily}
		<div class="dict-item-char" style="--char-count:{card.front.length}">{card.front}</div>
	{:else}
		<div class="dict-item-word">{card.front}</div>
	{/if}
	<div class="dict-item-details">
		{#if pack.labels.phoneticField && phoneticToShow}
			<div class="dict-item-pinyin">{phoneticToShow}</div>
		{/if}
		<div class="dict-item-english">
			<DefinitionList english={translationToShow} truncate={true} />
		</div>
		{#if card.notes}
			<div style="font-size:0.8rem;color:var(--label);margin-top:2px;font-style:italic;">{card.notes}</div>
		{/if}
	</div>
	{#if pack.difficultyLabel && card.difficulty != null}
		<div class="dict-item-hsk">{getDifficultyLabel(pack, card.difficulty)}</div>
	{/if}
</div>
