<script lang="ts">
	import * as DialogPrimitive from './dialog/index.js'
	import type { Snippet } from 'svelte'

	interface Props {
		open?: boolean
		onOpenChange?: (v: boolean) => void
		size?: 'sm' | 'md' | 'lg'
		title?: string
		children?: Snippet
		footer?: Snippet
	}
	let { open = $bindable(false), onOpenChange, size = 'md', title, children, footer }: Props = $props()

	const sizeClass = $derived(
		({ sm: 'modal-small', md: 'modal-medium', lg: 'modal-large' } as Record<string, string>)[size] ?? 'modal-medium'
	)

	function handleChange(v: boolean) {
		open = v
		onOpenChange?.(v)
	}
</script>

<DialogPrimitive.Root bind:open onOpenChange={handleChange}>
	<DialogPrimitive.Content
		class="dialog {sizeClass}"
		showCloseButton={false}
	>
		{#if title}
			<header class="modal-header">
				<div class="modal-header-row">
					<h2 class="modal-title">{title}</h2>
					<DialogPrimitive.Close>
						{#snippet child({ props })}
							<button class="modal-close" {...props}>✕</button>
						{/snippet}
					</DialogPrimitive.Close>
				</div>
			</header>
		{/if}
		<div class="modal-body">
			{@render children?.()}
		</div>
		{#if footer}
			<footer class="modal-footer" style="padding:15px 25px;border-top:1px solid var(--border);background:var(--card-bg);display:flex;justify-content:flex-end;gap:10px;">
				{@render footer()}
			</footer>
		{/if}
	</DialogPrimitive.Content>
</DialogPrimitive.Root>
