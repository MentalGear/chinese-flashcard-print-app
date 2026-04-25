export function applyTheme(theme: string): void {
	if (typeof document === 'undefined') return
	const root = document.documentElement

	const hexToRgba = (hex: string, alpha: number) => {
		const r = parseInt(hex.slice(1, 3), 16)
		const g = parseInt(hex.slice(3, 5), 16)
		const b = parseInt(hex.slice(5, 7), 16)
		return `rgba(${r}, ${g}, ${b}, ${alpha})`
	}

	if (theme === 'warm-sepia') {
		root.style.setProperty('--bg', '#f2ece0')
		root.style.setProperty('--card-bg', '#f9f5ed')
		root.style.setProperty('--primary', '#5d4037')
		root.style.setProperty('--secondary', '#795548')
		root.style.setProperty('--accent', '#d7ccc8')
		root.style.setProperty('--border', '#c7b7a7')
		root.style.setProperty('--ink', '#3e2723')
		root.style.setProperty('--label', '#8d6e63')
		root.style.setProperty('--shadow', hexToRgba('#3e2723', 0.12))
	} else if (theme === 'antique') {
		root.style.setProperty('--bg', '#f5f2e8')
		root.style.setProperty('--card-bg', '#fdfaf0')
		root.style.setProperty('--primary', '#5d4037')
		root.style.setProperty('--secondary', '#8d6e63')
		root.style.setProperty('--accent', '#e1daca')
		root.style.setProperty('--border', '#d7ccc8')
		root.style.setProperty('--ink', '#432818')
		root.style.setProperty('--label', '#99582a')
		root.style.setProperty('--shadow', hexToRgba('#432818', 0.1))
	} else {
		root.style.removeProperty('--bg')
		root.style.removeProperty('--card-bg')
		root.style.removeProperty('--primary')
		root.style.removeProperty('--secondary')
		root.style.removeProperty('--accent')
		root.style.removeProperty('--border')
		root.style.removeProperty('--ink')
		root.style.removeProperty('--label')
		root.style.removeProperty('--shadow')
	}
}

export function applyFrontFaceFont(font: 'default' | 'noto'): void {
	if (typeof document === 'undefined') return
	const value =
		font === 'noto' ? "'Noto Sans SC', sans-serif" : "'Playfair Display', Georgia, serif"
	document.documentElement.style.setProperty('--font-chinese', value)
}
