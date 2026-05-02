<script lang="ts">
    import type { CardData } from '$lib/components/cards/types'

    import { Badge } from '$lib/components/ui/badge/index.js'

    let { data } = $props<{
        data: CardData | null
    }>()
</script>

<!-- TODO: add a general small link to "Character components explanation" and "Historical Shifts" https://www.dong-chinese.com/wiki#components -->

<div class="info-page">
    {#if data}
        <div class="scroll-area">
            <div class="header-section">
                <div class="title-group">
                    <h1 class="char-title">
                        {data.char}
                    </h1>
                    <div class="pinyin-text">
                        {data.pinyin.join(' ')}
                    </div>
                </div>

                {#if data.detail}
                    <div class="char-meta">
                        {#if data.detail.stroke_count}
                            <span class="meta-pill">{data.detail.stroke_count} strokes</span>
                        {/if}
                        {#if data.detail.trad_or_simp_alternate_char}
                            <span class="meta-pill trad">繁 {data.detail.trad_or_simp_alternate_char}</span>
                        {/if}
                        {#if data.detail.codepoint}
                            <span class="meta-pill mono">{data.detail.codepoint}</span>
                        {/if}
                    </div>
                {/if}
            </div>

            {#if data.tags && data.tags.length > 0}
                <div class="tags-section">
                    {#each data.tags as tag}
                        <Badge
                            variant="secondary"
                            class="font-bold tracking-wide uppercase"
                        >
                            {tag}
                        </Badge>
                    {/each}
                </div>
            {/if}

            <div class="card-section">
                <span class="section-label">Decomposition</span>
                {#if data.components && data.components.length > 0}
                    <div class="components-list">
                        {#each data.components as comp}
                            {#if comp.character}
                                <div class="component-row">
                                    <span class="component-char">{comp.character}</span>
                                    {#if comp.type && comp.type.length > 0}
                                        <span class="component-type">{comp.type.join(', ')}</span>
                                    {/if}
                                    {#if comp.hint}
                                        <span class="component-hint">{comp.hint}</span>
                                    {/if}
                                </div>
                            {/if}
                        {/each}
                    </div>
                {:else}
                    <p class="section-text font-mono text-sm">{data.decomp}</p>
                {/if}
            </div>

            {#if data.detail?.hint}
                <div class="section">
                    <span class="section-label">Etymology</span>
                    <div class="example-box">
                        <p class="section-text">{data.detail.hint}</p>
                    </div>
                </div>
            {/if}

            {#if data.ex}
                <div class="section">
                    <span class="section-label">Usage Examples</span>
                    <div class="example-box">
                        <p class="section-text">{data.ex}</p>
                    </div>
                </div>
            {/if}

            <div class="h-[100px]"></div>
        </div>
    {/if}
</div>

<style>
    @reference "tailwindcss";

    .info-page {
        @apply h-full flex-1;
        @apply pt-20;
        color: var(--foreground);
    }

    .scroll-area {
        @apply h-full w-full overflow-y-auto p-8;
    }

    .header-section {
        @apply mb-6 flex items-start justify-between;
    }

    .title-group {
        @apply flex flex-col gap-1;
    }

    .char-title {
        @apply m-0 font-serif text-5xl leading-none font-bold;
        color: var(--foreground);
    }

    .pinyin-text {
        @apply text-xl font-medium;
        color: var(--muted-foreground);
    }

    .tags-section {
        @apply mb-8 flex flex-wrap gap-2;
    }

    .card-section {
        @apply mb-8 rounded-xl p-6;
        background-color: var(--sidebar-accent); /* Using a subtle background */
        border: 1px solid var(--border);
    }

    .section {
        @apply mb-8;
    }

    .section-label {
        @apply mb-3 block text-xs font-bold tracking-[0.15em] uppercase;
        color: var(--muted-foreground);
    }

    .section-text {
        @apply text-base leading-relaxed;
        color: var(--foreground);
    }

    .example-box {
        @apply border-l-[3px] py-1 pl-4;
        border-color: var(--accent);
    }

    .char-meta {
        @apply flex flex-wrap gap-2 items-start pt-1;
    }

    .meta-pill {
        @apply rounded-full px-2 py-0.5 text-xs font-medium;
        background-color: var(--muted);
        color: var(--muted-foreground);
    }

    .meta-pill.trad {
        font-family: serif;
        font-size: 0.9rem;
    }

    .meta-pill.mono {
        font-family: monospace;
    }

    .components-list {
        @apply flex flex-col gap-2 mt-1;
    }

    .component-row {
        @apply flex items-baseline gap-3;
    }

    .component-char {
        @apply font-serif text-2xl leading-none;
        color: var(--foreground);
        min-width: 2rem;
    }

    .component-type {
        @apply text-xs font-semibold tracking-wide uppercase;
        color: var(--accent);
    }

    .component-hint {
        @apply text-sm;
        color: var(--muted-foreground);
    }
</style>
