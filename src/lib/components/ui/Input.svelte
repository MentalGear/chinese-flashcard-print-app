<script lang="ts">
	interface Props {
		value?: string
		placeholder?: string
		type?: string
		id?: string
		class?: string
		style?: string
		ref?: HTMLInputElement | null
		oninput?: (e: Event) => void
		onchange?: (e: Event) => void
		onkeydown?: (e: KeyboardEvent) => void
	}
	let {
		value = $bindable(''),
		placeholder = '',
		type = 'text',
		id,
		class: cls = '',
		style,
		ref = $bindable(null),
		oninput,
		onchange,
		onkeydown,
	}: Props = $props()
</script>

<input
	{id}
	{type}
	{placeholder}
	{style}
	class="ui-input {cls}"
	bind:value
	bind:this={ref}
	{oninput}
	{onchange}
	{onkeydown}
/>
