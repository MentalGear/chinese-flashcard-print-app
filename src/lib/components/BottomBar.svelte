<script lang="ts">
	import { page } from '$app/stores'
	import { ui, modals, modalCtx, cancelPrintSelection, quizConfig, quizSession, openModal } from '$lib/store.svelte'
	import { applyChineseFont } from '$lib/theme'
	import Button from './ui/Button.svelte'

	const isCollectionView = $derived($page.url.pathname.startsWith('/collection/'))
	const isStartView = $derived($page.url.pathname === '/')
	const isQuizRoute = $derived($page.url.pathname === '/quiz')
	const collectionName = $derived(
		isCollectionView ? decodeURIComponent($page.params.name ?? '') : ''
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

	// Accent bar visibility: show when on quiz route, active quiz, and current item is writing
	const showAccentBar = $derived(
		isQuizRoute &&
		activeQuiz !== null &&
		activeQuiz !== undefined &&
		activeQuiz.items[activeQuiz.currentIndex]?.questionType === 'writing'
	)

	const ICON_PALETTE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>`

	function cycleFont() {
		const next = ui.chineseFont === 'default' ? 'noto' : 'default'
		ui.chineseFont = next
		applyChineseFont(next)
		localStorage.setItem('chinese-flashcards-font', next)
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

{#if showAccentBar}
	<div class="quiz-accent-bar">
		{#each [[1,'ā'],[2,'á'],[3,'ǎ'],[4,'à'],['n','◌']] as [tone, label]}
			<button
				class={ui.quizAccentArmed === tone ? 'armed' : ''}
				onclick={() => ui.quizAccentArmed = ui.quizAccentArmed === tone ? null : tone}
			>{label}</button>
		{/each}
	</div>
{/if}

<nav class="bottombar" id="bottombar">
	<!-- Left corner: view toggle (collection view only) -->
	{#if isCollectionView && !isQuizRoute}
		<div id="view-toggle-container" style="position:absolute;left:24px;">
			<div class="view-toggle">
				<button
					class="view-toggle-btn {!ui.collectionListView ? 'active' : ''}"
					onclick={() => { ui.collectionListView = false; localStorage.setItem('chinese-flashcards-list-view','0') }}
					title="Card View"
				>
					<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>
				</button>
				<button
					class="view-toggle-btn {ui.collectionListView ? 'active' : ''}"
					onclick={() => { ui.collectionListView = true; localStorage.setItem('chinese-flashcards-list-view','1') }}
					title="List View"
				>
					<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="2" width="3" height="3" rx="0.5"/><rect x="6" y="2.5" width="9" height="2" rx="1"/><rect x="1" y="6.5" width="3" height="3" rx="0.5"/><rect x="6" y="7" width="9" height="2" rx="1"/><rect x="1" y="11" width="3" height="3" rx="0.5"/><rect x="6" y="11.5" width="9" height="2" rx="1"/></svg>
				</button>
			</div>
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

	<!-- Right corner: font + settings -->
	{#if !isQuizRoute}
		<div style="position:absolute;right:24px;display:flex;align-items:center;gap:8px;">
			{#if isCollectionView}
				<Button variant="icon" onclick={cycleFont} title="Toggle Chinese Font">
					<span style="font-size:1.4rem;">{ui.chineseFont === 'noto' ? '字' : 'A'}</span>
				</Button>
			{/if}
			<Button variant="icon" onclick={openSettings} title="Theme Colors">
				{@html ICON_PALETTE}
			</Button>
		</div>
	{/if}
</nav>
