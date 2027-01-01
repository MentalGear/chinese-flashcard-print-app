// ── A note with Undo ────────────────────────────────────────────────────────
// One at a time, at the bottom of the page: what just happened, and Undo.
// It fades in and out (index.html .toast), and goes by itself after a while
// or when the next one comes.
import { esc } from "./ui.ts"

let timer: ReturnType<typeof setTimeout> | undefined
let undoing: (() => void) | null = null

function box(): HTMLElement {
    let el = document.getElementById("toast")
    if (!el) {
        el = document.createElement("div")
        el.id = "toast"
        el.className = "toast"
        el.setAttribute("role", "status")
        el.setAttribute("aria-live", "polite")
        document.body.appendChild(el)
        el.addEventListener("click", (e) => {
            if (!(e.target as HTMLElement).closest("[data-toast-undo]")) return
            const u = undoing
            hideToast()
            u?.()
        })
    }
    return el
}
export function showUndo(text: string, undo: () => void, ms = 6000) {
    const el = box()
    // over a window open as a modal (Settings on a phone, say) it would sit
    // under it, in the page: it goes inside that window instead
    const host = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].filter((d) => d.matches(":modal")).at(-1) ?? document.body
    if (el.parentElement !== host) host.appendChild(el)
    undoing = undo
    el.innerHTML = `<span>${esc(text)}</span><button type="button" class="toast-undo" data-toast-undo>Undo</button>`
    el.classList.add("is-on")
    clearTimeout(timer)
    timer = setTimeout(hideToast, ms)
}
export function hideToast() {
    clearTimeout(timer)
    undoing = null
    document.getElementById("toast")?.classList.remove("is-on")
}
