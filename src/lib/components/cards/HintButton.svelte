<script lang="ts">
    import { cn } from '$lib/utils'
    import Lightbulb from '@lucide/svelte/icons/lightbulb'
    import Button from '$lib/components/ui/button/button.svelte'

    const {
        snapshot,
        onHintClick,
        class: className,
    } = $props<{
        snapshot: any
        onHintClick: () => void
        class?: string
    }>()

    let isHidden = $derived(
        !snapshot || snapshot.matches('revealed') || snapshot.matches('full')
    )
</script>

<div class={className}>
    <Button
        variant="outline"
        size="icon"
        class={cn(
            'hint-btn',
            isHidden
                ? 'pointer-events-none scale-50 opacity-0'
                : 'scale-100 opacity-100'
        )}
        onclick={onHintClick}
        aria-label="Hint"
    >
        <Lightbulb class="size-5" />
    </Button>
</div>

<style>
    @reference "tailwindcss";

    /* Classes on <Button> or any other element that pushes its classes on to child component needs a
    :global() wrapper or a class definition in the HTML markup to prevent the pipleline from stripping out the class as "unused" */
    :global(.hint-btn) {
        @apply h-[44px] w-[44px] rounded-full border transition-all;
        background-color: var(--card);
        color: var(--color-accent);
    }

    :global(.hint-btn):active {
        background-color: var(--muted);
    }
</style>
