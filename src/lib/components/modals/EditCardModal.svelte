<script lang="ts">
	import { modals, modalCtx, data, saveCardEdit, removeCard, toggleCardHidden } from '$lib/store.svelte'
	import { entries } from '$lib/search'
	import { formatDefinitions } from '$lib/utils'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import Textarea from '../ui/Textarea.svelte'

	const card = $derived(
		modalCtx.editCardCollectionName && modalCtx.editCardId
			? data.collections[modalCtx.editCardCollectionName]?.cards.find(
					(c) => c.id === modalCtx.editCardId
				)
			: undefined
	)

	const entry = $derived(
		card ? entries.find((e: any) => e.simp === card.simp && e.pinyin === card.pinyin) : undefined
	)

	let pinyinInput = $state('')
	let notesInput = $state('')
	let selectedDefs = $state<Set<number>>(new Set())
	let defOverrides = $state<Record<number, string>>({})

	$effect(() => {
		if (modals.editCard && card) {
			pinyinInput = card.customPinyin || card.pinyin || ''
			notesInput = card.notes || ''
			if (card.selectedDefs) {
				selectedDefs = new Set(card.selectedDefs)
			} else if (entry) {
				selectedDefs = new Set(entry.definitions.map((_: any, i: number) => i))
			} else {
				selectedDefs = new Set()
			}
			defOverrides = card.definitionOverrides ? { ...card.definitionOverrides } : {}
		}
	})

	const showPinyinReset = $derived(
		card && pinyinInput !== (card.pinyin || '') && pinyinInput !== ''
	)

	function resetPinyin() {
		if (card) pinyinInput = card.pinyin || ''
	}

	function resetDefOverride(i: number) {
		const next = { ...defOverrides }
		delete next[i]
		defOverrides = next
	}

	function toggleDef(i: number) {
		const next = new Set(selectedDefs)
		if (next.has(i)) next.delete(i)
		else next.add(i)
		selectedDefs = next
	}

	function setDefOverride(i: number, val: string) {
		defOverrides = { ...defOverrides, [i]: val }
	}

	function save() {
		if (!card || !modalCtx.editCardCollectionName) return

		const newPinyin = pinyinInput.trim()
		const updates: any = {
			customPinyin: newPinyin === card.pinyin ? '' : newPinyin,
			notes: notesInput.trim()
		}

		if (entry) {
			const selArr = Array.from(selectedDefs).sort((a, b) => a - b)
			const overrides: Record<number, string> = {}
			for (const [k, v] of Object.entries(defOverrides)) {
				const idx = Number(k)
				if (v && v !== entry.definitions[idx]) overrides[idx] = v
			}
			updates.selectedDefs = selArr
			updates.definitionOverrides = overrides

			updates.english = selArr
				.map((i) => overrides[i] || entry.definitions[i])
				.join('; ')
			if (entry.definitions.length > selArr.length) {
				updates.english += ' (...)'
			}
		}

		saveCardEdit(modalCtx.editCardCollectionName, card.id, updates)
		modals.editCard = false
	}

	function handleHideToggle() {
		if (!card || !modalCtx.editCardCollectionName) return
		if (!card.hidden) {
			// Confirm before hiding
			modalCtx.confirmTitle = 'Hide Card?'
			modalCtx.confirmDesc = 'Are you sure you want to hide this card?'
			modalCtx.confirmHanzi = card.simp
			modalCtx.confirmEnglish = card.customEnglish || card.english
			modalCtx.confirmHint =
				'You can view hidden cards later by clicking the Eye icon in the top right of the collection view.'
			modalCtx.confirmBtnLabel = 'Hide Card'
			modalCtx.confirmAction = () => {
				toggleCardHidden(modalCtx.editCardCollectionName!, card!.id)
				modals.editCard = false
			}
			modals.confirm = true
		} else {
			toggleCardHidden(modalCtx.editCardCollectionName, card.id)
			modals.editCard = false
		}
	}

	function handleDelete() {
		if (!card || !modalCtx.editCardCollectionName) return
		modalCtx.confirmTitle = 'Remove Card?'
		modalCtx.confirmDesc = 'Are you sure you want to remove from this collection?'
		modalCtx.confirmHanzi = card.simp
		modalCtx.confirmEnglish = card.customEnglish || card.english
		modalCtx.confirmHint = ''
		modalCtx.confirmBtnLabel = 'Remove'
		modalCtx.confirmAction = () => {
			removeCard(modalCtx.editCardCollectionName!, card!.id)
			modals.editCard = false
		}
		modals.confirm = true
	}
</script>

<ResponsiveModal bind:open={modals.editCard} title="Edit Card" size="md">
	{#if card}
		<div style="padding:25px;">
			<div style="text-align:center;margin-bottom:20px;">
				<div style="font-size:3rem;font-family:var(--font-chinese);">{card.simp}</div>
			</div>

			<div class="form-row">
				<label>Pinyin</label>
				<div style="position:relative;">
					<Input bind:value={pinyinInput} placeholder={card.pinyin} />
					{#if showPinyinReset}
						<button
							class="reset-btn-label"
							onclick={resetPinyin}
							title="Reset to original"
							style="position:absolute;right:8px;top:50%;transform:translateY(-50%);"
						>↺</button>
					{/if}
				</div>
			</div>

			<div class="form-row">
				<label>Notes</label>
				<Textarea bind:value={notesInput} placeholder="Optional notes…" rows={3} />
			</div>

			{#if entry}
				<div class="form-row">
					<label>Definitions</label>
					<div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
						{#each entry.definitions as def, i}
							<div style="display:flex;gap:12px;align-items:center;">
								<input
									type="checkbox"
									checked={selectedDefs.has(i)}
									onchange={() => toggleDef(i)}
									style="width:20px;height:20px;cursor:pointer;accent-color:var(--secondary);flex-shrink:0;"
								/>
								<div style="flex:1;display:flex;flex-direction:column;gap:4px;position:relative;">
									<input
										type="text"
										class="ui-input"
										value={defOverrides[i] ?? def}
										oninput={(e) => {
											const val = (e.target as HTMLInputElement).value.trim()
											if (val && val !== def) setDefOverride(i, val)
											else resetDefOverride(i)
										}}
										style="width:100%;padding-right:36px;"
									/>
									{#if defOverrides[i] && defOverrides[i] !== def}
										<button
											class="reset-btn-label"
											onclick={() => resetDefOverride(i)}
											title="Reset to original"
											style="position:absolute;right:5px;top:50%;transform:translateY(-50%);"
										>↺</button>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
			<div style="display:flex;gap:10px;align-items:center;">
				{#if card}
					<Button variant="secondary" onclick={handleHideToggle}>
						{card.hidden ? '👁 Show Card' : '🙈 Hide Card'}
					</Button>
					<Button variant="icon" onclick={handleDelete} title="Delete Card">🗑</Button>
				{/if}
			</div>
			<div style="display:flex;gap:10px;">
				<Button variant="secondary" onclick={() => modals.editCard = false}>Cancel</Button>
				<Button variant="primary" onclick={save}>Save Changes</Button>
			</div>
		</div>
	{/snippet}
</ResponsiveModal>
