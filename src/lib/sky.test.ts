import { describe, expect, it } from 'vitest';
import { falling, HAZE, skies, skyKind, skyPaint, type Sky, type SkyKind } from './sky.js';

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (top: Rgb, alpha: number, under: Rgb): Rgb =>
	under.map((c, i) => top[i] * alpha + c * (1 - alpha)) as Rgb;
const luminance = (color: Rgb) => {
	const [r, g, b] = color.map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

const WHITE: Rgb = [255, 255, 255];
const HAZE_DARK: Rgb = [203, 213, 225];

/**
 * Every colour a sky shows under the tiles: each stop, with its glow, and with fog's haze on the
 * overcast skies, the only ones fog has.
 */
function backgrounds(sky: Sky, stops: string[], hazeColor: Rgb, hazeAlpha: number): Rgb[] {
	const plain = stops.map(rgb);
	const glow = sky.glow;
	const lit = glow ? plain.map((bg) => mix(rgb(glow.color), glow.alpha, bg)) : [];
	const all = [...plain, ...lit];
	return [...all, ...all.map((bg) => mix(hazeColor, hazeAlpha, bg))];
}

/** The named skies and the blends between them, every five minutes through a day and a short one. */
const blended: [string, Sky[], boolean][] = Object.entries(skies).map(([kind, sky]) => [
	kind,
	[sky],
	kind.endsWith('cloudy')
]);
for (const day of [
	{ sunrise: '2026-11-10T06:50', sunset: '2026-11-10T16:19' },
	{ sunrise: '2026-11-10T11:20', sunset: '2026-11-10T12:30' }
]) {
	for (const condition of ['clear', 'cloudy'] as const) {
		const paints = Array.from({ length: 24 * 12 }, (_, i) => {
			const [hour, minute] = [Math.floor(i / 12), (i % 12) * 5].map((n) =>
				String(n).padStart(2, '0')
			);
			return skyPaint({ time: `2026-11-10T${hour}:${minute}`, isDay: true, condition }, day);
		});
		blended.push([
			`${condition} through a day with sunrise at ${day.sunrise.slice(11)}`,
			paints,
			condition === 'cloudy'
		]);
	}
}
/** The `glass` utility: white at 8% over the sky. */
const GLASS = 0.08;
/** `ink-muted` in layout.css: white at 85%. */
const MUTED = 0.85;

describe('sky contrast (WCAG AA, 4.5:1)', () => {
	for (const [kind, paints, foggy] of blended) {
		it(`keeps muted text readable on glass over ${kind}`, () => {
			for (const bg of paints.flatMap((sky) =>
				backgrounds(sky, sky.stops, HAZE_DARK, foggy ? HAZE.dark : 0)
			)) {
				const tile = mix(WHITE, GLASS, bg);
				expect(contrast(mix(WHITE, MUTED, tile), tile)).toBeGreaterThanOrEqual(4.5);
			}
		});
	}
});

describe('light sky contrast (WCAG AA, 4.5:1)', () => {
	const INK: Rgb = [15, 23, 42];
	/** The `glass` utility in the light theme: white at 62% over the sky. */
	const LIGHT_GLASS = 0.62;
	/** `ink-muted` in the light theme: slate at 78%. */
	const LIGHT_MUTED = 0.78;
	/** The light theme's accent colours, used as text (layout.css). */
	const accents = ['#92400e', '#075985', '#065f46', '#9f1239'];

	for (const [kind, paints, foggy] of blended) {
		it(`keeps muted text and accents readable on glass over light ${kind}`, () => {
			for (const bg of paints.flatMap((sky) =>
				backgrounds(sky, sky.light, WHITE, foggy ? HAZE.light : 0)
			)) {
				const tile = mix(WHITE, LIGHT_GLASS, bg);
				expect(contrast(mix(INK, LIGHT_MUTED, tile), tile)).toBeGreaterThanOrEqual(4.5);
				for (const accent of accents) {
					expect(contrast(rgb(accent), tile), accent).toBeGreaterThanOrEqual(4.5);
				}
			}
		});
	}
});

describe('skyKind', () => {
	const day = { sunrise: '2026-11-10T06:50', sunset: '2026-11-10T16:19' };
	const at = (time: string, isDay: boolean, condition = 'clear' as const): SkyKind =>
		skyKind({ time: `2026-11-10T${time}`, isDay, condition }, day);

	it('follows the sun through the day', () => {
		expect(at('03:00', false)).toBe('night-clear');
		expect(at('07:00', true)).toBe('dawn');
		expect(at('12:00', true)).toBe('day-clear');
		expect(at('16:00', true)).toBe('dusk');
		expect(at('17:00', false)).toBe('dusk');
		expect(at('18:00', false)).toBe('night-clear');
	});

	it('greys over when it is overcast, even at sunrise', () => {
		expect(skyKind({ time: '2026-11-10T07:00', isDay: true, condition: 'rain' }, day)).toBe(
			'day-cloudy'
		);
		expect(skyKind({ time: '2026-11-10T22:00', isDay: false, condition: 'fog' }, day)).toBe(
			'night-cloudy'
		);
	});

	it('darkens for thunderstorms', () => {
		expect(skyKind({ time: '2026-11-10T12:00', isDay: true, condition: 'thunder' }, day)).toBe(
			'storm'
		);
	});

	it('uses day or night alone in polar night and midnight sun', () => {
		const polar = { sunrise: null, sunset: null };
		expect(skyKind({ time: '2026-12-20T12:00', isDay: false, condition: 'clear' }, polar)).toBe(
			'night-clear'
		);
	});
});

describe('skyPaint', () => {
	const day = { sunrise: '2026-11-10T06:50', sunset: '2026-11-10T16:19' };
	const at = (time: string, condition: 'clear' | 'rain' | 'thunder' = 'clear') =>
		skyPaint({ time: `2026-11-10T${time}`, isDay: true, condition }, day);

	it('is the named sky away from sunrise and sunset', () => {
		expect(at('03:00').stops).toEqual(skies['night-clear'].stops);
		expect(at('06:50').stops).toEqual(skies.dawn.stops);
		expect(at('12:00').stops).toEqual(skies['day-clear'].stops);
		expect(at('22:00').stops).toEqual(skies['night-clear'].stops);
		expect(at('12:00', 'thunder')).toBe(skies.storm);
	});

	it('blends between them on the way, stars fading out by sunrise', () => {
		const early = at('06:30');
		expect(early.stops).not.toEqual(skies['night-clear'].stops);
		expect(early.stops).not.toEqual(skies.dawn.stops);
		expect(early.stars).toBeGreaterThan(0);
		expect(early.stars).toBeLessThan(1);
		expect(at('06:50').stars).toBe(0);
	});

	it('greys from night to day around sunrise when overcast', () => {
		expect(at('06:50', 'rain').stops).not.toEqual(skies['night-cloudy'].stops);
		expect(at('06:50', 'rain').stops).not.toEqual(skies['day-cloudy'].stops);
		expect(at('09:00', 'rain').stops).toEqual(skies['day-cloudy'].stops);
	});
});

describe('falling', () => {
	it('falls only with rain, showers, drizzle, thunder or snow', () => {
		expect(falling('cloudy', 2, 10, 270)).toBeNull();
		expect(falling('snow', 1, 0, 0)?.snow).toBe(true);
		expect(falling('thunder', 1, 0, 0)?.thunder).toBe(true);
	});

	it('shows more drops in a downpour than in drizzle, within a cap', () => {
		const drizzle = falling('drizzle', 0.1, 0, 0)!.count;
		const downpour = falling('rain', 9, 0, 0)!.count;
		expect(downpour).toBeGreaterThan(drizzle * 2);
		expect(falling('rain', 200, 0, 0)!.count).toBe(200);
	});

	it('slants with the wind: from the west to the right, from the east to the left', () => {
		expect(falling('rain', 1, 30, 270)!.slant).toBeGreaterThan(0);
		expect(falling('rain', 1, 30, 90)!.slant).toBeLessThan(0);
		expect(Math.abs(falling('rain', 1, 0, 90)!.slant)).toBe(0);
	});
});
