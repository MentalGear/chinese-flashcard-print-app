<script lang="ts">
	import { page } from '$app/stores'
	import { goto } from '$app/navigation'
	import { modals } from '$lib/store.svelte'
	import PrintDropdown from './PrintDropdown.svelte'

	const isCollectionView = $derived($page.url.pathname.startsWith('/collection/'))
	const isStartView = $derived($page.url.pathname === '/')
	const collectionName = $derived(
		isCollectionView ? decodeURIComponent($page.params.name ?? '') : ''
	)
</script>

<header class="topbar">
	<button class="topbar-logo" style="background:none;border:none;cursor:pointer;" onclick={() => goto('/')}>
		Chinese Cards
	</button>

	{#if isCollectionView}
		<span class="topbar-sub">{collectionName}</span>
	{/if}

	<div style="margin-left:auto;display:flex;align-items:center;gap:10px;flex-shrink:0;">
		{#if isCollectionView}
			<PrintDropdown />
		{/if}

		{#if isStartView}
			<button class="btn btn-secondary" style="height:32px;padding:0 15px;font-size:0.85rem;" onclick={() => goto('/archive')}>
				Archive
			</button>
		{:else}
			<button class="btn btn-secondary" style="height:32px;padding:0 15px;font-size:0.85rem;" onclick={() => goto('/')}>
				Collections
			</button>
		{/if}
	</div>
</header>
