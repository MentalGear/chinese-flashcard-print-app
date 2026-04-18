<script lang="ts">
	import { modals, modalCtx, archiveCollection } from '$lib/store.svelte'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	const name = $derived(modalCtx.archiveCollectionName ?? '')

	function confirm() {
		archiveCollection(name)
		modals.archiveConfirm = false
		modals.collectionName = false
	}
</script>

<ResponsiveModal bind:open={modals.archiveConfirm} title="Archive Collection?" size="sm" level={2}>
	<div style="padding:25px;text-align:center;">
		<p style="margin-bottom:20px;">Are you sure you want to archive <strong>{name}</strong>?</p>
		<div style="display:flex;gap:15px;justify-content:center;">
			<Button variant="secondary" onclick={() => modals.archiveConfirm = false}>Cancel</Button>
			<Button variant="primary" onclick={confirm}>Archive</Button>
		</div>
	</div>
</ResponsiveModal>
