<script lang="ts">
	import { goto } from '$app/navigation'
	import { page } from '$app/stores'
	import { modals, modalCtx, deleteCollection } from '$lib/store.svelte'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	const name = $derived(modalCtx.deleteCollectionName ?? '')

	function confirm() {
		const currentName = decodeURIComponent($page.params.name ?? '')
		deleteCollection(name)
		modals.deleteCollection = false
		modals.collectionName = false
		modals.archivedOptions = false
		if (currentName === name) goto('/')
	}
</script>

<ResponsiveModal bind:open={modals.deleteCollection} title="Delete Collection?" size="sm" level={2}>
	<div style="padding:25px;text-align:center;">
		<p style="margin-bottom:20px;">Are you sure you want to delete <strong>{name}</strong>? This cannot be undone.</p>
		<div style="display:flex;gap:15px;justify-content:center;">
			<Button variant="secondary" onclick={() => modals.deleteCollection = false}>Cancel</Button>
			<Button variant="primary" onclick={confirm}>Delete</Button>
		</div>
	</div>
</ResponsiveModal>
