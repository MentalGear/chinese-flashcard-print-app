<script lang="ts">
	import { modals, modalCtx, data, saveCardEdit, removeCard, toggleCardHidden, openModal } from '$lib/store.svelte'
	import { getPack } from '$lib/language-packs'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import Textarea from '../ui/Textarea.svelte'

	const pack = $derived(
		getPack(
			(modalCtx.editCardCollectionName && data.collections[modalCtx.editCardCollectionName]?.lang) || 'chinese'
		)
	)

	const card = $derived(
		modalCtx.editCardCollectionName && modalCtx.editCardId
			? data.collections[modalCtx.editCardCollectionName]?.cards.find(
					(c) => c.id === modalCtx.editCardId
				)
			: undefined
	)

	const entry = $derived(
		card ? pack.getEntry(card.front, card.phonetic) : undefined
	)

	let phoneticInput = $state('')
	let notesInput = $state('')
	let selectedDefs = $state<Set<number>>(new Set())
	let defOverrides = $state<Record<number, string>>({})

	$effect(() => {
		if (modals.editCard && card) {
			phoneticInput = card.customPhonetic || card.phonetic || ''
			notesInput = card.notes || ''
			if (card.selectedDefs) {
				selectedDefs = new Set(card.selectedDefs)
			} else if (entry) {
				selectedDefs = new Set(entry.translations.map((_: string, i: number) => i))
			} else {
				selectedDefs = new Set()
			}
			defOverrides = card.definitionOverrides ? { ...card.definitionOverrides } : {}
		}
	})

	const showPhoneticReset = $derived(
		card && phoneticInput !== (card.phonetic || '') && phoneticInput !== ''
	)

	function resetPhonetic() {
		if (card) phoneticInput = card.phonetic || ''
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

		const newPhonetic = phoneticInput.trim()
		const updates: any = {
			customPhonetic: newPhonetic === card.phonetic ? '' : newPhonetic,
			notes: notesInput.trim()
		}

		if (entry) {
			const selArr = Array.from(selectedDefs).sort((a, b) => a - b)
			const overrides: Record<number, string> = {}
			for (const [k, v] of Object.entries(defOverrides)) {
				const idx = Number(k)
				if (v && v !== entry.translations[idx]) overrides[idx] = v
			}
			updates.selectedDefs = selArr
			updates.definitionOverrides = overrides

			updates.translation = selArr
				.map((i) => overrides[i] || entry.translations[i])
				.join('; ')
			if (entry.translations.length > selArr.length) {
				updates.translation += ' (...)'
			}
		}

		saveCardEdit(modalCtx.editCardCollectionName, card.id, updates)
		modals.editCard = false
	}

	function handleHideToggle() {
		if (!card || !modalCtx.editCardCollectionName) return
		if (!card.hidden) {
			modalCtx.confirmTitle = 'Hide Card?'
			modalCtx.confirmDesc = 'Are you sure you want to hide this card?'
			modalCtx.confirmFront = card.front
			modalCtx.confirmTranslation = card.customTranslation || card.translation
			modalCtx.confirmHint =
				'You can view hidden cards later by clicking the Eye icon in the top right of the collection view.'
			modalCtx.confirmBtnLabel = 'Hide Card'
			modalCtx.confirmAction = () => {
				toggleCardHidden(modalCtx.editCardCollectionName!, card!.id)
			}
			openModal('confirm')
		} else {
			toggleCardHidden(modalCtx.editCardCollectionName, card.id)
			modals.editCard = false
		}
	}

	function handleDelete() {
		if (!card || !modalCtx.editCardCollectionName) return
		modalCtx.confirmTitle = 'Remove Card?'
		modalCtx.confirmDesc = 'Are you sure you want to remove from this collection?'
		modalCtx.confirmFront = card.front
		modalCtx.confirmTranslation = card.customTranslation || card.translation
		modalCtx.confirmHint = ''
		modalCtx.confirmBtnLabel = 'Remove'
		modalCtx.confirmAction = () => {
			removeCard(modalCtx.editCardCollectionName!, card!.id)
		}
		openModal('confirm')
	}
</script>

<ResponsiveModal bind:open={modals.editCard} title="Edit Card" size="md">
	{#if card}
		<div style="padding:25px;">
			<div style="text-align:center;margin-bottom:20px;">
				<div style="font-size:3rem;{pack.frontFontFamily ? `font-family:${pack.frontFontFamily};` : ''}">{card.front}</div>
			</div>

			{#if pack.labels.phoneticField}
				<div class="form-row">
					<label>{pack.labels.phoneticField}</label>
					<div style="position:relative;">
						<Input bind:value={phoneticInput} placeholder={card.phonetic} />
						{#if showPhoneticReset}
							<button
								class="reset-btn-label"
								onclick={resetPhonetic}
								title="Reset to original"
								style="position:absolute;right:8px;top:50%;transform:translateY(-50%);"
							>↺</button>
						{/if}
					</div>
				</div>
			{/if}

			<div class="form-row">
				<label>Notes</label>
				<Textarea bind:value={notesInput} placeholder="Optional notes…" rows={3} />
			</div>

			{#if entry}
				<div class="form-row">
					<label>{pack.labels.translationField}</label>
					<div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
						{#each entry.translations as def, i}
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
