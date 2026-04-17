<script lang="ts">
	import { Dialog } from 'bits-ui'
	interface Props {
		open?: boolean
		onOpenChange?: (v: boolean) => void
		size?: 'sm' | 'md' | 'lg'
		title?: string
		children?: import('svelte').Snippet
		footer?: import('svelte').Snippet
	}
	let { open = $bindable(false), onOpenChange, size = 'md', title, children, footer }: Props = $props()

	const sizeClass = $derived(({ sm: 'max-w-sm', md: 'modal-medium', lg: 'modal-large' } as Record<string, string>)[size] ?? 'modal-medium')

	function handleChange(v: boolean) {
		open = v
		onOpenChange?.(v)
	}
</script>

<Dialog.Root {open} onOpenChange={handleChange}>
	<Dialog.Portal>
		<Dialog.Overlay class="overlay open" />
		<Dialog.Content class="dialog {sizeClass}" style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) scale(1);z-index:301;">
			{#if title}
				<header class="modal-header">
					<div class="modal-header-row">
						<h2 class="modal-title">{title}</h2>
						<Dialog.Close class="modal-close">✕</Dialog.Close>
					</div>
				</header>
			{/if}
			{@render children?.()}
			{#if footer}
				<footer class="modal-footer" style="padding:15px 25px;border-top:1px solid var(--border);background:var(--card-bg);display:flex;justify-content:flex-end;gap:10px;">
					{@render footer()}
				</footer>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
