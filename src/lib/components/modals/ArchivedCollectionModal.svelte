<script lang="ts">
	import { modals, modalCtx, restoreCollection, data, openModal } from '$lib/store.svelte'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	const name = $derived(modalCtx.archivedCollectionName ?? '')
	const cardCount = $derived(data.archivedCollections[name]?.cards.length ?? 0)

	function restore() {
		restoreCollection(name)
		modals.archivedOptions = false
	}

	function deleteArchived() {
		modalCtx.deleteCollectionName = name
		openModal('deleteCollection')
	}
</script>

<ResponsiveModal bind:open={modals.archivedOptions} title="Archived Collection" size="sm">
	<div style="padding:25px;text-align:center;">
		<p><strong>{name}</strong><br>
			<span style="color:var(--label);font-size:0.9rem;">{cardCount} archived cards</span>
		</p>
	</div>

	{#snippet footer()}
		<div style="display:flex;gap:10px;width:100%;justify-content:flex-end;">
			<Button variant="secondary" onclick={() => modals.archivedOptions = false}>Cancel</Button>
			<Button variant="secondary" onclick={restore}>Restore</Button>
			<Button variant="secondary" onclick={deleteArchived} style="color:var(--secondary)">Delete</Button>
		</div>
	{/snippet}
</ResponsiveModal>
