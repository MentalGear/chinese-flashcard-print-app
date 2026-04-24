<script lang="ts">
	import { modals, modalCtx } from '$lib/store.svelte'
	import { openPdf, downloadPdfFile, sharePdf } from '$lib/print'
	import { isIOS } from '$lib/utils'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'

	const url = $derived(modalCtx.pdfBlobUrl ?? '')
	const ios = isIOS()
	const canShare = typeof navigator !== 'undefined' && !!navigator.share

	function open() { openPdf(url); modals.pdfReady = false }
	function download() { downloadPdfFile(url); modals.pdfReady = false }
	async function share() { await sharePdf(url); modals.pdfReady = false }
</script>

<ResponsiveModal bind:open={modals.pdfReady} title="Your PDF is ready" size="sm">
	<div style="padding:25px;text-align:center;">
		{#if ios}
			<p style="margin:0 0 16px;font-size:14px;color:var(--label);line-height:1.55;padding:10px 14px;background:var(--bg);border-radius:8px;border:1px solid var(--border);">
				For Printing on iOS: Select <strong>"Send PDF …"</strong> and scroll down to the <strong>"Print"</strong> action.
			</p>
		{/if}
		<div style="display:flex;flex-direction:column;gap:10px;">
			<Button variant="primary" onclick={open} style="width:100%;justify-content:center;">Open PDF</Button>
			<Button variant="secondary" onclick={download} style="width:100%;justify-content:center;">Download PDF</Button>
			{#if canShare}
				<Button variant="secondary" onclick={share} style="width:100%;justify-content:center;">Send PDF …</Button>
			{/if}
		</div>
	</div>

	{#snippet footer()}
		<div style="width:100%;display:flex;justify-content:flex-end;">
			<Button variant="secondary" onclick={() => modals.pdfReady = false}>Done</Button>
		</div>
	{/snippet}
</ResponsiveModal>
