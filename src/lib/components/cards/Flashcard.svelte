<script lang="ts">
    import { type CardData } from '$lib/components/cards/types'
    import * as Card from '$lib/components/ui/card'
    import { audioSource } from '$lib/components/cards/audioStore'
    import { useMachine } from '@xstate/svelte'
    import { flashcardMachine } from '$lib/components/cards/flashcardMachine'
    import IconAudio from '@lucide/svelte/icons/play'
    import { fade } from 'svelte/transition'

    // TODO: refactor, more elgant code, better states

    let {
        data,
        isActive = false,
        lang = 'zh-CN',
        snapshot = $bindable(),
        onRequestForHanziWriting,
    } = $props<{
        data: CardData
        isActive: boolean
        lang?: string
        snapshot?: any
        onRequestForHanziWriting?: (str: string) => void
    }>()

    const { snapshot: machineSnapshot, send } = useMachine(flashcardMachine)

    // Sync internal machine snapshot to external prop
    $effect(() => {
        snapshot = $machineSnapshot
    })

    export function next() {
        send({ type: 'NEXT' })
    }

    export function reveal() {
        send({ type: 'REVEAL' })
    }

    // Sync data with machine
    $effect(() => {
        if (data) {
            send({ type: 'RESET', pinyin: data.pinyin })
        }
    })

    // Derived state for UI
    let showPinyinContainer = $derived(
        $machineSnapshot.matches('hinting') ||
            $machineSnapshot.matches('revealed') ||
            $machineSnapshot.matches('full')
    )

    let showMeaning = $derived($machineSnapshot.matches('full'))

    // Helper to determine blur state for a specific pinyin word (multi-word)
    function getMultiWordBlurState(index: number) {
        if ($machineSnapshot.matches('revealed') || $machineSnapshot.matches('full')) {
            return 'is-clear'
        }
        if ($machineSnapshot.matches('hinting')) {
            const step = $machineSnapshot.context.revealStep
            if (index < step) return 'is-clear'
        }
        return 'is-blurred'
    }

    // Helper for single word character splitting
    function getSingleWordChars(pinyin: string) {
        const chars = pinyin.split('')
        const step = $machineSnapshot.context.revealStep

        let visibleCount = 0
        if ($machineSnapshot.matches('revealed') || $machineSnapshot.matches('full')) {
            visibleCount = chars.length
        } else if ($machineSnapshot.matches('hinting')) {
            if (step === 0) visibleCount = 0
            else if (step === 1) visibleCount = Math.ceil(chars.length / 2)
            else visibleCount = chars.length
        }

        return chars.map((char, i) => ({
            char,
            isClear: i < visibleCount,
        }))
    }

    let showMoreMeaning = $state(false)
    let audioElement: HTMLAudioElement | null = null
    let audioCacheMap = new Map<string, HTMLAudioElement>()

    function toggleMore() {
        if ($machineSnapshot.matches('full') && data.en_more) {
            showMoreMeaning = !showMoreMeaning
        }
    }

    function playAudioWithWebSpeech() {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel()
            const speakWithVoice = () => {
                const utterance = new SpeechSynthesisUtterance(data.char)
                utterance.lang = lang
                const voices = window.speechSynthesis.getVoices()
                if (lang.startsWith('zh')) {
                    const tingting = voices.find((v) => v.name === 'Tingting')
                    if (tingting) utterance.voice = tingting
                } else {
                    const preferred = voices.find((v) => v.lang.startsWith(lang.slice(0, 2)))
                    if (preferred) utterance.voice = preferred
                }
                utterance.rate = 0.5
                window.speechSynthesis.speak(utterance)
            }
            const voices = window.speechSynthesis.getVoices()
            if (voices.length > 0) {
                speakWithVoice()
            } else {
                // Wait for voices to load
                window.speechSynthesis.onvoiceschanged = () => {
                    speakWithVoice()
                    window.speechSynthesis.onvoiceschanged = null
                }
            }
        } else {
            console.error('Web Speech API not supported')
        }
    }

    async function playAudioWithAudioCMN() {
        const { generateAudioCMNUrl } = await import('$lib/components/cards/pinyinUtils')
        for (let i = 0; i < data.pinyin.length; i++) {
            const url = generateAudioCMNUrl(data.pinyin[i])
            try {
                if (audioElement) {
                    audioElement.pause()
                    audioElement.currentTime = 0
                }
                audioElement = audioCacheMap.get(url) || new Audio(url)
                if (!audioCacheMap.has(url)) audioCacheMap.set(url, audioElement)
                await new Promise((resolve, reject) => {
                    if (audioElement) {
                        audioElement.onended = () => resolve(undefined)
                        audioElement.onerror = reject
                        audioElement.play().catch(reject)
                    }
                })

                // Small pause between syllables
                if (i < data.pinyin.length - 1) {
                    await new Promise((resolve) => setTimeout(resolve, 50))
                }
            } catch (err) {
                console.error(`Failed to play audio for ${data.pinyin[i]}:`, err)
            }
        }
    }

    function playAudio() {
        // audio-cmn only has Chinese files; fall back to WebSpeech for other langs
        if ($audioSource === 'webspeech' || !lang.startsWith('zh')) {
            playAudioWithWebSpeech()
        } else {
            playAudioWithAudioCMN()
        }
    }

    function handleInteraction() {
        if (!isActive) return

        if ($machineSnapshot.matches('revealed') || $machineSnapshot.matches('full')) {
            playAudio()
        } else {
            send({ type: 'NEXT' })
        }
    }

    // Preload audio files when card becomes active (audio-cmn only)
    $effect(() => {
        if (isActive && $audioSource === 'audio-cmn') {
            import('$lib/components/cards/pinyinUtils').then(({ generateAudioCMNUrl }) => {
                data.pinyin.forEach((py: string) => {
                    const url = generateAudioCMNUrl(py)
                    if (!audioCacheMap.has(url)) {
                        const audio = new Audio(url)
                        audio.load()
                        audioCacheMap.set(url, audio)
                    }
                })
            })
        }
    })

    let hasPlayedRevealedAudio = false

    // Play audio when entering revealed state
    $effect(() => {
        if ($machineSnapshot.matches('revealed')) {
            if (isActive && !hasPlayedRevealedAudio) {
                playAudio()
                hasPlayedRevealedAudio = true
            }
        } else {
            hasPlayedRevealedAudio = false
        }
    })

    // Cleanup
    $effect(() => {
        return () => {
            audioCacheMap.forEach((audio) => {
                audio.pause()
                audio.src = ''
            })
            audioCacheMap.clear()
        }
    })

    function onclickChar() {
        if (!isActive) return
        onRequestForHanziWriting?.(data.char)
    }
</script>

<div class="card-container">
    <Card.Root class="card-wrapper {isActive ? 'scale-100 opacity-100' : 'scale-90 opacity-50'}">
        <Card.Content class="flex h-full w-full flex-col items-center justify-center p-10">
            <!-- Character -->
            <div class="char-main" onclick={onclickChar}>
                {data.char}
            </div>

            <!-- Content Stack -->
            <div class="content-stack">
                <!-- Pinyin -->
                <div
                    class="pinyin-container {showPinyinContainer ? 'is-visible' : 'is-hidden'}"
                    onclick={handleInteraction}
                    role="button"
                    tabindex="0"
                    onkeydown={(e) => e.key === 'Enter' && handleInteraction()}
                >
                    <div class="pinyin-text flex place-content-center place-items-center">
                        <!-- Pinyin display -->
                        {#if $machineSnapshot.matches('revealed') || $machineSnapshot.matches('full')}
                            <!-- icon -->
                            <!-- TODO:
                            - maybe show icon only while playing, as an indicator to the user that they can press the text to play it
                            - maybe make pinyin text more centered using padding-right or so -->
                            <div transition:fade>
                                <IconAudio class="mt-2.5 size-5 opacity-50" />
                            </div>
                        {/if}
                        <!-- Pinyin Characters -->
                        {#if data.pinyin.length === 1}
                            <!-- Single Word: Split into characters -->
                            <div class="flex gap-px">
                                {#each getSingleWordChars(data.pinyin[0]) as charData}
                                    <span
                                        class="blur-item {charData.isClear
                                            ? 'is-clear'
                                            : 'is-blurred'}"
                                    >
                                        {charData.char}
                                    </span>
                                {/each}
                            </div>
                        {:else}
                            <!-- Multi Word: Word by word -->
                            {#each data.pinyin as py, i}
                                <span class="blur-item {getMultiWordBlurState(i)}">
                                    {py}
                                </span>
                            {/each}
                        {/if}
                    </div>
                </div>

                <!-- Meaning -->
                <div
                    class="meaning-box {showMeaning ? 'is-visible' : 'is-hidden'}"
                    onclick={toggleMore}
                    role="button"
                    tabindex="0"
                    onkeydown={(e) => e.key === 'Enter' && toggleMore()}
                >
                    <span class="meaning-text">
                        {data.en}
                        {#if showMoreMeaning && data.en_more}
                            <span>; {data.en_more.join(', ')}</span>
                        {:else if data.en_more}
                            <span class="more-indicator">...</span>
                        {/if}
                    </span>
                </div>
            </div>
        </Card.Content>
    </Card.Root>
</div>

<style lang="sass">
    @reference "tailwindcss";

    .card-container 
        @apply relative flex h-full w-full flex-col items-center justify-center;
    
    // IMPORTANT: needs global if a class is pushed down a shadcn-svelte component to be added to its nodes
    // otherwise the compiler will strip this class
    :global(.card-wrapper)
        @apply aspect-square
        @apply max-h-[80vh]
        /* @apply min-h-[350px] */
        @apply w-[80vw] max-w-[340px]
        @apply w-full
        @apply flex flex-col items-center justify-center overflow-hidden rounded-4xl transition-all duration-500;
        /* bg-card and text-card-foreground are handled by Card.Root default styles, but we keep them for safety if needed or overrides */
        /* @apply shadow-[0_20px_40px_-10px_rgba(60,50,40,0.15),0_0_0_1px_rgba(0,0,0,0.02)]; */
    

    .char-main
        @apply shrink-0 text-center font-serif text-[5.5rem] transition-transform duration-500;
        font-family: sans-serif;
        line-height: 1.1;

    .content-stack
        @apply flex gap-4 w-full flex-col items-center transition-all duration-500;
    

    .pinyin-container
        @apply flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl transition-all duration-500;
    

    .pinyin-container.is-visible
        @apply mt-5 max-h-[80px] px-3 py-1 opacity-100;
    

    .pinyin-container.is-hidden 
        @apply mt-0 max-h-0 py-0 opacity-0;
    

    .pinyin-text 
        font-family: 'Andika', sans-serif; /* Andika font for better pinyin display */
        @apply flex flex-wrap justify-center gap-3 text-4xl;
        color: var(--accent);
    

    .blur-item 
        @apply transition-all duration-500;
    

    .blur-item.is-clear 
        @apply opacity-100 blur-none;
    

    .blur-item.is-blurred 
        @apply opacity-50;
        filter: blur(5px);
    
    .meaning-box 
        @apply w-full cursor-pointer overflow-hidden text-center text-[1.2rem] transition-all duration-500;
        color: var(--muted-foreground);
    

    .meaning-box.is-visible 
        @apply max-h-[150px] translate-y-0 opacity-100;
    

    .meaning-box.is-hidden 
        @apply max-h-0 translate-y-[10px] opacity-0;
    

    .meaning-text 
        @apply transition-all delay-75 duration-500;
    

    .more-indicator 
        @apply ml-1 align-middle text-base font-bold;
        color: color-mix(in srgb, var(--muted-foreground), transparent 50%);

</style>
