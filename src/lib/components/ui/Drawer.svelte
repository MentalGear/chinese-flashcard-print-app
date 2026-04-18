<script lang="ts">
	import * as DrawerPrimitive from './drawer/index.js'
	import type { Snippet } from 'svelte'

	interface Props {
		open?: boolean
		onOpenChange?: (v: boolean) => void
		title?: string
		children?: Snippet
		footer?: Snippet
	}
	let { open = $bindable(false), onOpenChange, title, children, footer }: Props = $props()

	function handleChange(v: boolean) {
		open = v
		onOpenChange?.(v)
	}
</script>

<DrawerPrimitive.Root bind:open onOpenChange={handleChange}>
	<DrawerPrimitive.Content class="modal-body-drawer">
		{#if title}
			<DrawerPrimitive.Header>
				<DrawerPrimitive.Title class="modal-title">{title}</DrawerPrimitive.Title>
			</DrawerPrimitive.Header>
		{/if}
		{@render children?.()}
		{#if footer}
			<DrawerPrimitive.Footer>
				{@render footer()}
			</DrawerPrimitive.Footer>
		{/if}
	</DrawerPrimitive.Content>
</DrawerPrimitive.Root>
