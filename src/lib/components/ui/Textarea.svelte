<script lang="ts">
	interface Props {
		value?: string
		placeholder?: string
		id?: string
		class?: string
		style?: string
		rows?: number
	}
	let { value = $bindable(''), placeholder = '', id, class: cls = '', style, rows }: Props = $props()
</script>

<textarea {id} {placeholder} {style} {rows} class="ui-input {cls}" bind:value></textarea>
