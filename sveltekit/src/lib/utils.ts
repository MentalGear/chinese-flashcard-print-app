export function cn(...classes: (string | undefined | null | false)[]): string {
	return classes.filter(Boolean).join(' ')
}

export function esc(s: unknown): string {
	return String(s ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;')
}

export function isIOS(): boolean {
	if (typeof navigator === 'undefined') return false
	return (
		(/iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream) ||
		(/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
	)
}

export function generateId(): string {
	return crypto.randomUUID()
}

export function formatDefinitions(english: string, truncate = false): string[] {
	let clean = english || ''
	const hasMore = clean.endsWith(' (...)')
	if (hasMore) clean = clean.slice(0, -6)
	const parts = clean.split('; ').filter((x) => x.trim())
	if (hasMore && truncate) parts.push('...')
	return parts
}
