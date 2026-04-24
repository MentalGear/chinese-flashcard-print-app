<script lang="ts">
	import { page } from '$app/stores'
	import { modals, modalCtx, data, commitAddCards } from '$lib/store.svelte'
	import { search, getStatistics } from '$lib/search'
	import { generateId } from '$lib/utils'
	import type { Card } from '$lib/types'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import DictionaryItem from '../DictionaryItem.svelte'

	const collectionName = $derived(
		$page.params.name ? decodeURIComponent($page.params.name) : (modalCtx.editCardCollectionName ?? '')
	)

	let searchTerm = $state('')
	let hskFilter = $state<'all' | number>('all')
	let results = $state<any[]>([])
	let stagedCards = $state<Card[]>([])
	let isSearching = $state(false)

	const hskLevels = [1, 2, 3, 4, 5, 6]

	const collectionCardIds = $derived(
		new Set(
			(collectionName && data.collections[collectionName]?.cards.map((c) => c.id)) || []
		)
	)

	const collectionSimps = $derived(
		new Set(
			(collectionName && data.collections[collectionName]?.cards.map((c) => c.simp + '|' + c.pinyin)) || []
		)
	)

	// Reset and init when modal opens
	$effect(() => {
		if (modals.addCard && collectionName) {
			stagedCards = JSON.parse(JSON.stringify(data.collections[collectionName]?.cards ?? []))
			searchTerm = ''
			hskFilter = 'all'
			results = []
		}
	})

	// Debounced search
	let debounceTimer: ReturnType<typeof setTimeout>
	$effect(() => {
		const term = searchTerm
		const filter = hskFilter
		if (term.trim()) isSearching = true
		clearTimeout(debounceTimer)
		debounceTimer = setTimeout(() => {
			runSearch()
			isSearching = false
		}, 300)
		return () => clearTimeout(debounceTimer)
	})

	function runSearch() {
		const term = searchTerm.trim()
		if (!term) {
			results = []
			return
		}
		let res = search(term, 200)
		if (hskFilter !== 'all') {
			const lvl = Number(hskFilter)
			res = res.filter((e: any) => {
				const stats = getStatistics(e)
				return stats?.hskLevel === lvl
			})
		}
		results = res.slice(0, 100)
	}

	function isStagedKey(entry: any) {
		return entry.simp + '|' + entry.pinyin
	}

	function isInStaged(entry: any) {
		return stagedCards.some((c) => c.simp === entry.simp && c.pinyin === entry.pinyin)
	}

	function isInCollection(entry: any) {
		return collectionSimps.has(isStagedKey(entry))
	}

	function toggleCard(entry: any) {
		const idx = stagedCards.findIndex(
			(c) => c.simp === entry.simp && c.pinyin === entry.pinyin
		)
		if (idx !== -1) {
			stagedCards = stagedCards.filter((_, i) => i !== idx)
		} else {
			const stats = getStatistics(entry)
			const defsToShow = entry.definitions.slice(0, 5)
			let english = defsToShow.join('; ')
			if (entry.definitions.length > 5) english += ' (...)'
			stagedCards = [
				...stagedCards,
				{
					id: generateId(),
					simp: entry.simp,
					pinyin: entry.pinyin,
					english,
					hsk: stats?.hskLevel,
					addedAt: Date.now()
				}
			]
		}
	}

	const addedCount = $derived(
		stagedCards.length - (data.collections[collectionName]?.cards.length ?? 0)
	)

	function save() {
		if (!collectionName) return
		commitAddCards(collectionName, stagedCards)
		modals.addCard = false
	}

</script>

<ResponsiveModal bind:open={modals.addCard} title="Add Cards" size="lg">
	<div style="display:flex;flex-direction:column;height:70vh;min-height:400px;">
		<div style="padding:16px 20px 12px;display:flex;flex-direction:column;gap:10px;border-bottom:1px solid var(--border);">
			<Input
				bind:value={searchTerm}
				placeholder="Search characters, pinyin, or meaning…"
				autofocus
				style="width:100%;"
			/>
			<div class="hsk-filter-row">
				<button
					class="hsk-filter-btn {hskFilter === 'all' ? 'active' : ''}"
					onclick={() => { hskFilter = 'all' }}
				>All</button>
				{#each hskLevels as lvl}
					<button
						class="hsk-filter-btn {hskFilter === lvl ? 'active' : ''}"
						onclick={() => { hskFilter = lvl }}
					>HSK {lvl}</button>
				{/each}
			</div>
		</div>

		{#if searchTerm.trim() && !isSearching && results.length > 0}
			<div class="search-banner">
				{results.length} result{results.length === 1 ? '' : 's'} for "{searchTerm.trim()}"{hskFilter !== 'all' ? ` in HSK ${hskFilter}` : ''}
			</div>
		{/if}

		<div style="flex:1;overflow-y:auto;padding:8px 0;position:relative;">
			{#if isSearching}
				<div class="loading-overlay show"><div class="spinner"></div></div>
			{/if}
			{#each results as entry (entry.simp + entry.pinyin)}
				<DictionaryItem
					{entry}
					inStaged={isInStaged(entry)}
					inCollection={isInCollection(entry) && !isInStaged(entry)}
					ontoggle={toggleCard}
				/>
			{/each}
			{#if results.length === 0}
				<div style="padding:40px 20px;text-align:center;color:var(--label);opacity:0.8;">
					{#if searchTerm}
						<div style="font-size:1.1rem;">No results found.</div>
					{:else}
						<div style="font-family:var(--font-head);font-size:2rem;font-weight:800;margin-bottom:10px;">Type to Search</div>
						<p style="font-size:1.1rem;">Find HSK characters to add them to your collection.</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>

	{#snippet footer()}
		<div style="display:flex;justify-content:flex-end;gap:10px;width:100%;">
			<Button variant="secondary" onclick={() => modals.addCard = false}>Cancel</Button>
			<Button variant="primary" onclick={save}>Save</Button>
		</div>
	{/snippet}
</ResponsiveModal>
