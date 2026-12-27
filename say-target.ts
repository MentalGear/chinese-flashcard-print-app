// ── A word you can hear: one component for every place that shows one ─────
// An element with data-say="<word>" says the word when clicked or tapped:
// a card's characters (the part above its rule), the quiz's characters.
// Its pointer and a soft tint under it show that before the click
// (index.html, SAY TARGETS). While the word plays, every element with
// data-say-scope="<word>" has .is-saying, which lights up its pinyin: the
// card or quiz card it sits in. audio.ts says when a word starts and stops
// (the "saying" event), whoever asked for it: Hear it, a quiz answer, S.
import { sayWord } from "./audio.ts"

export function setupSayTargets() {
    document.addEventListener("click", (e) => {
        const t = e.target as HTMLElement
        const el = t.closest<HTMLElement>("[data-say]")
        if (!el?.dataset.say) return
        // a button inside it is its own (Kokoro's, say); editing and choosing
        // cards to print aren't listening
        const btn = t.closest("button")
        if (btn && btn !== el && el.contains(btn)) return
        if (el.closest(".is-editing, [data-action='select-card'], .in-selection")) return
        void sayWord(el.dataset.say)
    })
    document.addEventListener("saying", (e) => {
        const word = (e as CustomEvent<string | null>).detail
        document.querySelectorAll(".is-saying").forEach((x) => x.classList.remove("is-saying"))
        if (word) document.querySelectorAll(`[data-say-scope="${CSS.escape(word)}"]`).forEach((x) => x.classList.add("is-saying"))
    })
}
/** The attributes of a word you can hear (data-say), for the markup. */
export const sayAttrs = (word: string) => `data-say="${word.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)}"`
export const scopeAttrs = (word: string) => `data-say-scope="${word.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)}"`
