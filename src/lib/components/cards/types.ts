export type CharDetail = {
	codepoint: string | null;
	stroke_count: number | null;
	hint: string | null;
	is_verified: number | null;
	original_meaning: string | null;
	pinyin_frequency: number | null;
	trad_or_simp_alternate_char: string | null;
	modern_variants: string[] | null;
	variant_of: string | null;
};

export type ComponentEntry = {
	character: string | null;
	type: string[] | null;
	hint: string | null;
};

export type CardData = {
	id: string;
	char: string;
	pinyin: string[];
	en: string;
	en_more?: string[];
	tags: string[];
	decomp: string;
	ex: string;
	audioUrl?: string;
	detail?: CharDetail | null;
	components?: ComponentEntry[];
};


