<script lang="ts">
	import { onMount } from 'svelte'
	import { onNavigate } from '$app/navigation'
	import '../app.css'
	import { initStore, ui, modals } from '$lib/store.svelte'
	import { initDictionary } from '$lib/dictionary.svelte'
	import TopBar from '$lib/components/TopBar.svelte'
	import BottomBar from '$lib/components/BottomBar.svelte'
	import PrintArea from '$lib/components/PrintArea.svelte'
	import AddCardModal from '$lib/components/modals/AddCardModal.svelte'
	import EditCardModal from '$lib/components/modals/EditCardModal.svelte'
	import ConfirmModal from '$lib/components/modals/ConfirmModal.svelte'
	import CollectionNameModal from '$lib/components/modals/CollectionNameModal.svelte'
	import ArchivedCollectionModal from '$lib/components/modals/ArchivedCollectionModal.svelte'
	import ArchiveConfirmModal from '$lib/components/modals/ArchiveConfirmModal.svelte'
	import DeleteCollectionModal from '$lib/components/modals/DeleteCollectionModal.svelte'
	import SettingsModal from '$lib/components/modals/SettingsModal.svelte'
	import PdfReadyModal from '$lib/components/modals/PdfReadyModal.svelte'
	import QuizStartModal from '$lib/components/modals/QuizStartModal.svelte'
	import QuizResultsModal from '$lib/components/modals/QuizResultsModal.svelte'

	let { children } = $props()

	onMount(() => {
		initStore()
		initDictionary()
	})

	// Close all modals and reset selection mode on navigation
	// (skip quiz-specific modals — they're managed by the quiz page itself)
	onNavigate((navigation) => {
		const skipKeys = new Set(['quizQuit', 'quizResults', 'quizStart'])
		for (const key of Object.keys(modals) as (keyof typeof modals)[]) {
			if (!skipKeys.has(key)) modals[key] = false
		}
		ui.printSelectionMode = false

		if (!document.startViewTransition) return
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve()
				await navigation.complete
			})
		})
	})
</script>

<div class="app">
	<TopBar />
	<main class="canvas" id="main-canvas">
		{@render children()}
	</main>
	<BottomBar />
</div>

<!-- Print infrastructure (always mounted, hidden off-screen) -->
<PrintArea />

<!-- PDF loading overlay -->
{#if ui.pdfLoading}
	<div id="pdf-loading-overlay" style="display:flex;">
		<div class="pdf-spinner"></div>
		<p>Generating PDF …</p>
	</div>
{/if}

<!-- All modals always mounted -->
<AddCardModal />
<EditCardModal />
<ConfirmModal />
<CollectionNameModal />
<ArchivedCollectionModal />
<ArchiveConfirmModal />
<DeleteCollectionModal />
<SettingsModal />
<PdfReadyModal />
<QuizStartModal />
<QuizResultsModal />
