<script lang="ts">
	import { getStatistics } from '$lib/search'

	interface Props {
		entry: any
		inStaged: boolean
		inCollection: boolean
		ontoggle: (entry: any) => void
	}
	let { entry, inStaged, inCollection, ontoggle }: Props = $props()

	const defsToShow = $derived(entry.definitions.slice(0, 5))
	const hasMore = $derived(entry.definitions.length > 5)
	const hskLevel = $derived(getStatistics(entry)?.hskLevel)
</script>

<div
	class="dict-item {inStaged ? 'in-collection' : ''}"
	onclick={() => ontoggle(entry)}
	role="button"
	tabindex="0"
	onkeydown={(e) => e.key === 'Enter' && ontoggle(entry)}
>
	<div class="dict-item-char" style="--char-count:{entry.simp.length}">{entry.simp}</div>
	<div class="dict-item-details">
		{#if inCollection}
			<div style="font-size:0.65rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--secondary);font-weight:700;margin-bottom:2px;">
				Already in collection
			</div>
		{/if}
		<div class="dict-item-pinyin">{entry.pinyin}</div>
		<div class="dict-item-english">
			<ul class="definition-list">
				{#each defsToShow as def}
					<li class="definition-item">{def}</li>
				{/each}
				{#if hasMore}
					<li class="definition-item" style="opacity:0.5;">...</li>
				{/if}
			</ul>
		</div>
	</div>
	<div class="dict-item-hsk">HSK {hskLevel ?? '?'}</div>
	<div class="dict-item-add">{inStaged ? '－' : '＋'}</div>
</div>
