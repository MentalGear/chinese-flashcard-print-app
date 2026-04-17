<script lang="ts">
	import { onMount } from 'svelte'
	import Dialog from './ui/Dialog.svelte'
	import Drawer from './ui/Drawer.svelte'

	interface Props {
		open?: boolean
		onOpenChange?: (v: boolean) => void
		size?: 'sm' | 'md' | 'lg'
		title?: string
		children?: import('svelte').Snippet
		footer?: import('svelte').Snippet
	}
	let { open = $bindable(false), onOpenChange, size = 'md', title, children, footer }: Props = $props()

	let isMobile = $state(false)

	onMount(() => {
		const mq = window.matchMedia('(max-width: 600px)')
		isMobile = mq.matches
		mq.addEventListener('change', (e) => { isMobile = e.matches })
	})
</script>

{#if isMobile}
	<Drawer bind:open {onOpenChange} {title}>
		{@render children?.()}
		{#snippet footer()}{@render footer?.()}{/snippet}
	</Drawer>
{:else}
	<Dialog bind:open {onOpenChange} {size} {title}>
		{@render children?.()}
		{#snippet footer()}{@render footer?.()}{/snippet}
	</Dialog>
{/if}
