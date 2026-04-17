<script lang="ts">
	interface Option { value: string; label: string }
	interface Props {
		options: Option[]
		value?: string
		id?: string
		class?: string
		style?: string
		onchange?: (e: Event) => void
	}
	let { options, value = $bindable(''), id, class: cls = '', style, onchange }: Props = $props()
</script>

<select {id} class="ui-input {cls}" {style} bind:value {onchange}>
	{#each options as opt}
		<option value={opt.value}>{opt.label}</option>
	{/each}
</select>
