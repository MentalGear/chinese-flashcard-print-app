<script lang="ts">
	import { goto } from '$app/navigation'
	import { modals, modalCtx, data, createCollection, renameCollection, duplicateCollection, openModal } from '$lib/store.svelte'
	import { PACKS } from '$lib/language-packs'
	import ResponsiveModal from '../ResponsiveModal.svelte'
	import Button from '../ui/Button.svelte'
	import Input from '../ui/Input.svelte'
	import SegmentedControl from '../ui/SegmentedControl.svelte'

	const isRename = $derived(modalCtx.collectionModalName !== null)
	const title = $derived(isRename ? 'Edit Collection' : 'New Collection')

	let nameInput = $state('')
	let langInput = $state('chinese')

	$effect(() => {
		if (modals.collectionName) {
			nameInput = modalCtx.collectionModalCurrentName ?? ''
			langInput = modalCtx.collectionModalLang ?? 'chinese'
		}
	})

	const langOptions = Object.values(PACKS).map(p => ({ value: p.id, label: p.name }))

	function save() {
		const trimmed = nameInput.trim()
		if (!trimmed) return
		if (trimmed.includes('/')) {
			alert("Collection names cannot contain '/'.")
			return
		}
		if (isRename && modalCtx.collectionModalName) {
			const ok = renameCollection(modalCtx.collectionModalName, trimmed)
			if (!ok) { alert('A collection with that name already exists.'); return }
			if (modalCtx.collectionModalName !== trimmed) {
				goto('/collection/' + encodeURIComponent(trimmed))
			}
		} else {
			if (data.collections[trimmed]) { alert('A collection with that name already exists.'); return }
			createCollection(trimmed, langInput)
			goto('/collection/' + encodeURIComponent(trimmed))
		}
		modals.collectionName = false
	}

	function duplicate() {
		if (!modalCtx.collectionModalName) return
		const newName = duplicateCollection(modalCtx.collectionModalName)
		modals.collectionName = false
		goto('/collection/' + encodeURIComponent(newName))
	}

	function archive() {
		modalCtx.archiveCollectionName = modalCtx.collectionModalName
		openModal('archiveConfirm')
	}

	function deleteColl() {
		modalCtx.deleteCollectionName = modalCtx.collectionModalName
		openModal('deleteCollection')
	}

	function handleKey(e: KeyboardEvent) {
		if (e.key === 'Enter') save()
	}
</script>

<ResponsiveModal bind:open={modals.collectionName} {title} size="md">
	<div style="padding:25px;">
		<div class="form-row">
			<label>Collection Name</label>
			<Input bind:value={nameInput} placeholder="My New Collection…" autofocus onkeydown={handleKey} />
		</div>
		{#if !isRename}
			<div class="form-row" style="margin-top:16px;">
				<label>Language</label>
				<SegmentedControl
					options={langOptions}
					value={langInput}
					onchange={(v) => { langInput = v }}
				/>
			</div>
		{/if}
	</div>

	{#snippet footer()}
		<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;width:100%;">
			<div style="display:flex;gap:10px;flex-wrap:wrap;">
				{#if isRename}
					<Button variant="secondary" onclick={archive}>Archive</Button>
					<Button variant="secondary" onclick={duplicate}>Duplicate</Button>
					<Button variant="secondary" onclick={deleteColl} style="color:var(--secondary)">Delete</Button>
				{/if}
			</div>
			<div style="display:flex;gap:10px;margin-left:auto;">
				<Button variant="secondary" onclick={() => modals.collectionName = false}>Cancel</Button>
				<Button variant="primary" onclick={save}>Save</Button>
			</div>
		</div>
	{/snippet}
</ResponsiveModal>
