<script lang="ts">
    import { onMount } from 'svelte'
    import HanziWriter from 'hanzi-writer'

    const { hanziString } = $props()

    onMount(() => {
        const hanziWriterEl = HanziWriter.create(
            document.getElementById('hanzi-container') as HTMLElement,
            hanziString,
            {
                width: 400,
                height: 400,
                padding: 5,
                drawingWidth: 15,
                onLoadCharDataSuccess: function (data) {
                    // console.log('Success!')
                },
                onLoadCharDataError: function (reason) {
                    // TODO: handle if hanziWriter has no character data for the character
                    console.log('Oh No! Something went wrong :(')
                },
            }
        )

        hanziWriterEl.quiz()
    })
</script>

<div id="hanzi-container" style="height: 400px; width: 400px"></div>

<style>
    ::global(.hanzi-writer-draw-stroke) {
        /* TODO: not working atm, should help with stroke rendering smoothness */
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>