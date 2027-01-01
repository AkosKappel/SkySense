import { beforeEach, describe, expect, it } from 'vitest';
import list from './fixtures/warnings-list-sk.json';
import malacky from './fixtures/warnings-area-dfc41d1f-1aa7-4e00-920f-aed5a8ad3600-0.json';
import cap from './fixtures/warnings-cap-dfc41d1f-1aa7-4e00-920f-aed5a8ad3600.json';
import { clearMemo } from './memo.js';
import { atPlace, toAreas, toWarning, warningsAt } from './warnings.js';
import { currentWarnings, warningText } from '../warnings.js';

const slovakia = { timezone: 'Europe/Bratislava', utcOffsetSeconds: 3600 };

/** Answers MeteoGate's list and the recorded area's links from the fixtures, counting requests. */
function fakeFetch() {
	const calls: string[] = [];
	const answer = (url: string) => {
		if (url.includes('/locations/SK?')) return list;
		if (url.endsWith('8e76b4c6-df2e-4ed8-8d59-fc13f41a163c.geojson')) return malacky;
		if (url.includes('dfc41d1f-1aa7-4e00-920f-aed5a8ad3600.json')) return cap;
		return null;
	};
	const fetchFn = (async (input: string | URL) => {
		const url = String(input);
		calls.push(url);
		const body = answer(url);
		return body ? Response.json(body) : new Response(null, { status: 404 });
	}) as typeof fetch;
	return { fetchFn, calls };
}

describe('toAreas', () => {
	it('keeps one area per warning and drops the replaced ones', () => {
		const { areas, pages } = toAreas(list);
		expect(pages).toBe(1);
		expect(areas.map((a) => a.alertId.slice(0, 8))).toEqual(['dfc41d1f', '3ebf05d9', '77e1ed41']);
		expect(areas[0].box.west).toBeCloseTo(16.85, 1);
	});

	it('reads no content as no warnings', () => {
		expect(toAreas({ features: [] }).areas).toEqual([]);
	});
});

describe('toWarning', () => {
	it('reads the level, the hazard, the place times and each language', () => {
		const [warning] = atPlace([toWarning(cap)!], slovakia);
		expect(warning.level).toBe(2);
		expect(warning.hazard).toBe('wind');
		expect(warning.onset).toBe('2026-12-20T07:00');
		expect(warning.expires).toBe('2026-12-20T18:00');
		expect(warning.sender).toMatch(/Hydrometeorologický/);
		expect(Object.keys(warning.texts).sort()).toEqual(['en', 'first', 'sk']);
		expect(warningText(warning, 'de').headline).toBe('Wind gusts up to 21 m/s are expected');
		expect(warningText(warning, 'sk').headline).toMatch(/^Očakávame/);
	});

	it('ignores cancellations and messages without a warning level', () => {
		expect(toWarning({ ...cap, msgType: 'Cancel' })).toBeNull();
		expect(toWarning({ ...cap, info: [{ ...cap.info[0], parameter: [] }] })).toBeNull();
		expect(toWarning({ nonsense: true })).toBeNull();
	});
});

describe('atPlace', () => {
	it('uses the offset in force at each time, across a daylight saving change', () => {
		const warning = { ...toWarning(cap)!, onset: '2027-03-27T23:00', expires: '2027-03-28T10:00' };
		const [local] = atPlace([warning], slovakia);
		expect(local.onset).toBe('2027-03-28T00:00');
		expect(local.expires).toBe('2027-03-28T12:00');
	});
});

describe('warningsAt', () => {
	beforeEach(clearMemo);

	it('finds the warning whose outline holds the place, fetching only that outline', async () => {
		const { fetchFn, calls } = fakeFetch();
		const found = await warningsAt({ lat: 48.43, lon: 17.02 }, 'sk', fetchFn);
		expect(found.map((w) => w.hazard)).toEqual(['wind']);
		expect(atPlace(found, slovakia)[0].onset).toBe('2026-12-20T07:00');
		expect(calls).toHaveLength(3);
	});

	it('keeps a warning when another area fails, and fails when every area does', async () => {
		const { fetchFn } = fakeFetch();
		// The second area's box covers the place too, but its outline answers 404.
		const [first, second, ...rest] = list.features;
		const wide = { ...second, geometry: first.geometry };
		const only = (features: unknown[]) =>
			(async (input: string | URL) =>
				String(input).includes('/locations/SK?')
					? Response.json({ ...list, features })
					: fetchFn(input)) as typeof fetch;
		const place = { lat: 48.43, lon: 17.02 };
		const found = await warningsAt(place, 'sk', only([first, wide, ...rest]));
		expect(found.map((w) => w.hazard)).toEqual(['wind']);

		clearMemo();
		await expect(warningsAt(place, 'sk', only([wide]))).rejects.toThrow();
	});

	it('finds none outside the outlines, and asks nothing outside MeteoAlarm', async () => {
		const { fetchFn, calls } = fakeFetch();
		expect(await warningsAt({ lat: 48.15, lon: 17.11 }, 'sk', fetchFn)).toEqual([]);
		expect(await warningsAt({ lat: 40.7, lon: -74 }, 'us', fetchFn)).toEqual([]);
		expect(calls.every((url) => url.includes('/locations/SK?'))).toBe(true);
	});
});

describe('currentWarnings', () => {
	it('puts red first and leaves out ended ones', () => {
		const [base] = atPlace([toWarning(cap)!], slovakia);
		const red = { ...base, id: 'red', level: 4 as const };
		const ended = { ...base, id: 'ended', expires: '2026-12-20T06:00' };
		expect(currentWarnings([base, ended, red], '2026-12-20T10:00').map((w) => w.id)).toEqual([
			'red',
			base.id
		]);
	});
});
