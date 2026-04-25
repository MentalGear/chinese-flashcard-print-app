<script lang="ts">
	import { getDifficultyLabel, type DictEntry, type LanguagePack } from '$lib/language-pack'

	interface Props {
		entry: DictEntry
		pack: LanguagePack
		inStaged: boolean
		inCollection: boolean
		ontoggle: (entry: DictEntry) => void
	}
	let { entry, pack, inStaged, inCollection, ontoggle }: Props = $props()

	const defsToShow = $derived(entry.translations.slice(0, 5))
	const hasMore = $derived(entry.translations.length > 5)
</script>

<div
	class="dict-item {inStaged ? 'in-collection' : ''}"
	onclick={() => ontoggle(entry)}
	role="button"
	tabindex="0"
	onkeydown={(e) => e.key === 'Enter' && ontoggle(entry)}
>
	{#if pack.frontFontFamily}
		<div class="dict-item-char" style="--char-count:{entry.front.length}">{entry.front}</div>
	{:else}
		<div class="dict-item-word">{entry.front}</div>
	{/if}
	<div class="dict-item-details">
		{#if inCollection}
			<div style="font-size:0.65rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--secondary);font-weight:700;margin-bottom:2px;">
				Already in collection
			</div>
		{/if}
		{#if pack.labels.phoneticField && entry.phonetic}
			<div class="dict-item-pinyin">{entry.phonetic}</div>
		{/if}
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
	{#if pack.difficultyLabel && entry.difficulty != null}
		<div class="dict-item-hsk">{getDifficultyLabel(pack, entry.difficulty)}</div>
	{/if}
	<div class="dict-item-add">{inStaged ? '－' : '＋'}</div>
</div>
