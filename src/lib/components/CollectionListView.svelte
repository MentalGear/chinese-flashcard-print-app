<script lang="ts">
	import { ui, modalCtx, openModal } from '$lib/store.svelte'
	import { cubicIn, cubicOut } from 'svelte/easing'
	import FlashCard from './FlashCard.svelte'
	import FlashCardListItem from './FlashCardListItem.svelte'
	import { getPack } from '$lib/language-packs'
	import type { Collection } from '$lib/types'

	interface Props {
		name: string
		collection: Collection
	}
	let { name, collection }: Props = $props()

	const pack = $derived(getPack(collection.lang ?? 'chinese'))

	const rawCards = $derived(
		[...collection.cards].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
	)

	const visibleCards = $derived(
		ui.showHiddenCards
			? rawCards.filter((c) => c.hidden)
			: rawCards.filter((c) => !c.hidden)
	)

	function openAddCard() {
		modalCtx.addCardStagedCards = [...collection.cards]
		openModal('addCard')
	}

	function cardIn(node: Element) {
		return {
			duration: 380,
			easing: cubicOut,
			css: (t: number) => `opacity:${t};transform:scale(${0.82 + 0.18 * t})`
		}
	}

	function cardOut(node: Element) {
		return {
			duration: 240,
			easing: cubicIn,
			css: (t: number) => `opacity:${t};transform:translateY(${(1 - t) * 60}px) scale(${0.95 + 0.05 * t})`
		}
	}

	function listItemIn(node: Element) {
		return {
			duration: 280,
			easing: cubicOut,
			css: (t: number) => `opacity:${t};transform:translateX(${(1 - t) * -16}px)`
		}
	}

	function listItemOut(node: Element) {
		return {
			duration: 200,
			easing: cubicIn,
			css: (t: number) => `opacity:${t};max-height:${t * 80}px;overflow:hidden`
		}
	}
</script>

{#if ui.collectionListView}
	<!-- List view -->
	<div class="dictionary-list-view collection-list-view">
		{#each visibleCards as card (card.id)}
			<div in:listItemIn out:listItemOut>
				<FlashCardListItem {card} collectionName={name} {pack} />
			</div>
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
			<div in:cardIn out:cardOut style="width:100%;min-width:0;">
				<FlashCard {card} collectionName={name} {pack} mode="both" />
			</div>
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
