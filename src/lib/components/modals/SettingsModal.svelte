<script lang="ts">
	import { ui, modals } from '$lib/store.svelte'
	import { applyTheme } from '$lib/theme'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Select from '../ui/Select.svelte'

	const themeOptions = [
		{ value: 'aged-paper', label: 'Aged Paper' },
		{ value: 'antique', label: 'Antique Paper' },
		{ value: 'warm-sepia', label: 'Warm Sepia' }
	]

	function handleTheme(e: Event) {
		const val = (e.target as HTMLSelectElement).value
		ui.theme = val
		applyTheme(val)
		localStorage.setItem('chinese-flashcards-theme', val)
	}
</script>

<ResponsiveModal bind:open={modals.settings} title="Settings" size="md">
	<div style="padding:25px;">
		<div class="form-row">
			<label>Color Theme</label>
			<Select options={themeOptions} value={ui.theme} onchange={handleTheme} />
		</div>
	</div>
	{#snippet footer()}
		<Button variant="primary" onclick={() => modals.settings = false}>Close</Button>
	{/snippet}
</ResponsiveModal>
