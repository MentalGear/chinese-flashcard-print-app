<script lang="ts">
	import { onMount } from 'svelte'
	import { beforeNavigate } from '$app/navigation'
	import { goto } from '$app/navigation'
	import { ui, modals, quizSession, quizConfig, data, saveState } from '$lib/store.svelte'
	import { scorePinyin, scoreDefinition, saveItemScore, buildSession, applyTone } from '$lib/quiz'
	import type { QuizItem } from '$lib/quiz'
	import ResponsiveModal from '$lib/components/ResponsiveModal.svelte'

	// ── Current item ────────────────────────────────────────────────────────────
	const session = $derived(quizSession.active)
	const item = $derived<QuizItem | undefined>(session?.items[session.currentIndex])
	const card = $derived(item?.card)
	const progress = $derived(session ? `${session.currentIndex + 1} / ${session.items.length}` : '')

	// ── Multiple choice options (shuffled once per item, stable via index key) ─
	let shuffledOptions = $state<{ card: typeof card; isCorrect: boolean }[]>([])
	let selectedOption = $state<number | null>(null)   // highlighted index (keyboard nav)
	let revealedOption = $state<number | null>(null)   // chosen/confirmed index
	let showFeedback = $state(false)
	let feedbackScore = $state<0 | 0.5 | 1>(0)
	let itemStartTime = $state(0)

	// ── Writing ─────────────────────────────────────────────────────────────────
	let writingAnswer = $state('')
	let writingRevealed = $state(false)

	// Rebuild options whenever the item changes
	$effect(() => {
		if (!item || !session) return
		selectedOption = null
		revealedOption = null
		showFeedback = false
		writingAnswer = ''
		writingRevealed = false
		feedbackScore = 0
		itemStartTime = Date.now()
		item.timeStarted = itemStartTime

		if (item.questionType === 'multiple-choice') {
			const correctLabel = getAnswerLabel(item.card)
			const opts = [
				{ card: item.card, isCorrect: true },
				...item.distractors.map(c => ({ card: c, isCorrect: getAnswerLabel(c) === correctLabel }))
			].sort(() => Math.random() - 0.5)
			shuffledOptions = opts
		}
	})

	// ── Answer label helpers ─────────────────────────────────────────────────────
	function getAnswerLabel(c: NonNullable<typeof card>): string {
		if (!item) return ''
		if (item.answerType === 'pinyin') return c.customPinyin || c.pinyin
		return c.customEnglish || c.english
	}

	// ── Multiple choice interaction ───────────────────────────────────────────────
	function selectOption(idx: number) {
		if (revealedOption !== null) return
		selectedOption = idx
	}

	function confirmOption() {
		if (revealedOption !== null || selectedOption === null || !item || !card) return
		revealedOption = selectedOption
		const isCorrect = shuffledOptions[selectedOption]?.isCorrect ?? false
		feedbackScore = isCorrect ? 1 : 0
		item.attempts++
		commitScore(feedbackScore)
	}

	// ── Writing interaction ───────────────────────────────────────────────────────
	function submitWriting() {
		if (writingRevealed || !writingAnswer.trim() || !item || !card) return
		const correct = getAnswerLabel(card)
		feedbackScore = item.answerType === 'pinyin'
			? scorePinyin(writingAnswer, correct)
			: scoreDefinition(writingAnswer, correct)
		item.attempts++
		writingRevealed = true
		commitScore(feedbackScore)
	}

	// ── Accent input handler ──────────────────────────────────────────────────────
	function handleWritingInput(e: Event) {
		if (!ui.quizAccentArmed) return
		const input = e.target as HTMLInputElement | HTMLTextAreaElement
		const val = input.value
		const lastChar = val[val.length - 1]?.toLowerCase()
		if ('aeiouü'.includes(lastChar)) {
			const toned = applyTone(lastChar, ui.quizAccentArmed as 1 | 2 | 3 | 4)
			writingAnswer = val.slice(0, -1) + toned
			ui.quizAccentArmed = null
		}
	}

	// ── Score commit ──────────────────────────────────────────────────────────────
	function commitScore(score: 0 | 0.5 | 1) {
		if (!item || !card) return
		item.timeSpent = item.timeStarted > 0 ? Date.now() - item.timeStarted : 0
		item.score = score
		item.done = true
		showFeedback = true
		saveItemScore(card as any, item.answerType, score)
		saveState()
	}

	// ── Advance to next item ──────────────────────────────────────────────────────
	function nextItem() {
		if (!session || !item) return
		ui.quizAccentArmed = null

		// If wrong and repeatWrong, append a repeat at the end of remaining items
		if (item.score === 0 && quizConfig.repeatWrong && !item.isRepeat) {
			const repeat = { ...item, done: false, attempts: 0, score: 0 as const, isRepeat: true, timeStarted: 0, timeSpent: 0 }
			session.items.push(repeat)
		}

		if (session.currentIndex + 1 >= session.items.length) {
			session.finished = true
			modals.quizResults = true
		} else {
			session.currentIndex++
		}
	}

	// ── Keyboard navigation ───────────────────────────────────────────────────────
	function handleKeydown(e: KeyboardEvent) {
		// Ignore when typing in input
		const tag = (e.target as HTMLElement).tagName
		if (tag === 'INPUT' || tag === 'TEXTAREA') {
			if (e.key === 'Enter' && item?.questionType === 'writing') {
				e.preventDefault()
				if (!writingRevealed) submitWriting()
				else nextItem()
			}
			return
		}

		if (!item) return

		if (item.questionType === 'multiple-choice' && !showFeedback) {
			const count = shuffledOptions.length
			if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
				const idx = parseInt(e.key) - 1
				if (idx < count) { selectOption(idx); e.preventDefault() }
			} else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
				selectedOption = ((selectedOption ?? -1) + 1) % count
				e.preventDefault()
			} else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
				selectedOption = ((selectedOption ?? count) - 1 + count) % count
				e.preventDefault()
			} else if (e.key === 'Enter' && selectedOption !== null) {
				confirmOption(); e.preventDefault()
			}
		} else if (showFeedback && e.key === 'Enter') {
			nextItem(); e.preventDefault()
		}
	}

	// ── Navigation guard ──────────────────────────────────────────────────────────
	beforeNavigate(({ cancel, to }) => {
		if (session && !session.finished && to?.url.pathname !== '/quiz') {
			cancel()
			modals.quizQuit = true
		}
	})

	onMount(() => {
		const guard = (e: BeforeUnloadEvent) => { e.preventDefault() }
		window.addEventListener('beforeunload', guard)
		// If no active session, redirect home
		if (!quizSession.active) goto('/')
		return () => window.removeEventListener('beforeunload', guard)
	})

	// ── Quit modal handlers ────────────────────────────────────────────────────────
	function keepGoing() { modals.quizQuit = false }
	function quitWithResults() {
		modals.quizQuit = false
		if (session && session.items.some(i => i.done)) {
			session.finished = true
			modals.quizResults = true
		} else {
			quizSession.active = null
			goto('/')
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<section class="view-section quiz-view" style="padding-top:24px;">
	{#if session && item && card}
		<div class="quiz-question-card">
			<!-- Hanzi -->
			<div class="quiz-hanzi">{card.simp}</div>

			<!-- Show pinyin as hint when answering definitions -->
			{#if item.answerType === 'definitions'}
				<div class="quiz-pinyin-hint">{card.customPinyin || card.pinyin}</div>
			{/if}

			<div class="quiz-answer-area">
				{#if item.questionType === 'multiple-choice'}
					<!-- Multiple choice options -->
					<div class="quiz-options">
						{#each shuffledOptions as opt, idx}
							{@const isSelected = selectedOption === idx}
							{@const isRevealed = revealedOption !== null}
							{@const isChosen = revealedOption === idx}
							{@const isRight = opt.isCorrect && isRevealed}
							{@const isWrong = isChosen && !opt.isCorrect}
							<button
								class="quiz-option
									{isSelected && !isRevealed ? 'selected' : ''}
									{isRight ? 'correct' : ''}
									{isWrong ? 'wrong' : ''}"
								onclick={() => { if (!isRevealed) { selectOption(idx); confirmOption() } }}
								disabled={isRevealed}
							>
								<span class="quiz-option-key">{idx + 1}</span>
								{getAnswerLabel(opt.card)}
							</button>
						{/each}
					</div>

				{:else}
					<!-- Writing input -->
					<div class="quiz-writing-area">
						{#if item.answerType === 'pinyin'}
							<input
								class="quiz-input"
								type="text"
								placeholder="Type pinyin (e.g. nǐ hǎo or ni3 hao3)"
								bind:value={writingAnswer}
								disabled={writingRevealed}
								oninput={handleWritingInput}
								onblur={() => ui.quizAccentArmed = null}
							/>
						{:else}
							<textarea
								class="quiz-input"
								rows="2"
								placeholder="Type the definition…"
								bind:value={writingAnswer}
								disabled={writingRevealed}
							></textarea>
						{/if}

						{#if !writingRevealed}
							<button class="quiz-submit-btn btn btn-primary" onclick={submitWriting}
								disabled={!writingAnswer.trim()}>
								Check
							</button>
						{/if}
					</div>
				{/if}

				<!-- Feedback after answering -->
				{#if showFeedback}
					<div class="quiz-feedback
						{feedbackScore === 1 ? 'correct-feedback' : feedbackScore === 0.5 ? 'half-feedback' : 'wrong-feedback'}">
						{feedbackScore === 1 ? '✓ Correct!' : feedbackScore === 0.5 ? '½ Close — check tones/wording' : '✗ Wrong'}
						{#if feedbackScore < 1}
							<div style="margin-top:6px;font-size:0.9rem;color:var(--label);">
								{item.answerType === 'pinyin'
									? (card.customPinyin || card.pinyin)
									: (card.customEnglish || card.english)}
							</div>
						{/if}
					</div>
					<button class="quiz-next-btn btn btn-secondary" onclick={nextItem}>
						{session.currentIndex + 1 >= session.items.length ? 'Finish →' : 'Next →'}
					</button>
				{/if}
			</div>
		</div>
	{:else}
		<div style="text-align:center;padding:60px;color:var(--label);">Loading…</div>
	{/if}
</section>

<!-- Quit confirmation modal (level 2 — appears over any other modal) -->
<ResponsiveModal bind:open={modals.quizQuit} title="Quit quiz?" size="sm" level={2}>
	<div style="padding:20px 24px;text-align:center;">
		<p style="color:var(--label);margin-bottom:20px;">Your progress will be lost if you exit now.</p>
		<div style="display:flex;gap:12px;justify-content:center;">
			<button class="btn btn-secondary" onclick={keepGoing}>Keep going</button>
			<button class="btn btn-primary" onclick={quitWithResults}>
				{session?.items.some(i => i.done) ? 'Quit & see results' : 'Quit'}
			</button>
		</div>
	</div>
</ResponsiveModal>
