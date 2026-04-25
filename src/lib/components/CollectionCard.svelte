<script lang="ts">
	import { goto } from '$app/navigation'
	import { modalCtx, openModal } from '$lib/store.svelte'
	import type { Collection } from '$lib/types'

	interface Props {
		name: string
		collection: Collection
		isArchive: boolean
	}
	let { name, collection, isArchive }: Props = $props()

	const total = $derived(collection.cards.length)
	const hidden = $derived(collection.cards.filter((c) => c.hidden).length)
	const countStr = $derived(
		isArchive
			? `${total} archived cards`
			: hidden > 0
				? `${total} cards (${hidden} hidden)`
				: `${total} cards`
	)

	function handleClick() {
		if (isArchive) {
			modalCtx.archivedCollectionName = name
			openModal('archivedOptions')
		} else {
			goto('/collection/' + encodeURIComponent(name))
		}
	}
</script>

<div class="collection-card" onclick={handleClick} role="button" tabindex="0" onkeydown={(e) => e.key === 'Enter' && handleClick()}>
	<div class="collection-card-title">{name}</div>
	<div class="collection-card-count">{countStr}</div>
	{#if isArchive}
		<div class="card-archived-banner">archived</div>
	{:else if collection.lang && collection.lang !== 'chinese'}
		<div class="card-archived-banner" style="background:var(--secondary);color:#fff;">{collection.lang.slice(0, 2).toUpperCase()}</div>
	{/if}
</div>
