import { formatCoordinates, parseCoordinates, type Coordinates, type Hour } from '#lib/weather.js';

/** The place's wall-clock time as `YYYY-MM-DDTHH:MM`, the form the forecast's times use. */
export function placeNow(utcOffsetSeconds: number, nowMs: number): string {
	return new Date(nowMs + utcOffsetSeconds * 1000).toISOString().slice(0, 16);
}

/** The hours from the current one on, so a wall left offline does not show hours gone by. */
export function upcoming(hours: Hour[], localNow: string): Hour[] {
	const thisHour = `${localNow.slice(0, 13)}:00`;
	return hours.filter((hour) => hour.time >= thisHour);
}

/**
 * A few pixels' shift that changes every hour and repeats every nine, so a screen left on all
 * day never shows the same pixels for long (burn-in on OLED and old LCD panels).
 */
export function burnInShift(hour: number): { x: number; y: number } {
	const step = 4;
	return { x: ((hour % 3) - 1) * step, y: ((Math.floor(hour / 3) % 3) - 1) * step };
}

/**
 * What a wall shows (F-31), from its address: `?show=clock&show=now&size=l`, so a layout can be
 * bookmarked or sent to another device. A cookie keeps the last saved one for the plain address.
 * The blocks keep this order; the first three form the big column in landscape.
 */
export const wallBlocks = [
	'clock',
	'date',
	'now',
	'rain',
	'sentence',
	'umbrella',
	'wear',
	'commute',
	'readings',
	'hours',
	'tomorrow'
] as const;
export type WallBlock = (typeof wallBlocks)[number];
export const heroBlocks: readonly WallBlock[] = ['clock', 'date', 'now'];
export const wallSizes = ['s', 'm', 'l'] as const;
export type WallSize = (typeof wallSizes)[number];
/** After sunset (F-32): dimmed as by day's layout, the clock alone, or nearly black. */
export const nightModes = ['dim', 'clock', 'dark'] as const;
export type NightMode = (typeof nightModes)[number];
/** A second place beside the first (F-32), as `48.15,17.11/Bratislava` in the address. */
export type OtherPlace = { coordinates: Coordinates; name: string };
export type WallLayout = {
	blocks: WallBlock[];
	size: WallSize;
	night: NightMode;
	also: OtherPlace | null;
};

export const wallPresets = {
	/** What the wall showed before it could be set up, and the rain banner when rain turns. */
	standard: ['clock', 'date', 'now', 'rain', 'sentence', 'umbrella', 'readings', 'hours'],
	clock: ['clock', 'date', 'now'],
	forecast: ['now', 'rain', 'umbrella', 'wear', 'hours', 'tomorrow'],
	everything: [...wallBlocks]
} satisfies Record<string, WallBlock[]>;

function parseOther(value: string | null): OtherPlace | null {
	if (!value) return null;
	const slash = value.indexOf('/');
	const coordinates = parseCoordinates(slash === -1 ? value : value.slice(0, slash));
	if (!coordinates) return null;
	const name =
		slash === -1
			? ''
			: value
					.slice(slash + 1)
					.trim()
					.slice(0, 80);
	return { coordinates, name };
}

/** The last saved layout on this device, for an address that names none (the plain wall link). */
export const WALL_COOKIE = 'skysense_wall';

/** What the address asks for, else the layout saved on this device, else the standard wall. */
export function chosenLayout(
	params: Pick<URLSearchParams, 'get' | 'getAll' | 'has'>,
	saved: string | undefined
): WallLayout {
	const asked = ['show', 'size', 'night', 'also'].some((key) => params.has(key));
	return wallLayout(asked ? params : new URLSearchParams(saved));
}

export function wallLayout(params: Pick<URLSearchParams, 'get' | 'getAll'>): WallLayout {
	const chosen = new Set(params.getAll('show'));
	const blocks = wallBlocks.filter((block) => chosen.has(block));
	return {
		blocks: blocks.length ? blocks : [...wallPresets.standard],
		size: wallSizes.find((s) => s === params.get('size')) ?? 'm',
		night: nightModes.find((n) => n === params.get('night')) ?? 'dim',
		also: parseOther(params.get('also'))
	};
}

/** The address of a layout, the default parts left out so a plain wall keeps its plain address. */
export function wallQuery({ blocks, size, night, also }: WallLayout): string {
	const params = new URLSearchParams();
	const standard = blocks.join() === wallPresets.standard.join();
	if (!standard) for (const block of blocks) params.append('show', block);
	if (size !== 'm') params.set('size', size);
	if (night !== 'dim') params.set('night', night);
	if (also) params.set('also', otherValue(also));
	const query = params.toString();
	return query ? `?${query}` : '';
}

export const otherValue = ({ coordinates, name }: OtherPlace) =>
	`${formatCoordinates(coordinates)}/${name}`;

/** After the place's sunset and before midnight, tomorrow is what people ask about. */
export const isEvening = (localNow: string, sunset: string | null) =>
	sunset !== null && localNow >= sunset && localNow.slice(0, 10) === sunset.slice(0, 10);
