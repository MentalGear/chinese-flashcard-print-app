<script lang="ts">
	interface Props {
		value?: string
		placeholder?: string
		type?: string
		id?: string
		class?: string
		style?: string
		oninput?: (e: Event) => void
		onchange?: (e: Event) => void
		onkeydown?: (e: KeyboardEvent) => void
		autofocus?: boolean
	}
	let {
		value = $bindable(''),
		placeholder = '',
		type = 'text',
		id,
		class: cls = '',
		style,
		oninput,
		onchange,
		onkeydown,
		autofocus
	}: Props = $props()
</script>

<input
	{id}
	{type}
	{placeholder}
	{style}
	{autofocus}
	class="ui-input {cls}"
	bind:value
	{oninput}
	{onchange}
	{onkeydown}
/>
