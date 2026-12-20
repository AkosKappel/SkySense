// Official weather warnings (X-01) from the national weather services through MeteoAlarm, read
// from their CAP messages. The level and the hazard are ours to name in every language; the
// headline and the description are the service's own, in its languages (usually its own and
// English), so the reader gets theirs where the service wrote it and English otherwise. The CAP
// messages are read on the server (`#lib/server/warnings.ts`); this module stays light for the page.

/** MeteoAlarm's awareness levels: 2 yellow, 3 orange, 4 red (1, green, is no warning). */
export type WarningLevel = 2 | 3 | 4;

/** MeteoAlarm's awareness types (CAP profile v2.0); 11 is unused. */
export const hazards = {
	1: 'wind',
	2: 'snowIce',
	3: 'thunderstorm',
	4: 'fog',
	5: 'heat',
	6: 'cold',
	7: 'coastal',
	8: 'fire',
	9: 'avalanche',
	10: 'rain',
	12: 'flood',
	13: 'rainFlood'
} as const;
export type Hazard = (typeof hazards)[keyof typeof hazards];

export type WarningText = { headline: string; description: string; instruction?: string };

export type Warning = {
	id: string;
	level: WarningLevel;
	hazard: Hazard | null;
	/** The place's wall-clock time, like the forecast's. */
	onset: string;
	expires: string;
	/** The weather service that issued it, in its own words. */
	sender: string;
	web?: string;
	/** By the app's language codes, plus `first`: the service's first language, when no other fits. */
	texts: Record<string, WarningText>;
};

/** The service's words in the reader's language, else English, else its first language. */
export function warningText(warning: Warning, locale: string): WarningText {
	return warning.texts[locale] ?? warning.texts.en ?? warning.texts.first;
}

/** Red first, then the soonest; ended ones (by the place's time `now`) left out. */
export function currentWarnings(warnings: Warning[], now: string): Warning[] {
	return warnings
		.filter((w) => w.expires > now)
		.sort((a, b) => b.level - a.level || a.onset.localeCompare(b.onset));
}
