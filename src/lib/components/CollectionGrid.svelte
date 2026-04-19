<script lang="ts">
	import { modalCtx, openModal } from '$lib/store.svelte'
	import CollectionCard from './CollectionCard.svelte'
	import type { Collection } from '$lib/types'

	interface Props {
		collections: Record<string, Collection>
		isArchive: boolean
	}
	let { collections, isArchive }: Props = $props()

	const sorted = $derived(
		Object.keys(collections).sort((a, b) => {
			const tA = collections[a].createdAt || 0
			const tB = collections[b].createdAt || 0
			if (tA !== tB) return tB - tA
			return a.localeCompare(b)
		})
	)

	const empty = $derived(sorted.length === 0)
</script>

<div class="collections-grid">
	{#each sorted as name (name)}
		<CollectionCard {name} collection={collections[name]} {isArchive} />
	{/each}

	{#if isArchive && empty}
		<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--label);">
			No archived collections
		</div>
	{/if}

	{#if !isArchive}
		<div
			class="collection-card dashed"
			onclick={() => { modalCtx.collectionModalName = null; openModal('collectionName') }}
			role="button"
			tabindex="0"
			onkeydown={(e) => { if (e.key === 'Enter') { modalCtx.collectionModalName = null; openModal('collectionName') } }}
		>
			<div class="collection-card-title">＋ New Collection</div>
		</div>
	{/if}
</div>
