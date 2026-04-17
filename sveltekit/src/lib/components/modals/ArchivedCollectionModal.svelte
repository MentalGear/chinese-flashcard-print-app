<script lang="ts">
	import { goto } from '$app/navigation'
	import { modals, modalCtx, restoreCollection, data } from '$lib/store.svelte'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	const name = $derived(modalCtx.archivedCollectionName ?? '')
	const cardCount = $derived(data.archivedCollections[name]?.cards.length ?? 0)

	function restore() {
		restoreCollection(name)
		modals.archivedOptions = false
		goto('/')
	}

	function deleteArchived() {
		modalCtx.deleteCollectionName = name
		modals.archivedOptions = false
		modals.deleteCollection = true
	}
</script>

<ResponsiveModal bind:open={modals.archivedOptions} title="Archived Collection" size="sm">
	<div style="padding:25px;text-align:center;">
		<p style="margin-bottom:20px;"><strong>{name}</strong><br>
			<span style="color:var(--label);font-size:0.9rem;">{cardCount} archived cards</span>
		</p>
		<div style="display:flex;gap:15px;justify-content:center;flex-wrap:wrap;">
			<Button variant="secondary" onclick={() => modals.archivedOptions = false}>Cancel</Button>
			<Button variant="secondary" onclick={restore}>Restore</Button>
			<Button variant="secondary" onclick={deleteArchived} class="color:var(--secondary)">Delete</Button>
		</div>
	</div>
</ResponsiveModal>
