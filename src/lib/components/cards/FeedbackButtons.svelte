<script lang="ts">
    import IconDot from '@lucide/svelte/icons/dot'
    import IconFail from '@lucide/svelte/icons/x'

    import { Button } from '$lib/components/ui/button'

    let { onRate, selected = null } = $props<{
        onRate: (rating: 'fail' | 'hard' | 'easy') => void
        selected?: 'fail' | 'hard' | 'easy' | null
    }>()

    let selectedRating = $state<'fail' | 'hard' | 'easy' | null>(selected)

    $effect(() => {
        selectedRating = selected
    })

    function handleRate(rating: 'fail' | 'hard' | 'easy') {
        selectedRating = rating
        setTimeout(() => {
            onRate(rating)
            // We no longer reset selectedRating to null here if we want to show the active state
            // The parent component handles persistence via the 'selected' prop
        }, 300)
    }
</script>

<div class="feedback-container">
    <Button
        variant="outline"
        class="feedback-btn btn-fail
        {selectedRating === 'fail' ? 'is-active' : ''}
        {selectedRating && selectedRating !== 'fail' ? 'is-inactive' : ''}"
        onclick={() => handleRate('fail')}
        aria-label="Fail"
    >
        <!-- <IconFail class="size-8" /> -->
        <div
            class="size-6 rounded-full"
            style="background-color: var(--feedback-fail);"
        />
    </Button>

    <Button
        variant="outline"
        class="feedback-btn btn-hard
        {selectedRating === 'hard' ? 'is-active' : ''}
        {selectedRating && selectedRating !== 'hard' ? 'is-inactive' : ''}"
        onclick={() => handleRate('hard')}
        aria-label="Hard"
    >
        <div
            class="size-6 rounded-full"
            style="background-color: var(--feedback-hard);"
        />
    </Button>

    <Button
        variant="outline"
        class="feedback-btn btn-easy
        {selectedRating === 'easy' ? 'is-active' : ''}
        {selectedRating && selectedRating !== 'easy' ? 'is-inactive' : ''}"
        onclick={() => handleRate('easy')}
        aria-label="Easy"
    >
        <div
            class="size-6 rounded-full"
            style="background-color: var(--feedback-easy);"
        />
    </Button>
</div>

<style>
    @reference "tailwindcss";

    .feedback-container {
        @apply flex h-full w-full max-w-sm flex-row-reverse place-content-center justify-between;
    }

    /* Classes on <Button> or any other element that pushes its classes on to child component needs a
    :global() wrapper or a class definition in the HTML markup to prevent the pipleline from stripping out the class as "unused" */
    :global(.feedback-btn) {
        @apply flex h-auto flex-1 cursor-pointer flex-col items-center justify-center rounded-full border-2 transition-all duration-250;
        background-color: var(--card);
        border-color: var(--border);
        @apply max-w-[100px];
    }

    :global(.feedback-btn.is-inactive) {
        @apply scale-90 opacity-30;
    }

    :global(.btn-fail) {
        @apply text-rose-800;
        /* border-color: color-mix(in srgb, var(--destructive), transparent 80%); */
    }

    :global(.btn-fail.is-active) {
        @apply scale-105 text-white;
        /* mix with transparency */
        background-color: color-mix(
            in srgb,
            var(--feedback-fail),
            transparent 50%
        );
    }

    :global(.btn-hard) {
        /* @apply border-amber-800 text-accent; */
        color: var(--accent);
        /* border-color: var(--accent); */
        /* border-color: color-mix(in srgb, var(--accent), transparent 80%); */
    }

    :global(.btn-hard.is-active) {
        @apply scale-105 text-white;
        background-color: color-mix(
            in srgb,
            var(--feedback-hard),
            transparent 50%
        );
    }

    :global(.btn-easy) {
        @apply text-emerald-800;
        /* border-color: color-mix(in srgb, #059669, transparent 80%); */
    }

    :global(.btn-easy.is-active) {
        @apply scale-105 text-white;
        background-color: color-mix(
            in srgb,
            var(--feedback-easy),
            transparent 80%
        );
        border-color: color-mix(in srgb, var(--feedback-easy), transparent 90%);
    }
</style>
