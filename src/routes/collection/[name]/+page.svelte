<script lang="ts">
	import { page } from '$app/stores'
	import { goto } from '$app/navigation'
	import { browser } from '$app/environment'
	import { data, ui, modalCtx, openModal, appReady } from '$lib/store.svelte'
	import CollectionListView from '$lib/components/CollectionListView.svelte'
	import Button from '$lib/components/ui/Button.svelte'

	const ICON_EYE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
	const ICON_EYE_OFF = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
	const ICON_EDIT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`

	const name = $derived(decodeURIComponent($page.params.name))
	const collection = $derived(data.collections[name])
	const cards = $derived(collection?.cards ?? [])
	const totalCount = $derived(cards.length)
	const hiddenCount = $derived(cards.filter((c) => c.hidden).length)

	const countText = $derived(
		ui.showHiddenCards
			? 'Show Active Cards'
			: hiddenCount > 0
				? `${totalCount} cards (${hiddenCount} hidden)`
				: `${totalCount} cards`
	)

	$effect(() => {
		if (browser && appReady.initialized && name && !data.collections[name]) {
			goto('/')
		}
	})

	// Auto-switch off hidden mode when no hidden cards remain
	$effect(() => {
		if (ui.showHiddenCards && hiddenCount === 0) {
			ui.showHiddenCards = false
		}
	})

	// Reset hidden cards mode when leaving this collection
	$effect(() => {
		name // track current collection
		return () => { ui.showHiddenCards = false }
	})

	function editCollection() {
		modalCtx.collectionModalName = name
		modalCtx.collectionModalCurrentName = name
		openModal('collectionName')
	}

	function toggleHidden() {
		ui.showHiddenCards = !ui.showHiddenCards
	}
</script>

<section id="collection-view" class="view-section">
	<div class="collection-view-header">
		<button class="btn-back-icon" onclick={() => goto('/')} title="Back to Collections">←</button>
		<button class="collection-title-clickable section-title" onclick={editCollection}>
			<span id="collection-title-text">{name}</span>
			<span class="edit-icon-small">{@html ICON_EDIT}</span>
		</button>
		<div style="margin-left:auto;display:flex;align-items:center;gap:15px;">
			<div id="card-count" style="font-size:0.9rem;color:var(--label);font-weight:600;">{countText}</div>
			{#if hiddenCount > 0}
				<button
					class="btn-icon-filled {ui.showHiddenCards ? 'toggle-active' : ''}"
					style="width:38px;height:38px;"
					onclick={toggleHidden}
					title={ui.showHiddenCards ? 'Show active cards' : 'Show hidden cards'}
				>
					{@html ui.showHiddenCards ? ICON_EYE : ICON_EYE_OFF}
				</button>
			{/if}
		</div>
	</div>

	{#if collection}
		<CollectionListView {name} {collection} />
	{/if}
</section>
