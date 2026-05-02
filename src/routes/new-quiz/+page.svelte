<script lang="ts">
	import { onMount } from 'svelte'
	import { fade, fly } from 'svelte/transition'
	import { goto } from '$app/navigation'
	import * as Dialog from '$lib/components/ui/dialog/index.js'
	import { buttonVariants } from '$lib/components/ui/button/index.js'

	import Flashcard from '$lib/components/cards/Flashcard.svelte'
	import FeedbackButtons from '$lib/components/cards/FeedbackButtons.svelte'
	import HintButton from '$lib/components/cards/HintButton.svelte'
	import DetailsDrawer from '$lib/components/cards/DetailsDrawer.svelte'
	import HanziWriter from '$lib/components/cards/HanziWriter.svelte'
	import { audioSource } from '$lib/components/cards/audioStore'
	import type { CardData } from '$lib/components/cards/types'

	import { data as storeData, appReady } from '$lib/store.svelte'
	import { getAllEntries, getDefinitions, getLoadingLevel, getLoadError, type DictEntry } from '$lib/dictionary.svelte'
	import type { Card } from '$lib/types'

	// ── Audio toggle ──────────────────────────────────────────────────────────

	function toggleAudioSource() {
		audioSource.update((s) => (s === 'webspeech' ? 'audio-cmn' : 'webspeech'))
	}

	// ── Source selector ───────────────────────────────────────────────────────

	// 'hsk:1' … 'hsk:6' | 'collection:<name>'
	let selectedSource = $state<string>('hsk:1')

	const collectionNames = $derived(Object.keys(storeData.collections))

	// BCP-47 lang code passed to Flashcard for WebSpeech
	const speechLang = $derived.by(() => {
		if (selectedSource.startsWith('hsk:')) return 'zh-CN'
		const name = selectedSource.slice('collection:'.length)
		const col = storeData.collections[name]
		if (!col) return 'zh-CN'
		return col.lang === 'spanish' ? 'es-ES' : 'zh-CN'
	})

	// ── Map sources to CardData ───────────────────────────────────────────────

	function dictEntryToCard(e: DictEntry): CardData {
		const defs = getDefinitions(e)
		const decomp = (e.components as any[])?.length
			? (e.components as any[]).map((c: any) => c.character).filter(Boolean).join(' + ')
			: 'No decomposition available'
		return {
			id: String(e.id),
			char: e.char_content,
			pinyin: e.pinyin ? [e.pinyin] : [],
			tags: e.hsk_level ? [`HSK ${e.hsk_level}`] : [],
			ex: '',
			en: defs[0] ?? e.gloss ?? '',
			en_more: defs.slice(1),
			decomp,
			detail: (e.detail as any) ?? null,
			components: (e.components as any[]) ?? []
		}
	}

	function storeCardToCardData(c: Card): CardData {
		return {
			id: c.id,
			char: c.front,
			pinyin: c.phonetic ? [c.phonetic] : [],
			tags: c.difficulty ? [`HSK ${c.difficulty}`] : [],
			ex: '',
			en: c.translation,
			en_more: [],
			decomp: 'No decomposition available',
			detail: null,
			components: []
		}
	}

	const CARDS_PER_SESSION = 20

	let data = $derived.by((): CardData[] => {
		if (selectedSource.startsWith('hsk:')) {
			const level = parseInt(selectedSource.slice(4))
			const entries = (getAllEntries() as DictEntry[]).filter(e => e.hsk_level === level)
			// Sort by prominence descending for the most common words first
			entries.sort((a, b) => (b.prominence ?? 0) - (a.prominence ?? 0))
			return entries.slice(0, CARDS_PER_SESSION).map(dictEntryToCard)
		}
		const name = selectedSource.slice('collection:'.length)
		const col = storeData.collections[name]
		if (!col) return []
		return col.cards.filter(c => !c.hidden).map(storeCardToCardData)
	})

	// ── Flashcard state ───────────────────────────────────────────────────────

	let activeId = $state<string | null>(null)
	let drawerOpen = $state(false)
	const handleWidth = 50
	let activeSnapPoint = $state<number | string | null>(handleWidth)
	let ratings = $state<Record<string, 'fail' | 'hard' | 'easy'>>({})
	let maxReachedIndex = $state(0)

	let cardInstances = $state<Record<string, any>>({})
	let snapshots = $state<Record<string, any>>({})
	let activeSnapshot = $derived(activeId ? snapshots[activeId] : null)

	let showReveal = $derived(
		activeId && activeSnapshot && !activeSnapshot.matches('full') && !ratings[activeId]
	)
	let showFeedback = $derived(activeId && activeSnapshot && !showReveal)

	function handleReveal() {
		if (activeId && cardInstances[activeId]) cardInstances[activeId].reveal()
	}

	function handleHint() {
		if (activeId && cardInstances[activeId]) cardInstances[activeId].next()
	}

	function handleRate(rating: 'fail' | 'hard' | 'easy') {
		if (activeId) ratings[activeId] = rating
		const idx = data.findIndex(c => c.id === activeId)
		if (idx < data.length - 1) {
			if (idx === maxReachedIndex) maxReachedIndex = idx + 1
			const nextId = data[idx + 1].id
			setTimeout(() => {
				document.getElementById(`card-${nextId}`)?.scrollIntoView({ behavior: 'smooth' })
			}, 0)
		} else {
			maxReachedIndex = idx
			activeId = null
			setTimeout(() => {
				document.querySelector('[data-id="reset-section"]')?.scrollIntoView({ behavior: 'smooth' })
			}, 50)
		}
	}

	function handleReset() {
		ratings = {}
		maxReachedIndex = 0
		activeId = data[0]?.id ?? null
		document.querySelector('.flashcards-container')?.scrollTo({ top: 0, behavior: 'smooth' })
	}

	// Reset session atomically when source or loaded data changes
	$effect(() => {
		const cards = data  // track data (and transitively selectedSource + dict entries)
		ratings = {}
		maxReachedIndex = 0
		activeId = cards.length > 0 ? cards[0].id : null
	})

	onMount(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				entries.forEach(entry => {
					if (entry.isIntersecting) {
						const id = entry.target.getAttribute('data-id')
						activeId = id === 'reset-section' ? null : id
					}
				})
			},
			{ threshold: 0.6 }
		)

		const container = document.querySelector('.flashcards-container')
		if (container) {
			new MutationObserver(mutations => {
				mutations.forEach(m =>
					m.addedNodes.forEach(node => {
						if (node instanceof Element && node.classList.contains('stage'))
							observer.observe(node)
					})
				)
			}).observe(container, { childList: true })
		}

		document.querySelectorAll('.stage').forEach(el => observer.observe(el))
		return () => observer.disconnect()
	})

	// ── Hanzi writer ──────────────────────────────────────────────────────────

	let hanziForWriting = $state<string | null>(null)
</script>

<div class="page-container">
	<div class="noise-overlay"></div>

	<!-- Top controls -->
	<div class="top-bar">
		<button class="source-select-wrapper">
			<select
				bind:value={selectedSource}
				class="source-select"
			>
				<optgroup label="HSK Levels">
					{#each [1,2,3,4,5,6] as lvl}
						<option value="hsk:{lvl}">HSK {lvl}</option>
					{/each}
				</optgroup>
				{#if collectionNames.length}
					<optgroup label="Collections">
						{#each collectionNames as name}
							<option value="collection:{name}">{name}</option>
						{/each}
					</optgroup>
				{/if}
			</select>
		</button>

		<button
			class="audio-toggle"
			onclick={toggleAudioSource}
			title={$audioSource === 'webspeech' ? 'Switch to pre-recorded audio' : 'Switch to speech synthesis'}
			aria-label={$audioSource === 'webspeech' ? 'Audio: speech synthesis (tap to switch to pre-recorded)' : 'Audio: pre-recorded (tap to switch to speech synthesis)'}
		>
			{$audioSource === 'webspeech' ? '🎤' : '🔊'}
		</button>

		<button class="back-btn" onclick={() => goto('/')}>←</button>
	</div>

	<!-- Progress bar -->
	<div class="progress-bar-container">
		<div
			class="progress-bar-fill"
			style="width: {activeId
				? ((data.findIndex(d => d.id === activeId) + 1) / data.length) * 100
				: Object.keys(ratings).length > 0 ? 100 : 0}%"
		></div>
	</div>

	<!-- Cards -->
	<div class="flashcards-container no-scrollbar">
		{#if data.length === 0}
			<div class="stage">
				{#if getLoadError() && getLoadingLevel() === null}
					<div class="empty-card">
						<p>Failed to load dictionary</p>
						<p class="hint">Check your connection and reload the page.</p>
					</div>
				{:else}
					<div class="empty-card">
						<p>Loading dictionary…</p>
						<p class="hint">HSK {selectedSource.startsWith('hsk:') ? selectedSource.slice(4) : ''} data not yet loaded.</p>
					</div>
				{/if}
			</div>
		{:else}
			{#each data.slice(0, maxReachedIndex + 1) as card (card.id)}
				<div class="stage" id="card-{card.id}" data-id={card.id}>
					<Flashcard
						data={card}
						bind:this={cardInstances[card.id]}
						bind:snapshot={snapshots[card.id]}
						isActive={activeId === card.id}
						lang={speechLang}
						onRequestForHanziWriting={(s) => (hanziForWriting = s)}
					/>
				</div>
			{/each}

			{#if maxReachedIndex === data.length - 1 && data[data.length - 1] && ratings[data[data.length - 1].id]}
				<div class="stage" data-id="reset-section">
					<div class="reset-card">
						<div class="reset-emoji">🎉</div>
						<button class="reset-btn" onclick={handleReset}>Start Over</button>
					</div>
				</div>
			{/if}
		{/if}
	</div>

	<!-- Hanzi writer dialog -->
	<Dialog.Root
		open={hanziForWriting !== null}
		onOpenChange={() => (hanziForWriting = null)}
	>
		<Dialog.Content class="sm:max-w-md">
			<Dialog.Header>
				<Dialog.Title>Stroke Order</Dialog.Title>
			</Dialog.Header>
			<div class="flex items-center justify-center">
				{#if hanziForWriting}
					<div transition:fade>
						<HanziWriter hanziString={hanziForWriting} />
					</div>
				{/if}
			</div>
			<Dialog.Footer>
				<Dialog.Close class={buttonVariants({ variant: 'secondary' })}>Close</Dialog.Close>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>

	<!-- Bottom action bar -->
	<div class="bottom-bar">
		<div class="action-area">
			{#if showReveal}
				<div class="stack-item flex w-full justify-center gap-2" transition:fly={{ y: 10, duration: 200 }}>
					<button class="reveal-btn" onclick={handleReveal}>
						{activeSnapshot?.matches('revealed') ? 'Show Meaning' : 'Show Pinyin'}
					</button>
					<HintButton
						class="absolute top-1/2 right-[30px] -translate-y-1/2"
						snapshot={activeSnapshot}
						onHintClick={handleHint}
					/>
				</div>
			{:else if showFeedback}
				<div class="stack-item flex w-full flex-col place-items-center" transition:fly={{ y: 10, duration: 200 }}>
					<FeedbackButtons
						onRate={handleRate}
						selected={activeId ? ratings[activeId] : null}
					/>
				</div>
			{/if}
		</div>
	</div>

	<DetailsDrawer
		data={data.find(d => d.id === activeId) ?? null}
		bind:drawerOpen
		bind:activeSnapPoint
		{handleWidth}
	/>
</div>

<style>
	@reference "tailwindcss";

	.page-container {
		@apply relative h-screen w-full overflow-hidden font-sans;
		background-color: var(--background);
		color: var(--foreground);
	}

	.noise-overlay {
		@apply pointer-events-none fixed inset-0 z-0 opacity-50;
		background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.08'/%3E%3C/svg%3E");
	}
	:global(.dark .noise-overlay) { background-image: none; }

	.top-bar {
		@apply fixed top-3 right-4 z-[400] flex items-center gap-2;
	}

	.source-select-wrapper {
		@apply rounded-full border px-1 py-1 shadow-sm;
		background-color: var(--card);
	}

	.source-select {
		@apply rounded-md px-3 py-1.5 text-sm outline-none;
		background-color: transparent;
		color: var(--foreground);
	}

	.audio-toggle {
		@apply flex h-9 w-9 items-center justify-center rounded-full border text-base shadow-sm transition-all hover:scale-105 active:scale-95;
		background-color: var(--card);
		border-color: var(--border);
	}

	.back-btn {
		@apply flex h-9 w-9 items-center justify-center rounded-full border text-base shadow-sm transition-all hover:scale-105 active:scale-95;
		background-color: var(--card);
		color: var(--foreground);
		border-color: var(--border);
	}

	.progress-bar-container {
		@apply fixed top-0 left-0 right-0 z-[300] h-[3px];
		background-color: color-mix(in srgb, var(--foreground), transparent 95%);
	}

	.progress-bar-fill {
		@apply h-full transition-all duration-300;
		background-color: var(--accent);
	}

	.flashcards-container {
		@apply relative z-10 h-full snap-y snap-mandatory overflow-y-scroll scroll-smooth;
	}

	.stage {
		@apply flex h-screen w-full snap-start snap-always items-center justify-center p-5;
	}

	.empty-card {
		@apply flex flex-col items-center justify-center gap-3 rounded-2xl p-10 text-center;
		background-color: var(--card);
		color: var(--muted-foreground);
	}

	.empty-card .hint { @apply text-sm opacity-60; }

	.reset-card {
		@apply flex w-full max-w-[340px] flex-col items-center justify-center rounded-xl p-10 shadow-lg;
		background-color: var(--card);
	}

	.reset-emoji { @apply mb-8 font-serif text-[5.5rem]; }

	.reset-btn {
		@apply rounded-full px-10 py-4 text-xl font-semibold transition-colors;
		background-color: var(--accent);
		color: var(--accent-foreground);
	}

	.bottom-bar {
		@apply fixed bottom-0 z-[100] flex h-auto w-full items-center justify-center px-4 py-4;
	}

	.action-area {
		@apply relative grid h-[58px] w-full place-items-center;
		grid-template-areas: 'stack';
	}

	.stack-item { grid-area: stack; @apply h-full; }

	.reveal-btn {
		@apply h-14 rounded-full px-14 text-base font-medium transition-all shadow-sm;
		background-color: var(--card);
		color: var(--foreground);
		border: 1px solid var(--border);
	}

	.reveal-btn:hover { background-color: var(--muted); }
	.reveal-btn:active { @apply scale-95; }

	.no-scrollbar::-webkit-scrollbar { display: none; }
	.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
</style>
