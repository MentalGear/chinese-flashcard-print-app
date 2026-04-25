import { chinesePack } from './chinese'
import { spanishPack } from './spanish'
import type { LanguagePack } from '$lib/language-pack'

export const PACKS: Record<string, LanguagePack> = {
	chinese: chinesePack,
	spanish: spanishPack
}

export function getPack(id: string): LanguagePack {
	return PACKS[id] ?? chinesePack
}

export { chinesePack, spanishPack }
