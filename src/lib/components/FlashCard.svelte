<script lang="ts">
	import { ui, modalCtx, openModal, updatePrintSession } from '$lib/store.svelte'
	import DefinitionList from './DefinitionList.svelte'
	import type { Card } from '$lib/types'
	import { getDifficultyLabel, type LanguagePack } from '$lib/language-pack'

	const ICON_EYE_OFF = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`

	interface Props {
		card: Card
		collectionName: string
		pack: LanguagePack
		mode?: 'both' | 'front' | 'back'
		printSize?: 'a6' | 'a8'
		includeNotes?: boolean
	}
	let {
		card,
		collectionName,
		pack,
		mode = 'both',
		printSize = 'a6',
		includeNotes = false
	}: Props = $props()

	const fontSizes = $derived(pack.frontFontSize(card.front))
	const frontFontStyle = $derived(
		pack.frontFontFamily ? `font-family:${pack.frontFontFamily};` : ''
	)
	const phoneticToShow = $derived(card.customPhonetic || card.phonetic)
	const translationToShow = $derived(card.customTranslation || card.translation)
	const isSelected = $derived(ui.selectedCardIds.has(card.id))
	const hasPhonetic = $derived(!!pack.labels.phoneticField)
	const difficultyBadge = $derived(
		pack.difficultyLabel && card.difficulty != null
			? getDifficultyLabel(pack, card.difficulty)
			: ''
	)

	function openEdit() {
		if (ui.printSelectionMode) {
			toggleSelection()
			return
		}
		modalCtx.editCardId = card.id
		modalCtx.editCardCollectionName = collectionName
		openModal('editCard')
	}

	function toggleSelection() {
		if (ui.selectedCardIds.has(card.id)) {
			ui.selectedCardIds.delete(card.id)
		} else {
			ui.selectedCardIds.add(card.id)
		}
		updatePrintSession()
	}
</script>

{#if mode === 'back' && printSize === 'a8'}
	{@const defsRaw = (card.customTranslation || card.translation || '').replace(/ \(\.\.\.\)$/, '')}
	{@const defs = defsRaw.split('; ').filter((x: string) => x.trim())}
	<div class="card-wrapper mode-back">
		<div class="card" style="padding:8px;box-sizing:border-box;">
			{#if pack.difficultyLabel && card.difficulty != null}
				<div class="print-hsk-badge">{difficultyBadge}</div>
			{/if}
			<div class="a8-flashcard-back">
				{#if hasPhonetic && phoneticToShow}
					<div class="card-field" style="flex-shrink:0">
						<div class="card-field-label">{pack.labels.phoneticField}</div>
						<div class="card-field-value pinyin-value" style="font-size:2.2rem">{phoneticToShow}</div>
					</div>
					<div class="card-rule" style="flex-shrink:0"></div>
				{/if}
				<div class="a8-def-wrapper">
					<div class="a8-def-text">
						{#each defs as def, i}
							<span class="a8-def-item">{def}</span>{#if i < defs.length - 1}<span class="a8-def-bullet"> • </span>{/if}
						{/each}
					</div>
					{#if includeNotes && card.notes}<div class="a8-def-fade"></div>{/if}
				</div>
				{#if includeNotes && card.notes}
					<div class="a8-notes">
						<hr class="a8-notes-rule">
						<div class="card-sig-label">Notes</div>
						<div class="a8-notes-value">{card.notes}</div>
					</div>
				{/if}
			</div>
		</div>
	</div>

{:else if mode === 'front'}
	<div class="card-wrapper mode-front">
		<div class="card" style="padding:24px;box-sizing:border-box;">
			<div class="flashcard-front" style="display:flex;align-items:center;justify-content:center;height:100%;flex:1;">
				<div class="big-char" style="font-size:{fontSizes.print};margin:0;line-height:1;--char-count:{card.front.length};{frontFontStyle}">{card.front}</div>
			</div>
		</div>
	</div>

{:else if mode === 'back'}
	<div class="card-wrapper mode-back">
		<div class="card" style="padding:24px;box-sizing:border-box;">
			{#if pack.difficultyLabel && card.difficulty != null}
				<div class="print-hsk-badge">{difficultyBadge}</div>
			{/if}
			<div class="flashcard-back" data-difficulty={card.difficulty ?? '?'}>
				{#if hasPhonetic && phoneticToShow}
					<div class="card-field">
						<div class="card-field-label">{pack.labels.phoneticField}</div>
						<div class="card-field-value pinyin-value" style="font-size:2.2rem">{phoneticToShow}</div>
					</div>
					<div class="card-rule"></div>
				{/if}
				<div class="card-field">
					<div class="card-field-label">{pack.labels.translationField}</div>
					<div class="card-field-value english-value" style="font-size:1.3rem">
						<DefinitionList english={translationToShow} />
					</div>
				</div>
				<div class="card-rule"></div>
				<div class="card-sigs">
					{#if includeNotes && card.notes}
						<div class="card-sig">
							<div class="card-sig-label">Notes</div>
							<div class="card-sig-value" style="font-size:0.85rem;font-style:italic;min-height:40px;margin-top:4px;">{card.notes}</div>
						</div>
					{/if}
				</div>
			</div>
		</div>
	</div>

{:else}
	<div class="card-wrapper mode-both {card.hidden ? 'card-hidden' : ''}" data-id={card.id}>
		{#if ui.printSelectionMode}
			<div class="print-checkbox-wrapper show">
				<input type="checkbox" class="print-checkbox" checked={isSelected} onchange={toggleSelection}>
			</div>
		{/if}
		<div
			class="card ui-card-combined"
			onclick={openEdit}
			style="cursor:{ui.printSelectionMode ? 'default' : 'pointer'};{card.hidden ? 'opacity:0.5;' : ''}"
			role="button"
			tabindex="0"
			onkeydown={(e) => e.key === 'Enter' && openEdit()}
		>
			{#if card.hidden && ui.showHiddenCards}
				<div style="position:absolute;top:10px;left:10px;z-index:5;color:var(--secondary);background:var(--card-bg);border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px var(--shadow);">
					{@html ICON_EYE_OFF}
				</div>
			{/if}
			{#if pack.difficultyLabel && card.difficulty != null}
				<div class="hsk-badge">{difficultyBadge}</div>
			{/if}
			<div class="big-char-ui" style="font-size:{fontSizes.ui};{frontFontStyle}">{card.front}</div>
			<div class="card-rule"></div>
			{#if hasPhonetic && phoneticToShow}
				<div class="card-field">
					<div class="card-field-label">{pack.labels.phoneticField}</div>
					<div class="card-field-value" style="font-size:2rem;color:var(--primary)">{phoneticToShow}</div>
				</div>
			{/if}
			<div class="card-field">
				<div class="card-field-label">{pack.labels.translationField}</div>
				<div class="card-field-value" style="font-size:1.2rem;font-style:italic">
					<DefinitionList english={translationToShow} truncate={true} />
				</div>
			</div>
			{#if card.notes}
				<div class="card-field" style="margin-top:5px">
					<div class="card-field-label">Note</div>
					<div class="card-field-value" style="font-size:1.2rem;font-weight:normal;opacity:0.8;">{card.notes}</div>
				</div>
			{/if}
		</div>
	</div>
{/if}
