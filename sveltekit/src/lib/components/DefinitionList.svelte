<script lang="ts">
	import { formatDefinitions } from '$lib/utils'

	interface Props {
		english: string
		truncate?: boolean
	}
	let { english, truncate = false }: Props = $props()

	const defs = $derived(formatDefinitions(english, truncate))
</script>

{#if defs.length}
	<ul class="definition-list">
		{#each defs as def}
			<li class="definition-item">{def}</li>
		{/each}
	</ul>
{/if}
