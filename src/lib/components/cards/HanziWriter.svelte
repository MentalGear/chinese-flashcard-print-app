<script lang="ts">
    import { onMount } from 'svelte'
    import HanziWriter from 'hanzi-writer'

    const { hanziString }: { hanziString: string } = $props()

    let container: HTMLElement
    let charError = $state(false)

    onMount(() => {
        HanziWriter.create(container, hanziString, {
            width: 400,
            height: 400,
            padding: 5,
            drawingWidth: 15,
            onLoadCharDataSuccess: () => { charError = false },
            onLoadCharDataError: () => { charError = true },
        }).quiz()
    })
</script>

<div style="position:relative; height:400px; width:400px;">
    <div bind:this={container} style="height:400px; width:400px;"></div>
    {#if charError}
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:1rem;color:var(--muted-foreground);font-size:0.9rem;">
            Stroke data not available for "{hanziString}"
        </div>
    {/if}
</div>

<style>
    :global(.hanzi-writer-draw-stroke) {
        stroke-linecap: round;
        stroke-linejoin: round;
    }
</style>
