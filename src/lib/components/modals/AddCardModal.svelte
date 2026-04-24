<script lang="ts">
	import { page } from '$app/stores'
	import { modals, modalCtx, data, commitAddCards } from '$lib/store.svelte'
	import { search, getStatistics } from '$lib/search'
	import { generateId } from '$lib/utils'
	import type { Card } from '$lib/types'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import Select from '../ui/Select.svelte'
	import DictionaryItem from '../DictionaryItem.svelte'

	const collectionName = $derived(
		$page.params.name ? decodeURIComponent($page.params.name) : (modalCtx.editCardCollectionName ?? '')
	)

	let searchTerm = $state('')
	let hskFilter = $state<'all' | number>('all')
	let results = $state<any[]>([])
	let stagedCards = $state<Card[]>([])

	const hskOptions = [
		{ value: 'all', label: 'All HSK' },
		{ value: '1', label: 'HSK 1' },
		{ value: '2', label: 'HSK 2' },
		{ value: '3', label: 'HSK 3' },
		{ value: '4', label: 'HSK 4' },
		{ value: '5', label: 'HSK 5' },
		{ value: '6', label: 'HSK 6' }
	]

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
		// Track searchTerm + hskFilter reactively
		const term = searchTerm
		const filter = hskFilter
		clearTimeout(debounceTimer)
		debounceTimer = setTimeout(() => {
			runSearch()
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

	function handleHskChange(e: Event) {
		const val = (e.target as HTMLSelectElement).value
		hskFilter = val === 'all' ? 'all' : parseInt(val, 10)
	}
</script>

<ResponsiveModal bind:open={modals.addCard} title="Add Cards" size="lg">
	<div style="display:flex;flex-direction:column;height:70vh;min-height:400px;">
		<div style="padding:16px 20px;display:flex;gap:12px;align-items:center;border-bottom:1px solid var(--border);">
			<Input
				bind:value={searchTerm}
				placeholder="Search characters, pinyin, or meaning…"
				autofocus
				style="flex:1;"
			/>
			<Select options={hskOptions} value={String(hskFilter)} onchange={handleHskChange} />
		</div>

		{#if addedCount > 0}
			<div style="padding:8px 20px;background:var(--bg);border-bottom:1px solid var(--border);font-size:0.85rem;color:var(--secondary);font-weight:600;">
				{addedCount} card{addedCount === 1 ? '' : 's'} added
			</div>
		{/if}

		<div style="flex:1;overflow-y:auto;padding:8px 0;">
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
