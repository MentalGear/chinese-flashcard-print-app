// Updates: how a new version reaches an open app.
//
// The service worker (sw.js) installs a new version as soon as it finds one
// and takes over the open pages; the page they show is still the old one
// until it reloads. So the app asks for a new version on launch, whenever
// it is shown again, when it comes back online and every half hour (the
// browser's own check is rare, and never while an installed app stays
// open), and says when one has arrived, with a button to reload into it.
// It says so too when the worker had to show the kept copy of the page (a
// slow connection) and the network then brought a different one.
// Settings → Backup shows the version and checks on request.

const CHECK_EVERY_MS = 30 * 60 * 1000

let registration: ServiceWorkerRegistration | undefined
let reloadOnChange = false // "Check for updates" was pressed: go straight to it
let arrived = false // a new version took over, the page is still the old one

export function setupUpdates() {
    if (!("serviceWorker" in navigator)) return
    const sw = navigator.serviceWorker
    // A worker already in charge at launch: a later change is an update.
    const hadController = !!sw.controller
    const register = () =>
        sw
            .register("./sw.js", { updateViaCache: "none" })
            .then((r) => (registration = r))
            .catch((err) => console.warn("Service worker registration failed:", err))
    if (document.readyState === "complete") register()
    else addEventListener("load", register, { once: true })

    sw.addEventListener("controllerchange", () => {
        if (reloadOnChange) location.reload()
        else if (hadController) showUpdateNote()
    })
    sw.addEventListener("message", (e) => {
        if (e.data?.type === "page-updated") showUpdateNote()
        if (e.data?.type === "version") showVersion(String(e.data.version))
    })
    const check = () => registration?.update().catch((err) => console.warn("Update check failed:", err))
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check()
    })
    addEventListener("online", check)
    setInterval(check, CHECK_EVERY_MS)
}

// ── The note ───────────────────────────────────────────────────────────
function showUpdateNote() {
    arrived = true
    let note = document.getElementById("update-note")
    if (!note) {
        note = document.createElement("div")
        note.id = "update-note"
        note.className = "update-note"
        note.setAttribute("role", "status")
        note.innerHTML = `<span>A new version is ready.</span>
            <button type="button" class="btn btn-primary" onclick="location.reload()">Reload</button>
            <button type="button" class="update-note-close" aria-label="Later" title="Later">✕</button>`
        note.querySelector(".update-note-close")?.addEventListener("click", () => {
            note!.classList.remove("is-shown")
            setTimeout(() => note!.remove(), 300)
        })
        document.body.appendChild(note)
    }
    requestAnimationFrame(() => note!.classList.add("is-shown"))
}

// ── Settings → Backup: the version, and a check on request ─────────────
function showVersion(v: string) {
    const el = document.getElementById("app-version")
    if (el) el.textContent = v === "dev" ? "Version: development" : `Version ${v}`
}
/** Asks the worker in charge for its version (the answer comes as a message). */
export function askVersion() {
    navigator.serviceWorker?.controller?.postMessage({ type: "version" })
}
;(window as any).checkForUpdates = async () => {
    const status = document.getElementById("update-status")
    const say = (t: string) => status && (status.textContent = t)
    if (arrived) return location.reload() // already here, the page only needs loading
    if (!registration) return say("Updates need the app to be opened online once.")
    say("Checking…")
    reloadOnChange = true
    try {
        await registration.update()
    } catch (err) {
        console.warn("Update check failed:", err)
        reloadOnChange = false
        return say("Couldn't check: no connection?")
    }
    // A new version installs and takes over by itself (controllerchange
    // reloads); none found means this is the newest.
    if (registration.installing || registration.waiting) say("Updating…")
    else {
        reloadOnChange = false
        say("This is the newest version.")
    }
}
