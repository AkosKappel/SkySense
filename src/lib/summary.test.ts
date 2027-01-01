import { describe, expect, it } from 'vitest';
import bratislava from '#lib/server/fixtures/forecast-bratislava.json';
import heat from '#lib/server/fixtures/scenario-heat.json';
import norilsk from '#lib/server/fixtures/forecast-norilsk.json';
import singapore from '#lib/server/fixtures/forecast-singapore.json';
import { toForecast } from '#lib/server/open-meteo.js';
import { summarize } from './summary.js';
import type { Hour } from './weather.js';

const hour = (i: number, rainChance: number, extra: Partial<Hour> = {}): Hour => ({
	time: `2026-11-10T${String(i).padStart(2, '0')}:00`,
	temp: 10,
	feels: 8,
	condition: rainChance >= 50 ? 'rain' : 'cloudy',
	isDay: true,
	rainChance,
	rain: 0,
	wind: 10,
	gust: 20,
	uv: 1,
	...extra
});
const day = (chances: (i: number) => number, extra: (i: number) => Partial<Hour> = () => ({})) =>
	Array.from({ length: 24 }, (_, i) => hour(i, chances(i), extra(i)));

describe('summarize', () => {
	it('says dry when no hour is likely wet', () => {
		expect(
			summarize(
				day(() => 10),
				10
			)
		).toEqual([{ key: 'dry' }]);
	});

	it('says when rain starts and how long it lasts', () => {
		expect(
			summarize(
				day((i) => (i >= 14 && i < 16 ? 80 : 10)),
				10
			)
		).toEqual([{ key: 'later', fall: 'rain', from: '2026-11-10T14:00', hours: 2, today: true }]);
	});

	it('counts the hours of rain, not the clock, when summer time begins', () => {
		// 01:00, then 03:00: two hours of rain, though the clock times are three apart.
		const hours = ['00', '01', '03', '04'].map((h, i) =>
			hour(i, i === 1 || i === 2 ? 80 : 10, { time: `2027-03-28T${h}:00` })
		);
		expect(summarize(hours, 10)[0]).toMatchObject({ key: 'later', hours: 2 });
	});

	it('says when rain that is falling stops, or that it lasts', () => {
		expect(
			summarize(
				day((i) => (i < 3 ? 80 : 10)),
				10
			)[0]
		).toEqual({
			key: 'now',
			fall: 'rain',
			until: '2026-11-10T03:00',
			today: true
		});
		expect(
			summarize(
				day(() => 80),
				10
			)[0]
		).toEqual({ key: 'all', fall: 'rain' });
		expect(
			summarize(
				day((i) => (i >= 20 ? 80 : 10)),
				10
			)[0]
		).toMatchObject({ key: 'rest' });
	});

	it('never says dry while a trace of rain falls, and names later rain', () => {
		// Bajč, 2026-12-27: rain by the weather code with a 0% chance, likely rain a day later.
		const trace = (last: number) =>
			summarize(
				day(
					(i) => (i === 23 ? last : 0),
					(i) => ({ condition: i < 4 ? 'rain' : 'cloudy' })
				),
				10
			);
		expect(trace(0)).toEqual([
			{ key: 'now', fall: 'rain', until: '2026-11-10T04:00', today: true },
			{ key: 'dryAfter' }
		]);
		expect(trace(60)[1]).toMatchObject({ key: 'next', from: '2026-11-10T23:00' });
	});

	it('says rain is only possible, or only likely, when that is what the hours show', () => {
		const maybe = summarize(
			day(
				() => 10,
				(i) => (i === 14 ? { condition: 'snow' } : {})
			),
			10
		);
		expect(maybe.map((s) => s.key)).toEqual(['maybe', 'dryAfter']);
		const cloudy = summarize(
			day(
				(i) => (i < 3 ? 80 : 10),
				() => ({ condition: 'cloudy' })
			),
			10
		);
		expect(cloudy.map((s) => s.key)).toEqual(['likely', 'dryAfter']);
	});

	it('adds strong gusts first, then frost, then heat', () => {
		const gusty = summarize(
			day(
				() => 10,
				(i) => ({ gust: i === 5 ? 75 : 20, temp: -2 })
			),
			3
		);
		expect(gusty[1]).toEqual({ key: 'gusts', gust: 75, time: '2026-11-10T05:00', today: true });
		const frosty = summarize(
			day(
				() => 10,
				(i) => ({ temp: 4 - i })
			),
			4
		);
		expect(frosty[1]).toEqual({ key: 'frost', min: -19, time: '2026-11-10T04:00', today: true });
	});

	it('does not call frost news when it is already freezing', () => {
		expect(
			summarize(
				day(
					() => 10,
					() => ({ temp: -5 })
				),
				-5
			)
		).toEqual([{ key: 'dry' }]);
	});

	it('hedges when the model runs disagree, and only then', () => {
		const spread = (rain: number) => ({ spread: { low: 9, high: 11, rain } });
		const later = (share: number) =>
			summarize(
				day(
					(i) => (i >= 14 && i < 16 ? 80 : 10),
					(i) => spread(i === 14 ? share : 0)
				),
				10
			).map((s) => s.key);
		expect(later(30)).toEqual(['later', 'timingUnsure']);
		expect(later(90)).toEqual(['later']);

		const dry = (share: number) =>
			summarize(
				day(
					() => 10,
					(i) => spread(i === 20 ? share : 0)
				),
				10
			).map((s) => s.key);
		expect(dry(45)).toEqual(['dry', 'dryUnsure']);
		expect(dry(20)).toEqual(['dry']);
	});

	it('marks gusts that come tomorrow, so the time is not read as today', () => {
		const evening = Array.from({ length: 24 }, (_, i) => {
			const h = (18 + i) % 24;
			const date = 18 + i < 24 ? '2026-11-10' : '2026-11-11';
			return hour(0, 10, {
				time: `${date}T${String(h).padStart(2, '0')}:00`,
				gust: h === 10 ? 70 : 20
			});
		});
		expect(summarize(evening, 10)[1]).toMatchObject({ key: 'gusts', today: false });
	});

	it('reads the recorded forecasts', () => {
		const of = (raw: unknown) => {
			const f = toForecast(raw);
			return summarize(f.hours, f.current.temp);
		};
		expect(of(bratislava).slice(0, 2)).toEqual([
			{ key: 'now', fall: 'rain', until: '2026-11-10T16:00', today: true },
			{ key: 'dryAfter' }
		]);
		// Two hours of snow by the icons, at a chance under 10%.
		expect(of(norilsk)[0]).toMatchObject({ key: 'maybe', fall: 'snow', from: '2026-11-10T18:00' });
		// 17:45 in Singapore: tomorrow's 30° at noon is not news yet.
		expect(of(singapore)).toEqual([
			{ key: 'likely', fall: 'rain', until: '2026-11-10T23:00', today: true },
			{ key: 'next', fall: 'thunder', from: '2026-11-11T11:00', today: false }
		]);
		expect(of(heat)[1]).toEqual({ key: 'heat', max: 35.1, time: '2026-07-10T16:00' });
	});
});
