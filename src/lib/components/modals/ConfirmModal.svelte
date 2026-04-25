<script lang="ts">
	import { modals, modalCtx } from '$lib/store.svelte'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	function confirm() {
		modalCtx.confirmAction?.()
		modals.confirm = false
	}
	function cancel() {
		modals.confirm = false
		modalCtx.confirmAction = null
	}
</script>

<ResponsiveModal bind:open={modals.confirm} title={modalCtx.confirmTitle} size="sm" level={2}>
	<div style="padding:25px;text-align:center;">
		<p>{modalCtx.confirmDesc}</p>
		{#if modalCtx.confirmFront}
			<div style="font-size:2.5rem;margin-top:15px;color:var(--primary);font-family:var(--font-head);">{modalCtx.confirmFront}</div>
		{/if}
		{#if modalCtx.confirmTranslation}
			<div style="font-size:1.2rem;font-style:italic;color:var(--secondary);">{modalCtx.confirmTranslation}</div>
		{/if}
		{#if modalCtx.confirmHint}
			<p style="font-size:0.85rem;color:var(--label);margin-top:20px;">{modalCtx.confirmHint}</p>
		{/if}
		<div style="display:flex;gap:15px;justify-content:center;margin-top:20px;">
			<Button variant="secondary" onclick={cancel}>Cancel</Button>
			<Button variant="primary" onclick={confirm}>{modalCtx.confirmBtnLabel}</Button>
		</div>
	</div>
</ResponsiveModal>
