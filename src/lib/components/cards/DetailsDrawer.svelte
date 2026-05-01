<script lang="ts">
    import InfoSheet from './InfoSheet.svelte'

    import * as Drawer from '$lib/components/ui/drawer'

    import IconX from '@lucide/svelte/icons/x'

    import type { CardData } from '$lib/components/cards/types'

    let {
        data,
        drawerOpen = $bindable(),
        activeSnapPoint = $bindable(),
        handleWidth = 50,
    } = $props<{
        data: CardData | null
        drawerOpen: boolean
        activeSnapPoint: string | number | null
        handleWidth?: number
    }>()

    const handleWidthString = $derived(`${handleWidth}px`)
</script>

<!-- Drawer Root wrapping Content -->
<Drawer.Root
    bind:open={drawerOpen}
    bind:activeSnapPoint
    direction="right"
    modal={false}
    snapPoints={[handleWidthString, 0.8]}
    defaultOpen={true}
    dismissible={false}
>
    <Drawer.Content class="details-drawer-content">
        <!-- Sidebar Handle (part of drawer, always visible) -->
        <div class="sidebar-handle" style:width={handleWidthString}>
            <div class="handle-line">
                <span class="handle-text">DETAILS</span>
            </div>
        </div>

        <!-- Actual Content -->
        <div data-vaul-no-drag>
            <InfoSheet {data} />
            <Drawer.Close
                class="close-btn absolute top-4 left-[${handleWidth * 2}px]"
            >
                <IconX class="size-6 text-stone-400" />
            </Drawer.Close>
        </div>
    </Drawer.Content>
</Drawer.Root>

<style>
    @reference "tailwindcss";

    /* :global(.close-btn) {
        @apply -mt-2 -mr-2 rounded-full p-2 transition-colors;
    }
    :global(.close-btn:hover) {
        background-color: var(--muted);
    } */
    /* Classes on <Button> or any other element that pushes its classes on to child component needs a
    :global() wrapper or a class definition in the HTML markup to prevent the pipleline from stripping out the class as "unused" */
    :global(.details-drawer-content) {
        @apply flex h-full w-full flex-row outline-none;
        /* Remove background and shadow from root to allow handle to sit outside visually */
        /* background-color: transparent; */
        background-color: var(--background);
        @apply shadow-[-20px_0_50px_rgba(0,0,0,0.025)];

        /* Important Bugfix to make vaul (right direction) work on big screens! */
        @apply sm:max-w-none!;

        /* Important Bugfix to make vaul (right direction) work on big screens! */
        @apply sm:max-w-none!;
    }

    .sidebar-handle {
        @apply relative flex h-full cursor-grab items-center justify-center transition-colors;
        background-color: var(--background);
        border-right: 1px dashed var(--border);
    }

    .sidebar-handle:active {
        cursor: grabbing;
    }

    .sidebar-handle:hover {
        background-color: var(--muted);
    }

    .handle-line {
        @apply flex h-full w-full items-center justify-center;
    }

    .handle-text {
        @apply text-xs font-extrabold tracking-[3px] transition-colors;
        color: var(--muted-foreground);
        writing-mode: vertical-rl;
    }

    .sidebar-handle:hover .handle-text {
        color: var(--foreground);
    }
</style>
