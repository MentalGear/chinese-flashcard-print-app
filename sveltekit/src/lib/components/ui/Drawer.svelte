<script lang="ts">
	import { Drawer } from 'vaul-svelte'
	interface Props {
		open?: boolean
		onOpenChange?: (v: boolean) => void
		title?: string
		children?: import('svelte').Snippet
		footer?: import('svelte').Snippet
	}
	let { open = $bindable(false), onOpenChange, title, children, footer }: Props = $props()

	function handleChange(v: boolean) {
		open = v
		onOpenChange?.(v)
	}
</script>

<Drawer.Root {open} onOpenChange={handleChange}>
	<Drawer.Portal>
		<Drawer.Overlay style="position:fixed;inset:0;background:rgba(40,30,25,0.65);backdrop-filter:blur(4px);z-index:300;" />
		<Drawer.Content style="position:fixed;bottom:0;left:0;right:0;background:var(--card-bg);border-radius:16px 16px 0 0;padding:16px;z-index:301;max-height:90vh;overflow-y:auto;">
			<div style="width:48px;height:4px;background:var(--border);border-radius:4px;margin:0 auto 16px;"></div>
			{#if title}
				<h2 class="modal-title" style="margin-bottom:16px;text-align:center;">{title}</h2>
			{/if}
			{@render children?.()}
			{#if footer}
				<div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border);">
					{@render footer()}
				</div>
			{/if}
		</Drawer.Content>
	</Drawer.Portal>
</Drawer.Root>
