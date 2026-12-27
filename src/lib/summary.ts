// The plain-language summary (S-01): a sentence or two about rain or snow in the next 24 hours, and
// one about the most notable other thing (strong gusts, frost, heat), hedged in between when the
// ensemble's runs disagree. Returns keys and raw
// values; each language writes its own whole sentence (AGENTS.md, Languages).
import { STRONG_GUST_KMH } from '#lib/format.js';
import { isFalling, rainSpells, type Hour, type RainWindow } from '#lib/weather.js';

export const HOT = 30;
const WINDOW = 24;

type Fall = 'rain' | 'snow' | 'thunder';

export type Sentence =
	| { key: 'dry' }
	| { key: 'later'; fall: Fall; from: string; hours: number; today: boolean }
	| { key: 'rest'; fall: Fall; from: string; today: boolean }
	/** It falls now, or (`likely`) it probably will within the hour. */
	| { key: 'now' | 'likely'; fall: Fall; until: string; today: boolean }
	/** Shown by the icons, but below RAIN_LIKELY. */
	| { key: 'maybe'; fall: Fall; from: string; until: string; today: boolean }
	/** Likely rain after the stretch the first sentence is about. */
	| { key: 'next'; fall: Fall; from: string; today: boolean }
	| { key: 'dryAfter' }
	| { key: 'all'; fall: Fall }
	| { key: 'gusts'; gust: number; time: string; today: boolean }
	| { key: 'frost'; min: number; time: string; today: boolean }
	| { key: 'heat'; max: number; time: string }
	| { key: 'timingUnsure' }
	| { key: 'dryUnsure' };

/**
 * Below this share of ensemble runs with rain at the hour it starts, the start time is a guess;
 * from this share somewhere in a "dry" day, the dry is not certain either (C-03).
 */
export const RUNS_AGREE = 50;
export const RUNS_SOME = 40;

const hoursBetween = (from: string, until: string) =>
	Math.round((Date.parse(`${until}Z`) - Date.parse(`${from}Z`)) / 3_600_000);

// Sleet reads as rain to someone deciding on an umbrella.
const fallOf = ({ kind }: RainWindow): Fall => (kind === 'mixed' ? 'rain' : kind);

/** The first stretch of rain, then whether more is likely or it stays dry. */
function precipitation(hours: Hour[]): Sentence[] {
	const [first, ...others] = rainSpells(hours, WINDOW);
	if (!first) return [{ key: 'dry' }];
	const fall = fallOf(first);
	const { from, until } = first;
	const isToday = (time: string) => time.slice(0, 10) === hours[0].time.slice(0, 10);
	if (first.startsNow && first.openEnded) return [{ key: 'all', fall }];
	if (first.likely && first.openEnded) return [{ key: 'rest', fall, from, today: isToday(from) }];

	const next = others.find((spell) => spell.likely);
	const after: Sentence[] = next
		? [{ key: 'next', fall: fallOf(next), from: next.from, today: isToday(next.from) }]
		: [];
	if (first.likely && !first.startsNow) {
		const lasts = hoursBetween(from, until);
		return [{ key: 'later', fall, from, hours: lasts, today: isToday(from) }, ...after];
	}
	if (!others.length && !first.openEnded) after.push({ key: 'dryAfter' });
	if (!first.startsNow) {
		return [{ key: 'maybe', fall, from, until, today: isToday(from) }, ...after];
	}
	const key = isFalling(hours[0].condition) ? 'now' : 'likely';
	return [{ key, fall, until, today: isToday(until) }, ...after];
}

function notable(hours: Hour[], nowTemp: number): Sentence | null {
	const window = hours.slice(0, WINDOW);
	// The window reaches into tomorrow, so these say which day when it is not today.
	const isToday = (h: Hour) => h.time.startsWith(window[0].time.slice(0, 10));
	const gustiest = window.reduce((a, b) => (b.gust > a.gust ? b : a));
	if (gustiest.gust >= STRONG_GUST_KMH) {
		return { key: 'gusts', gust: gustiest.gust, time: gustiest.time, today: isToday(gustiest) };
	}
	const frost = window.find((h) => h.temp <= 0);
	if (nowTemp > 0 && frost) {
		const min = Math.min(...window.map((h) => h.temp));
		return { key: 'frost', min, time: frost.time, today: isToday(frost) };
	}
	// Heat only today: "around 12:00" read at 18:00 would sound like today, not tomorrow.
	const today = window.filter((h) => h.time.startsWith(window[0].time.slice(0, 10)));
	const hottest = today.reduce((a, b) => (b.temp > a.temp ? b : a));
	if (hottest.temp >= HOT) return { key: 'heat', max: hottest.temp, time: hottest.time };
	return null;
}

/** Hedges when the ensemble's runs disagree with the sentence; says nothing when they agree. */
function hedge(hours: Hour[], first: Sentence): Sentence | null {
	if (first.key === 'later' || first.key === 'rest') {
		const start = hours.find((h) => h.time === first.from);
		if (start?.spread && start.spread.rain < RUNS_AGREE) return { key: 'timingUnsure' };
	}
	if (first.key === 'dry') {
		const most = Math.max(...hours.slice(0, WINDOW).map((h) => h.spread?.rain ?? 0));
		if (most >= RUNS_SOME) return { key: 'dryUnsure' };
	}
	return null;
}

/** `hours` start at the current hour. */
export function summarize(hours: Hour[], nowTemp: number): Sentence[] {
	if (!hours.length) return [];
	const rain = precipitation(hours);
	return [...rain, hedge(hours, rain[0]), notable(hours, nowTemp)].filter((s) => s !== null);
}
