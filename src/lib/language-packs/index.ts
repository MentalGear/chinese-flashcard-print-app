import { chinesePack } from './chinese'
import { spanishPack } from './spanish'
import type { LanguagePack } from '$lib/language-pack'

export const PACKS: Record<string, LanguagePack> = {
	chinese: chinesePack,
	spanish: spanishPack
}

export function getPack(id: string): LanguagePack {
	const pack = PACKS[id]
	if (!pack) {
		if (id) console.warn(`[getPack] unknown language id "${id}", falling back to chinese`)
		return chinesePack
	}
	return pack
}

export { chinesePack, spanishPack }
