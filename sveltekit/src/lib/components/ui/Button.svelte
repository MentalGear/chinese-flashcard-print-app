<script lang="ts">
	import { cn } from '$lib/utils'
	interface Props {
		variant?: 'primary' | 'secondary' | 'icon' | 'icon-secondary' | 'subtle'
		class?: string
		onclick?: (e: MouseEvent) => void
		type?: 'button' | 'submit' | 'reset'
		title?: string
		disabled?: boolean
		id?: string
		children?: import('svelte').Snippet
	}
	let {
		variant = 'primary',
		class: cls = '',
		onclick,
		type = 'button',
		title,
		disabled,
		id,
		children
	}: Props = $props()

	const variantClass = $derived(({
		primary: 'btn btn-primary',
		secondary: 'btn btn-secondary',
		icon: 'btn-icon-filled',
		'icon-secondary': 'btn-icon-filled btn-icon-secondary',
		subtle: 'btn-subtle-icon'
	} as Record<string, string>)[variant] ?? 'btn btn-primary')
</script>

<button
	{id}
	{type}
	{title}
	{disabled}
	class={cn(variantClass, cls)}
	{onclick}
>
	{@render children?.()}
</button>
