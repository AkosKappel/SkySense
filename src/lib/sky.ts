// The living sky (U-01): the page background follows the sun and the clouds at the place.
// The sun's position comes from the forecast's sunrise and sunset (D-10), not from astronomy code.
import type { Condition, Day } from '#lib/weather.js';

export type SkyKind =
	'night-clear' | 'night-cloudy' | 'dawn' | 'day-clear' | 'day-cloudy' | 'dusk' | 'storm';

export type Sky = {
	/** Top to bottom. */
	stops: string[];
	/** The same sky for the light theme (U-05): pale, for dark text. */
	light: string[];
	/** A soft light from the sun or the moon, placed in % of the screen. */
	glow?: { color: string; alpha: number; at: [number, number] };
	/** How brightly the stars show, 0 to 1. */
	stars?: number;
};

// White text must stay readable on every sky, so even the day sky is a deep blue (U-11); in
// the light theme dark text must, so every light sky is pale. sky.test.ts measures each colour
// under the tile glass.
export const skies: Record<SkyKind, Sky> = {
	'night-clear': {
		stops: ['#0b1026', '#141c47', '#1e1b4b'],
		light: ['#a5b4fc', '#c7d2fe', '#e0e7ff'],
		stars: 1
	},
	'night-cloudy': {
		stops: ['#111827', '#1f2937', '#272a3d'],
		light: ['#94a3b8', '#cbd5e1', '#e2e8f0']
	},
	dawn: {
		stops: ['#1e3a8a', '#5b21b6', '#7c2d12'],
		light: ['#c7d2fe', '#f5d0fe', '#fed7aa'],
		glow: { color: '#f59e0b', alpha: 0.2, at: [15, 110] }
	},
	'day-clear': {
		stops: ['#1c46c4', '#1e40af', '#1e3a8a'],
		light: ['#7dd3fc', '#bae6fd', '#e0f2fe'],
		glow: { color: '#fde68a', alpha: 0.08, at: [85, -10] }
	},
	'day-cloudy': {
		stops: ['#475569', '#3f4b5e', '#334155'],
		light: ['#cbd5e1', '#e2e8f0', '#f1f5f9']
	},
	dusk: {
		stops: ['#1e3a8a', '#312e81', '#1e1b4b'],
		light: ['#fed7aa', '#e9d5ff', '#c7d2fe'],
		glow: { color: '#f59e0b', alpha: 0.22, at: [85, -10] }
	},
	storm: {
		stops: ['#1f2937', '#2e1065', '#1e1b4b'],
		light: ['#a8a29e', '#c4b5fd', '#e2e8f0'],
		glow: { color: '#a78bfa', alpha: 0.2, at: [50, -10] }
	}
};

const GOLDEN_MINUTES = 45;
const OVERCAST: Condition[] = ['cloudy', 'fog', 'drizzle', 'rain', 'showers', 'snow'];

const minutes = (time: string) => Date.parse(`${time}Z`) / 60_000;

export function skyKind(
	at: { time: string; isDay: boolean; condition: Condition },
	day: Pick<Day, 'sunrise' | 'sunset'>
): SkyKind {
	if (at.condition === 'thunder') return 'storm';
	const overcast = OVERCAST.includes(at.condition);
	const t = minutes(at.time);
	if (!overcast && day.sunrise && Math.abs(t - minutes(day.sunrise)) <= GOLDEN_MINUTES)
		return 'dawn';
	if (!overcast && day.sunset && Math.abs(t - minutes(day.sunset)) <= GOLDEN_MINUTES) return 'dusk';
	if (at.isDay) return overcast ? 'day-cloudy' : 'day-clear';
	return overcast ? 'night-cloudy' : 'night-clear';
}

const mixHex = (a: string, b: string, t: number) =>
	'#' +
	[1, 3, 5]
		.map((i) => {
			const [x, y] = [a, b].map((hex) => parseInt(hex.slice(i, i + 2), 16));
			return Math.round(x + (y - x) * t)
				.toString(16)
				.padStart(2, '0');
		})
		.join('');

/** The sky `t` of the way from `a` to `b`; a glow only one of them has fades in or out. */
export function mixSkies(a: Sky, b: Sky, t: number): Sky {
	const glowA = a.glow ?? (b.glow && { ...b.glow, alpha: 0 });
	const glowB = b.glow ?? (a.glow && { ...a.glow, alpha: 0 });
	return {
		stops: a.stops.map((stop, i) => mixHex(stop, b.stops[i], t)),
		light: a.light.map((stop, i) => mixHex(stop, b.light[i], t)),
		glow:
			glowA && glowB
				? {
						color: mixHex(glowA.color, glowB.color, t),
						alpha: glowA.alpha + (glowB.alpha - glowA.alpha) * t,
						at: [0, 1].map((i) => glowA.at[i] + (glowB.at[i] - glowA.at[i]) * t) as [number, number]
					}
				: undefined,
		stars: (a.stars ?? 0) + ((b.stars ?? 0) - (a.stars ?? 0)) * t
	};
}

/**
 * The sky at a moment, blended between the kinds so dawn and dusk come on gradually: night turns
 * to dawn by sunrise and to day 45 minutes later, the other way round at sunset. In five-minute
 * steps, so a wall display repaints a few times an hour, not every minute.
 */
export function skyPaint(
	at: { time: string; isDay: boolean; condition: Condition },
	day: Pick<Day, 'sunrise' | 'sunset'>
): Sky {
	if (at.condition === 'thunder' || !day.sunrise || !day.sunset) return skies[skyKind(at, day)];
	const overcast = OVERCAST.includes(at.condition);
	const [night, noon]: SkyKind[] = overcast
		? ['night-cloudy', 'day-cloudy']
		: ['night-clear', 'day-clear'];
	const rise = minutes(day.sunrise);
	const set = minutes(day.sunset);
	const G = GOLDEN_MINUTES;
	// A day shorter than the two golden hours (near the polar circle) goes from dawn to dusk.
	const full = rise + G <= set - G;
	const points: [number, SkyKind][] = overcast
		? [
				[rise - G, night],
				[rise + G, noon],
				[set - G, noon],
				[set + G, night]
			]
		: [
				[rise - G, night],
				[rise, 'dawn'],
				...(full
					? ([
							[rise + G, noon],
							[set - G, noon]
						] as [number, SkyKind][])
					: []),
				[set, 'dusk'],
				[set + G, night]
			];
	if (overcast && !full) points.splice(1, 2, [(rise + set) / 2, noon]);
	const t = Math.round(minutes(at.time) / 5) * 5;
	const next = points.findIndex(([when]) => when > t);
	if (next === 0 || next === -1) return skies[night];
	const [[from, a], [to, b]] = [points[next - 1], points[next]];
	return mixSkies(skies[a], skies[b], (t - from) / (to - from));
}

// Fixed positions, so the stars do not jump between renders.
const STARS = [
	[8, 12],
	[18, 30],
	[27, 8],
	[35, 22],
	[44, 5],
	[52, 18],
	[61, 9],
	[68, 28],
	[76, 14],
	[84, 6],
	[91, 24],
	[13, 44],
	[39, 38],
	[57, 41],
	[73, 46],
	[95, 40]
];

/**
 * The sky as a CSS background for both themes: every colour is `light-dark()`, so the page's
 * `color-scheme` picks one and the sky follows a change of theme without a new render.
 */
export function skyBackground(sky: Sky): string {
	const alpha = (a: number) =>
		Math.round(a * 255)
			.toString(16)
			.padStart(2, '0');
	// Stars are white points, only seen on the dark sky.
	const layers = sky.stars
		? STARS.map(
				([x, y], i) =>
					`radial-gradient(${i % 3 ? 1 : 1.5}px ${i % 3 ? 1 : 1.5}px at ${x}% ${y}%, light-dark(transparent, #ffffff${alpha(sky.stars!)}), transparent)`
			)
		: [];
	if (sky.glow) {
		const [x, y] = sky.glow.at;
		layers.push(
			`radial-gradient(60rem 40rem at ${x}% ${y}%, ${sky.glow.color}${alpha(sky.glow.alpha)}, transparent 60%)`
		);
	}
	const stops = sky.stops.map((dark, i) => `light-dark(${sky.light[i]}, ${dark})`);
	layers.push(`linear-gradient(170deg, ${stops.join(', ')})`);
	return layers.join(', ');
}

export type Falling = {
	snow: boolean;
	/** How many drops or flakes are on screen at once. */
	count: number;
	/** Sideways movement per unit fallen, positive to the right (the wind blowing east). */
	slant: number;
	/** A rare lightning flash over the sky. */
	thunder: boolean;
};

/**
 * What falls from the sky, for the particle layer: more drops the more it rains (mm in the hour;
 * the square root, so drizzle still shows and a downpour does not fill the screen), and blown
 * sideways by the wind (km/h, from `windFrom` degrees).
 */
export function falling(
	condition: Condition,
	rain: number,
	wind: number,
	windFrom: number
): Falling | null {
	const snow = condition === 'snow';
	if (!snow && !['drizzle', 'rain', 'showers', 'thunder'].includes(condition)) return null;
	const strength = Math.sqrt(Math.max(0, rain));
	const east = -Math.sin((windFrom * Math.PI) / 180) * Math.min(wind, 60);
	return {
		snow,
		count: Math.round(Math.min(snow ? 220 : 200, (snow ? 40 : 30) + strength * (snow ? 60 : 40))),
		slant: Math.round((east / 60) * (snow ? 1 : 0.6) * 100) / 100,
		thunder: condition === 'thunder'
	};
}

/**
 * A soft haze along the ground in fog, drifting under the tiles. Whiter in the light theme; on
 * the dark sky faint, as it lightens the sky under white text (sky.test.ts measures it).
 */
export const HAZE = { light: 0.45, dark: 0.06 };
export const hazeBackground = () =>
	`radial-gradient(80% 50% at 50% 100%, light-dark(rgb(255 255 255 / ${HAZE.light}), rgb(203 213 225 / ${HAZE.dark})), transparent)`;
