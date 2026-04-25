<script lang="ts">
	import { page } from '$app/stores'
	import { ui, modals, modalCtx, cancelPrintSelection, quizConfig, quizSession, data, openModal } from '$lib/store.svelte'
	import { applyFrontFaceFont } from '$lib/theme'
	import { getPack, chinesePack } from '$lib/language-packs'
	import Button from './ui/Button.svelte'
	import SegmentedControl from './ui/SegmentedControl.svelte'

	const isCollectionView = $derived($page.url.pathname.startsWith('/collection/'))
	const isStartView = $derived($page.url.pathname === '/')
	const isQuizRoute = $derived($page.url.pathname === '/quiz')
	const collectionName = $derived(
		isCollectionView ? decodeURIComponent($page.params.name ?? '') : ''
	)

	const currentPack = $derived(
		isCollectionView && collectionName && data.collections[collectionName]
			? getPack(data.collections[collectionName].lang ?? 'chinese')
			: chinesePack
	)

	const activeQuiz = $derived(quizSession.active)

	const selectionCount = $derived(ui.selectedCardIds.size)
	const confirmBtnLabel = $derived(ui.pdfDownloadMode ? 'Download PDF' : 'Print Selection')

	// Quiz progress derived values
	const answeredCount = $derived(
		activeQuiz ? activeQuiz.items.filter((i) => i.done && !i.isRepeat).length : 0
	)
	const totalUnique = $derived(
		activeQuiz ? activeQuiz.items.filter((i) => !i.isRepeat).length : 0
	)
	const scoreDisplay = $derived.by((): string => {
		if (!activeQuiz || answeredCount === 0) return '–'
		const doneItems = activeQuiz.items.filter((i) => i.done && !i.isRepeat)
		const sum = doneItems.reduce((acc, i) => acc + i.score, 0)
		const avg = sum / answeredCount
		const val = avg * 10
		return `${val.toFixed(val % 1 === 0 ? 0 : 1)} pts`
	})

	// Accent bar: show when on quiz route, active quiz, writing mode, and pack has accentBar
	const showAccentBar = $derived(
		isQuizRoute &&
		activeQuiz !== null &&
		activeQuiz !== undefined &&
		activeQuiz.items[activeQuiz.currentIndex]?.questionType === 'writing' &&
		activeQuiz.items[activeQuiz.currentIndex]?.answerType === 'phonetic'
	)

	// Accent buttons come from the current quiz item's collection pack
	const quizItemPack = $derived.by(() => {
		if (!activeQuiz) return chinesePack
		const item = activeQuiz.items[activeQuiz.currentIndex]
		if (!item) return chinesePack
		return getPack(data.collections[item.collectionName]?.lang ?? 'chinese')
	})

	const accentButtons = $derived(showAccentBar ? (quizItemPack.accentBar ?? []) : [])

	const ICON_PALETTE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`

	function cycleFont() {
		const next = ui.frontFaceFont === 'default' ? 'noto' : 'default'
		ui.frontFaceFont = next
		applyFrontFaceFont(next)
		localStorage.setItem('flashcards-font', next)
	}

	function openSettings() {
		openModal('settings')
	}

	function openAddCard() {
		if (!collectionName) return
		modalCtx.addCardStagedCards = []
		openModal('addCard')
	}

	function openNewCollection() {
		modalCtx.collectionModalName = null
		modalCtx.collectionModalCurrentName = null
		modalCtx.collectionModalLang = 'chinese'
		openModal('collectionName')
	}

	async function confirmPrint() {
		const { downloadPdf, printNow } = await import('$lib/print')
		if (ui.pdfDownloadMode) {
			await downloadPdf(collectionName)
		} else {
			printNow(collectionName)
		}
	}

	function openQuizStart() {
		if (isCollectionView) {
			quizConfig.collectionName = collectionName
		} else {
			quizConfig.collectionName = 'all'
		}
		openModal('quizStart')
	}
</script>

{#if showAccentBar && accentButtons.length > 0}
	<div class="quiz-accent-bar">
		{#each accentButtons as btn}
			<button
				class={ui.quizAccentArmed === btn.tone ? 'armed' : ''}
				onclick={() => ui.quizAccentArmed = ui.quizAccentArmed === btn.tone ? null : btn.tone}
			>{btn.label}</button>
		{/each}
	</div>
{/if}

<nav class="bottombar" id="bottombar">
	<!-- Left corner: view toggle (collection view only) -->
	{#if isCollectionView && !isQuizRoute}
		<div style="position:absolute;left:24px;">
			<SegmentedControl
				options={[
					{ value: 'card', label: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>' },
					{ value: 'list', label: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="2" width="3" height="3" rx="0.5"/><rect x="6" y="2.5" width="9" height="2" rx="1"/><rect x="1" y="6.5" width="3" height="3" rx="0.5"/><rect x="6" y="7" width="9" height="2" rx="1"/><rect x="1" y="11" width="3" height="3" rx="0.5"/><rect x="6" y="11.5" width="9" height="2" rx="1"/></svg>' }
				]}
				value={ui.collectionListView ? 'list' : 'card'}
				onchange={(v) => {
					ui.collectionListView = v === 'list'
					localStorage.setItem('flashcards-list-view', v === 'list' ? '1' : '0')
				}}
			/>
		</div>
	{/if}

	<!-- Center actions -->
	{#if isQuizRoute && activeQuiz}
		<div class="quiz-progress-bar">
			<span class="quiz-progress-fraction">{answeredCount} / {totalUnique}</span>
			<span class="quiz-score-display">{scoreDisplay}</span>
			<button class="quiz-stop-btn" onclick={() => modals.quizQuit = true}>Stop</button>
		</div>
	{:else if ui.printSelectionMode && isCollectionView}
		<div style="display:flex;gap:16px;align-items:center;">
			<Button variant="primary" onclick={cancelPrintSelection}>Cancel</Button>
			<Button variant="secondary" onclick={confirmPrint}>
				{confirmBtnLabel} {selectionCount > 0 ? `(${selectionCount})` : ''}
			</Button>
		</div>
	{:else if isStartView}
		<div style="display:flex;gap:16px;align-items:center;">
			<Button variant="secondary" onclick={openNewCollection}>
				<span style="font-size:1.2rem;margin-right:4px;">＋</span> Add Collection
			</Button>
			<Button variant="secondary" onclick={openQuizStart}>Quiz</Button>
		</div>
	{:else if isCollectionView}
		<div style="display:flex;gap:16px;align-items:center;">
			<Button variant="secondary" onclick={openAddCard}>
				<span style="font-size:1.2rem;margin-right:4px;">＋</span> Add Card
			</Button>
			<Button variant="secondary" onclick={openQuizStart}>Quiz</Button>
		</div>
	{/if}

	<!-- Right corner: font toggle (only when pack has a custom font) + settings -->
	{#if !isQuizRoute}
		<div style="position:absolute;right:24px;display:flex;align-items:center;gap:8px;">
			{#if isCollectionView && currentPack.frontFontFamily}
				<Button variant="icon" onclick={cycleFont} title="Toggle Font">
					<span style="font-size:1.4rem;">{ui.frontFaceFont === 'noto' ? '字' : 'A'}</span>
				</Button>
			{/if}
			<Button variant="icon" onclick={openSettings} title="Theme Colors">
				{@html ICON_PALETTE}
			</Button>
		</div>
	{/if}
</nav>
