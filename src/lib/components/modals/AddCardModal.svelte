<script lang="ts">
	import { page } from '$app/stores'
	import { modals, modalCtx, data, commitAddCards } from '$lib/store.svelte'
	import { getPack } from '$lib/language-packs'
	import { generateId } from '$lib/utils'
	import type { Card } from '$lib/types'
	import type { DictEntry } from '$lib/language-pack'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import DictionaryItem from '../DictionaryItem.svelte'
	import SegmentedControl from '../ui/SegmentedControl.svelte'

	const collectionName = $derived(
		$page.params.name ? decodeURIComponent($page.params.name) : (modalCtx.editCardCollectionName ?? '')
	)

	const pack = $derived(getPack(data.collections[collectionName]?.lang ?? 'chinese'))

	let searchTerm = $state('')
	let difficultyFilter = $state('all')
	let results = $state<DictEntry[]>([])
	let stagedCards = $state<Card[]>([])
	let isSearching = $state(false)
	let searchInputRef = $state<HTMLInputElement | null>(null)

	const difficultyOptions = $derived.by(() => {
		const base = [{ value: 'all', label: 'All' }]
		if (!pack.difficultyBands) return base
		return [...base, ...pack.difficultyBands.map(b => ({ value: b.value, label: b.label }))]
	})

	const collectionCardIds = $derived(
		new Set(
			(collectionName && data.collections[collectionName]?.cards.map((c) => c.id)) || []
		)
	)

	const collectionKeys = $derived(
		new Set(
			(collectionName && data.collections[collectionName]?.cards.map((c) => c.front + '|' + c.phonetic)) || []
		)
	)

	// Reset and init when modal opens; focus the search input
	$effect(() => {
		if (modals.addCard && collectionName) {
			stagedCards = JSON.parse(JSON.stringify(data.collections[collectionName]?.cards ?? []))
			searchTerm = ''
			difficultyFilter = 'all'
			results = []
			isSearching = false
			setTimeout(() => searchInputRef?.focus(), 80)
		}
	})

	// Debounced search
	let debounceTimer: ReturnType<typeof setTimeout>
	let searchRunId = 0
	$effect(() => {
		const term = searchTerm
		const filter = difficultyFilter
		const currentPack = pack
		clearTimeout(debounceTimer)
		if (!term.trim()) {
			results = []
			isSearching = false
			return
		}
		isSearching = true
		debounceTimer = setTimeout(() => {
			const runId = ++searchRunId
			setTimeout(() => {
				if (runId !== searchRunId) return
				let res = currentPack.search(term.trim(), 200)
				if (filter !== 'all') {
					const lvl = Number(filter) || filter
					res = res.filter((e) => String(e.difficulty) === String(lvl))
				}
				results = res.slice(0, 100)
				isSearching = false
			}, 0)
		}, 200)
		return () => clearTimeout(debounceTimer)
	})

	function entryKey(entry: DictEntry) {
		return entry.front + '|' + entry.phonetic
	}

	function isInStaged(entry: DictEntry) {
		return stagedCards.some((c) => c.front === entry.front && c.phonetic === entry.phonetic)
	}

	function isInCollection(entry: DictEntry) {
		return collectionKeys.has(entryKey(entry))
	}

	function toggleCard(entry: DictEntry) {
		const idx = stagedCards.findIndex(
			(c) => c.front === entry.front && c.phonetic === entry.phonetic
		)
		if (idx !== -1) {
			stagedCards = stagedCards.filter((_, i) => i !== idx)
		} else {
			const defsToShow = entry.translations.slice(0, 5)
			let translation = defsToShow.join('; ')
			if (entry.translations.length > 5) translation += ' (...)'
			stagedCards = [
				...stagedCards,
				{
					id: generateId(),
					front: entry.front,
					phonetic: entry.phonetic,
					translation,
					difficulty: entry.difficulty,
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
				bind:ref={searchInputRef}
				placeholder={pack.labels.searchPlaceholder}
				style="width:100%;"
			/>
			{#if pack.difficultyBands && pack.difficultyBands.length > 0}
				<SegmentedControl
					options={difficultyOptions}
					value={difficultyFilter}
					onchange={(v) => { difficultyFilter = v }}
				/>
			{/if}
		</div>

		{#if searchTerm.trim() && !isSearching && results.length > 0}
			<div class="search-banner">
				{results.length} result{results.length === 1 ? '' : 's'} for "{searchTerm.trim()}"{difficultyFilter !== 'all' && pack.difficultyLabel ? ` in ${pack.difficultyLabel} ${difficultyFilter}` : ''}
			</div>
		{/if}

		<div style="flex:1;overflow-y:auto;padding:8px 0;position:relative;">
			{#if isSearching}
				<div class="loading-overlay show"><div class="spinner"></div></div>
			{/if}
			{#each results as entry (entryKey(entry))}
				<DictionaryItem
					{entry}
					{pack}
					inStaged={isInStaged(entry)}
					inCollection={isInCollection(entry) && !isInStaged(entry)}
					ontoggle={toggleCard}
				/>
			{/each}
			{#if !isSearching && results.length === 0}
				<div style="padding:40px 20px;text-align:center;color:var(--label);opacity:0.8;">
					{#if searchTerm.trim()}
						<div style="font-size:1.1rem;">No results found{difficultyFilter !== 'all' && pack.difficultyLabel ? ` in ${pack.difficultyLabel} ${difficultyFilter}` : ''}.</div>
					{:else}
						<div style="font-family:var(--font-head);font-size:2rem;font-weight:800;margin-bottom:10px;">{pack.labels.emptyStateTitle}</div>
						<p style="font-size:1.1rem;">{pack.labels.emptyStateBody}</p>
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
