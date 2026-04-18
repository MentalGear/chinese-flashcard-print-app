<script lang="ts">
	import { ui, modals, modalCtx } from '$lib/store.svelte'
	import FlashCard from './FlashCard.svelte'
	import FlashCardListItem from './FlashCardListItem.svelte'
	import type { Collection } from '$lib/types'

	interface Props {
		name: string
		collection: Collection
	}
	let { name, collection }: Props = $props()

	const rawCards = $derived(
		[...collection.cards].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
	)

	const visibleCards = $derived(
		ui.showHiddenCards ? rawCards.filter((c) => c.hidden) : rawCards
	)

	function openAddCard() {
		modalCtx.addCardStagedCards = [...collection.cards]
		modals.addCard = true
	}
</script>

{#if ui.collectionListView}
	<!-- List view -->
	<div class="dictionary-list-view collection-list-view">
		{#each rawCards as card (card.id)}
			<FlashCardListItem {card} collectionName={name} />
		{/each}
		{#if !ui.showHiddenCards}
			<div
				class="dict-item"
				style="cursor:pointer;justify-content:center;color:var(--secondary);font-weight:700;"
				onclick={openAddCard}
				role="button"
				tabindex="0"
				onkeydown={(e) => e.key === 'Enter' && openAddCard()}
			>
				＋ Add Card
			</div>
		{/if}
	</div>
{:else}
	<!-- Grid view -->
	<div class="cards-grid">
		{#each visibleCards as card (card.id)}
			<FlashCard {card} collectionName={name} mode="both" />
		{/each}

		{#if !ui.showHiddenCards}
			<div class="card-wrapper mode-both">
				<div
					class="card dashed-add-card"
					onclick={openAddCard}
					role="button"
					tabindex="0"
					onkeydown={(e) => e.key === 'Enter' && openAddCard()}
				>
					<div class="big-plus">＋</div>
					<div class="add-text">Add Cards</div>
				</div>
			</div>
		{/if}
	</div>
{/if}
