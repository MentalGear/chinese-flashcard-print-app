<script lang="ts">
	import { modals, quizSession, quizConfig, data, openModal } from '$lib/store.svelte'
	import { computeItemDifficulty } from '$lib/quiz'
	import { getPack } from '$lib/language-packs'
	import { goto } from '$app/navigation'
	import * as Dialog from '$lib/components/ui/dialog/index.js'
	import type { Card } from '$lib/types'

	type CardResult = {
		card: Card
		collectionName: string
		score: 0 | 0.5 | 1
		timeSpent: number
		attempts: number
		difficulty: number
	}

	const items = $derived(quizSession.active?.items ?? [])
	const doneItems = $derived(items.filter(i => i.done && !i.isRepeat))

	const totalScore = $derived(doneItems.reduce((s, i) => s + i.score, 0))
	const maxScore = $derived(doneItems.length)
	const pct = $derived(maxScore > 0 ? Math.round(totalScore / maxScore * 100) : 0)

	const cardResults = $derived.by(() => {
		const seen = new Set<string>()
		const results: CardResult[] = []
		for (const item of doneItems) {
			if (seen.has(item.card.id)) continue
			seen.add(item.card.id)
			const timeSpent = item.timeSpent > 0 ? item.timeSpent : 5000
			const difficulty = computeItemDifficulty({ score: item.score, timeSpent, attempts: item.attempts })
			results.push({ card: item.card, collectionName: item.collectionName, score: item.score, timeSpent, attempts: item.attempts, difficulty })
		}
		return results
	})

	const easiest = $derived([...cardResults].sort((a, b) => a.difficulty - b.difficulty).slice(0, 8))
	const hardest = $derived([...cardResults].sort((a, b) => b.difficulty - a.difficulty).slice(0, 8))

	function formatTime(ms: number): string {
		if (ms < 1000) return '<1s'
		return Math.round(ms / 1000) + 's'
	}

	function scoreColor(s: 0 | 0.5 | 1): string {
		return s === 1 ? '#4caf50' : s === 0.5 ? '#ff9800' : '#f44336'
	}

	function scoreLabel(s: 0 | 0.5 | 1): string {
		return s === 1 ? '✓' : s === 0.5 ? '½' : '✗'
	}

	function closeResults() {
		modals.quizResults = false
		quizSession.active = null
	}

	function playAgain() {
		quizSession.active = null
		openModal('quizStart')
	}

	function exit() {
		const origin = quizSession.active?.originPath ?? '/'
		closeResults()
		goto(origin)
	}
</script>

<Dialog.Root bind:open={modals.quizResults} onOpenChange={(v) => { if (!v) closeResults() }}>
	<Dialog.Content class="dialog modal-large" showCloseButton={false}>
		<div style="max-height:80vh;overflow-y:auto;">

			<div style="padding:20px 24px 0;text-align:center;">
				<div class="results-score-big">{totalScore} / {maxScore}</div>
				<div class="results-score-sub">{pct}% · {doneItems.length} cards reviewed</div>
			</div>

			{#if easiest.length > 0}
				<div class="results-section">
					<div class="results-strip-label">Easiest for you</div>
					<div class="results-strip">
						{#each easiest as item}
							{@const itemPack = getPack(data.collections[item.collectionName]?.lang ?? 'chinese')}
							<div class="results-strip-item">
								<div class="{itemPack.frontFontFamily ? 'results-strip-hanzi' : 'results-strip-word'}">{item.card.front}</div>
								<div class="results-strip-meta">{formatTime(item.timeSpent)}</div>
								<div class="results-strip-meta" style="color:{scoreColor(item.score)}">{scoreLabel(item.score)}</div>
							</div>
						{/each}
					</div>
				</div>
			{/if}

			{#if hardest.length > 0 && hardest[0].difficulty > 0}
				<div class="results-section">
					<div class="results-strip-label">Most challenging</div>
					<div class="results-strip">
						{#each hardest as item}
							{@const itemPack = getPack(data.collections[item.collectionName]?.lang ?? 'chinese')}
							<div class="results-strip-item">
								<div class="{itemPack.frontFontFamily ? 'results-strip-hanzi' : 'results-strip-word'}">{item.card.front}</div>
								<div class="results-strip-meta">{formatTime(item.timeSpent)}</div>
								<div class="results-strip-meta" style="color:{scoreColor(item.score)}">{scoreLabel(item.score)}</div>
							</div>
						{/each}
					</div>
				</div>
			{/if}

			<div class="results-actions">
				<button class="btn btn-secondary" onclick={playAgain}>Play Again</button>
				<button class="btn btn-primary" onclick={exit}>Exit</button>
			</div>

		</div>
	</Dialog.Content>
</Dialog.Root>
