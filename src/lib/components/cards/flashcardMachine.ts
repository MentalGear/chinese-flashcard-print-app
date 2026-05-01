import { setup, assign } from 'xstate';

export type FlashcardContext = {
    pinyin: string[];
    revealStep: number;
    totalSteps: number;
};

export type FlashcardEvent = 
    | { type: 'NEXT' }
    | { type: 'REVEAL' }
    | { type: 'RESET'; pinyin: string[] };

export const flashcardMachine = setup({
    types: {
        context: {} as FlashcardContext,
        events: {} as FlashcardEvent,
    },
    actions: {
        incrementStep: assign({
            revealStep: ({ context }) => context.revealStep + 1
        }),
        resetContext: assign(({ event }) => {
            if (event.type !== 'RESET') return {};
            const pinyin = event.pinyin;
            // Calculate total steps
            // Step 0: Blurred
            // Single word: Step 1 (50%), Step 2 (100%) -> Total 2 steps to reach revealed
            // Multi word (N): Step 1 (Word 1), ... Step N (Word N) -> Total N steps to reach revealed
            const totalSteps = pinyin.length === 1 ? 2 : pinyin.length;
            return {
                pinyin,
                revealStep: 0,
                totalSteps
            };
        })
    }
}).createMachine({
    id: 'flashcard',
    initial: 'idle',
    context: {
        pinyin: [],
        revealStep: 0,
        totalSteps: 0
    },
    states: {
        idle: {
            on: {
                NEXT: { target: 'hinting' },
                REVEAL: { target: 'revealed' },
                RESET: { target: 'idle', actions: 'resetContext' }
            }
        },
        hinting: {
            on: {
                NEXT: [
                    {
                        guard: ({ context }) => context.revealStep < context.totalSteps,
                        actions: 'incrementStep',
                        target: 'hinting'
                    },
                    {
                        target: 'revealed'
                    }
                ],
                REVEAL: { target: 'revealed' },
                RESET: { target: 'idle', actions: 'resetContext' }
            },
            always: [
                {
                    guard: ({ context }) => context.revealStep >= context.totalSteps,
                    target: 'revealed'
                }
            ]
        },
        revealed: {
            on: {
                NEXT: { target: 'full' },
                REVEAL: { target: 'full' },
                RESET: { target: 'idle', actions: 'resetContext' }
            }
        },
        full: {
            on: {
                RESET: { target: 'idle', actions: 'resetContext' }
            }
        }
    }
});
