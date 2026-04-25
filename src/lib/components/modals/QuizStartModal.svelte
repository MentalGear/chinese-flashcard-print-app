<script lang="ts">
	import { modals, quizConfig, quizSession, data, saveQuizConfig } from '$lib/store.svelte'
	import { getPack } from '$lib/language-packs'
	import { buildSession } from '$lib/quiz'
	import { goto } from '$app/navigation'
	import { page } from '$app/stores'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import * as Switch from '$lib/components/ui/switch/index.ts'
	import SegmentedControl from '../ui/SegmentedControl.svelte'

	const MAX = 40

	const poolSize = $derived.by(() => {
		if (quizConfig.collectionName === 'all') {
			const total = Object.values(data.collections).flatMap(c => c.cards).filter(c => !c.hidden).length
			return Math.min(total, MAX)
		}
		const col = data.collections[quizConfig.collectionName]
		return Math.min(col?.cards.filter(c => !c.hidden).length ?? 0, MAX)
	})

	// Determine whether phonetic answer type is available for current selection
	const showPhonetic = $derived.by(() => {
		if (quizConfig.collectionName === 'all') {
			return Object.values(data.collections).some(c => !!getPack(c.lang ?? 'chinese').scorePhonetic)
		}
		const col = data.collections[quizConfig.collectionName]
		return col ? !!getPack(col.lang ?? 'chinese').scorePhonetic : false
	})

	// Reset answerType if the selected type isn't valid for the current pack
	$effect(() => {
		if (!showPhonetic && quizConfig.answerType === 'phonetic') {
			quizConfig.answerType = 'translation'
		}
	})

	// Local string state for the select, since HTML option values are always strings
	let itemFractionStr = $state(String(quizConfig.itemFraction))

	$effect(() => {
		itemFractionStr = String(quizConfig.itemFraction)
	})

	function onItemFractionChange(e: Event) {
		const val = (e.target as HTMLSelectElement).value
		itemFractionStr = val
		if (val === 'all') {
			quizConfig.itemFraction = 'all'
		} else {
			quizConfig.itemFraction = Number(val)
		}
	}

	const collectionOptions = $derived.by(() => {
		const totalNonHidden = Object.values(data.collections)
			.flatMap(c => c.cards)
			.filter(c => !c.hidden).length
		const all = { value: 'all', label: `All Collections (${totalNonHidden} cards)` }
		const perCollection = Object.entries(data.collections).map(([name, col]) => {
			const count = col.cards.filter(c => !c.hidden).length
			return { value: name, label: `${name} (${count} cards)` }
		})
		return [all, ...perCollection]
	})

	const itemCountOptions = $derived.by(() => {
		const opts: { value: string; label: string }[] = []
		opts.push({ value: 'all', label: `All (${Math.min(poolSize, MAX)})` })
		const half = Math.min(Math.floor(poolSize / 2), MAX)
		if (half > 0) opts.push({ value: '0.5', label: `Half (${half})` })
		const third = Math.min(Math.floor(poolSize / 3), MAX)
		if (third > 0) opts.push({ value: '0.333', label: `Third (${third})` })
		const fifth = Math.min(Math.floor(poolSize / 5), MAX)
		if (fifth > 0) opts.push({ value: '0.2', label: `Fifth (${fifth})` })
		return opts
	})

	// When collection changes, reset itemFraction if the current option is no longer available
	$effect(() => {
		const availableValues = itemCountOptions.map(o => o.value)
		if (!availableValues.includes(itemFractionStr)) {
			itemFractionStr = 'all'
			quizConfig.itemFraction = 'all'
		}
	})

	const answerOptions = $derived.by(() => {
		const opts: { value: string; label: string }[] = []
		if (showPhonetic) opts.push({ value: 'phonetic', label: 'Phonetic' })
		opts.push({ value: 'translation', label: 'Translation' })
		opts.push({ value: 'both', label: 'Both' })
		return opts
	})

	function startQuiz() {
		saveQuizConfig()
		quizSession.active = buildSession(quizConfig, data.collections, $page.url.pathname)
		modals.quizStart = false
		goto('/quiz')
	}
</script>

<ResponsiveModal bind:open={modals.quizStart} title="Quiz" size="md">
	<div class="modal-body" style="padding: 20px 24px; display: flex; flex-direction: column; gap: 20px;">

		<!-- Collection -->
		<div class="form-row">
			<label>Collection</label>
			<select class="ui-input" bind:value={quizConfig.collectionName}>
				{#each collectionOptions as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			</select>
		</div>

		<!-- Cards -->
		<div class="form-row">
			<label>Cards</label>
			<select class="ui-input" value={itemFractionStr} onchange={onItemFractionChange}>
				{#each itemCountOptions as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			</select>
		</div>

		<!-- Mode -->
		<div class="form-row">
			<label>Mode</label>
			<SegmentedControl
				options={[
					{ value: 'multiple-choice', label: 'Multiple Choice' },
					{ value: 'writing', label: 'Writing' },
					{ value: 'both', label: 'Both' }
				]}
				value={quizConfig.mode}
				onchange={(v) => { quizConfig.mode = v as typeof quizConfig.mode }}
			/>
		</div>

		<!-- Answer -->
		<div class="form-row">
			<label>Answer</label>
			<SegmentedControl
				options={answerOptions}
				value={quizConfig.answerType}
				onchange={(v) => { quizConfig.answerType = v as typeof quizConfig.answerType }}
			/>
		</div>

		<!-- Repeat wrong -->
		<div style="display: flex; align-items: center; justify-content: space-between;">
			<label style="margin: 0;">Repeat wrong answers</label>
			<Switch.Root bind:checked={quizConfig.repeatWrong} />
		</div>

	</div>

	{#snippet footer()}
		<button class="btn btn-secondary" onclick={() => modals.quizStart = false}>Cancel</button>
		<button class="btn btn-primary" disabled={poolSize === 0} onclick={startQuiz}>Start Quiz →</button>
	{/snippet}
</ResponsiveModal>
