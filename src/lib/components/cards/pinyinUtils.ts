// Convert pinyin with tone marks to pinyin with tone numbers
// e.g., "shuǐ" -> "shui3", "xì" -> "xi4"

const toneMap: Record<string, { base: string; tone: string }> = {
	// Tone 1 (ā, ē, ī, ō, ū, ǖ)
	ā: { base: 'a', tone: '1' },
	ē: { base: 'e', tone: '1' },
	ī: { base: 'i', tone: '1' },
	ō: { base: 'o', tone: '1' },
	ū: { base: 'u', tone: '1' },
	ǖ: { base: 'v', tone: '1' },
	// Tone 2 (á, é, í, ó, ú, ǘ)
	á: { base: 'a', tone: '2' },
	é: { base: 'e', tone: '2' },
	í: { base: 'i', tone: '2' },
	ó: { base: 'o', tone: '2' },
	ú: { base: 'u', tone: '2' },
	ǘ: { base: 'v', tone: '2' },
	// Tone 3 (ǎ, ě, ǐ, ǒ, ǔ, ǚ)
	ǎ: { base: 'a', tone: '3' },
	ě: { base: 'e', tone: '3' },
	ǐ: { base: 'i', tone: '3' },
	ǒ: { base: 'o', tone: '3' },
	ǔ: { base: 'u', tone: '3' },
	ǚ: { base: 'v', tone: '3' },
	// Tone 4 (à, è, ì, ò, ù, ǜ)
	à: { base: 'a', tone: '4' },
	è: { base: 'e', tone: '4' },
	ì: { base: 'i', tone: '4' },
	ò: { base: 'o', tone: '4' },
	ù: { base: 'u', tone: '4' },
	ǜ: { base: 'v', tone: '4' }
};

export function pinyinToNumbered(pinyin: string): string {
	let result = pinyin.toLowerCase();
	let tone = '5'; // Default to neutral tone

	// Find and replace tone mark
	for (const [toneChar, { base, tone: toneNum }] of Object.entries(toneMap)) {
		if (result.includes(toneChar)) {
			result = result.replace(toneChar, base);
			tone = toneNum;
			break;
		}
	}

	return result + tone;
}

export function generateAudioCMNUrl(pinyin: string): string {
	const numbered = pinyinToNumbered(pinyin);
	return `https://github.com/hugolpz/audio-cmn/raw/ff9ed3d0c631195bd2c06f39450f3264c7124040/64k/syllabs/cmn-${numbered}.mp3`;
}
