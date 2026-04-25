<script lang="ts">
	interface Option {
		value: string
		label: string
	}
	interface Props {
		options: Option[]
		value: string
		onchange: (value: string) => void
		class?: string
	}
	let { options, value, onchange, class: extraClass = '' }: Props = $props()
</script>

<div class="segmented-control {extraClass}">
	{#each options as opt}
		<button
			type="button"
			class="segmented-btn {value === opt.value ? 'active' : ''}"
			onclick={() => onchange(opt.value)}
		>{@html opt.label}</button>
	{/each}
</div>

<style>
	.segmented-control {
		display: flex;
	}
	.segmented-btn {
		flex: 1;
		padding: 5px 8px;
		border: 1px solid var(--border);
		border-radius: 0;
		cursor: pointer;
		font-size: 0.8rem;
		font-family: inherit;
		background: transparent;
		color: var(--ink);
		transition: background 0.15s, color 0.15s;
		white-space: nowrap;
	}
	.segmented-btn:first-child { border-radius: 5px 0 0 5px; }
	.segmented-btn:last-child  { border-radius: 0 5px 5px 0; margin-left: -1px; }
	.segmented-btn.active {
		background: var(--secondary);
		color: #fff;
		border-color: var(--secondary);
		position: relative;
		z-index: 1;
	}
</style>
