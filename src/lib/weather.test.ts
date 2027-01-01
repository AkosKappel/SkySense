import { describe, expect, it } from 'vitest';
import {
	conditionOf,
	formatCoordinates,
	nextRain,
	rainSpells,
	parseCoordinates,
	solarYield,
	stormRisk,
	type Condition,
	type Day,
	type Hour
} from './weather.js';

const hour = (time: string, rainChance: number): Hour => ({
	time,
	temp: 10,
	feels: 9,
	condition: 'cloudy',
	isDay: true,
	rainChance,
	rain: 0,
	wind: 10,
	gust: 15,
	uv: 1
});

const day = (chances: number[], conditions: Condition[] = []) =>
	chances.map((chance, i) => ({
		...hour(`2026-11-10T${String(8 + i).padStart(2, '0')}:00`, chance),
		condition: conditions[i] ?? 'cloudy'
	}));

describe('conditionOf', () => {
	it.each([
		[0, 'clear'],
		[2, 'partly'],
		[3, 'cloudy'],
		[45, 'fog'],
		[53, 'drizzle'],
		[63, 'rain'],
		[81, 'showers'],
		[75, 'snow'],
		[86, 'snow'],
		[95, 'thunder']
	])('reads WMO code %i as %s', (code, condition) => {
		expect(conditionOf(code)).toBe(condition);
	});
});

describe('nextRain', () => {
	it('finds the first stretch of likely rain', () => {
		expect(nextRain(day([10, 20, 60, 80, 40, 70]))).toEqual({
			from: '2026-11-10T10:00',
			until: '2026-11-10T12:00',
			startsNow: false,
			openEnded: false,
			likely: true,
			hours: 2,
			kind: 'rain'
		});
	});

	it('says when rain that is falling now stops', () => {
		expect(nextRain(day([90, 55, 10]))).toEqual({
			from: '2026-11-10T08:00',
			until: '2026-11-10T10:00',
			startsNow: true,
			openEnded: false,
			likely: true,
			hours: 2,
			kind: 'rain'
		});
	});

	it('marks rain that is still falling at the end of the hours looked at', () => {
		expect(nextRain(day([10, 70]))).toMatchObject({ until: '2026-11-10T10:00', openEnded: true });
		expect(nextRain(day([10, 70, 70, 10]), 3)?.openEnded).toBe(true);
	});

	it.each([
		[['snow', 'snow'], 'snow'],
		[['rain', 'snow'], 'mixed'],
		[['drizzle', 'snow'], 'mixed'],
		[['showers', 'thunder'], 'thunder'],
		[['snow', 'thunder'], 'thunder'],
		[['cloudy', 'rain'], 'rain']
	] as [Condition[], string][])('calls %j %s', (conditions, kind) => {
		expect(nextRain(day([80, 80], conditions))?.kind).toBe(kind);
	});

	it('returns null when no hour reaches the threshold', () => {
		expect(nextRain(day([49, 30, 0]))).toBeNull();
	});

	it('only looks ahead the given number of hours', () => {
		expect(nextRain(day([0, 0, 0, 90]), 3)).toBeNull();
	});
});

describe('rainSpells', () => {
	it('counts hours whose icon shows rain though the chance is low', () => {
		const spells = rainSpells(day([0, 0, 5, 60], ['rain', 'drizzle', 'cloudy', 'cloudy']));
		expect(spells).toMatchObject([
			{ from: '2026-11-10T08:00', until: '2026-11-10T10:00', startsNow: true, likely: false },
			{ from: '2026-11-10T11:00', likely: true }
		]);
	});

	it('is empty when every hour is dry', () => {
		expect(rainSpells(day([0, 49]))).toEqual([]);
	});
});

describe('coordinates', () => {
	it('parses and rounds a place URL segment', () => {
		expect(parseCoordinates('48.15132,17.09844')).toEqual({ lat: 48.15, lon: 17.1 });
		expect(parseCoordinates('-33.87,151.21')).toEqual({ lat: -33.87, lon: 151.21 });
	});

	it.each(['', 'abc', '91,10', '10,181', '48.1;17.1', '48.1,17.1,3'])('refuses %j', (value) => {
		expect(parseCoordinates(value)).toBeNull();
	});

	it('formats rounded coordinates', () => {
		expect(formatCoordinates({ lat: 69.6496, lon: 18.9553 })).toBe('69.65,18.96');
	});
});

describe('stormRisk', () => {
	const on = (condition: Condition, capeMax: number | undefined, rainChance: number): Day => ({
		date: '2026-07-10',
		condition,
		max: 30,
		min: 18,
		rainChance,
		rain: 0,
		sunrise: '2026-07-10T05:00',
		sunset: '2026-07-10T21:00',
		uvMax: 8,
		capeMax
	});

	it('takes a forecast thunderstorm as it is', () => {
		expect(stormRisk(on('thunder', 0, 10))).toBe('likely');
	});

	it('needs unstable air and a chance of rain together', () => {
		expect(stormRisk(on('partly', 1500, 40))).toBe('likely');
		expect(stormRisk(on('partly', 1500, 25))).toBe('possible');
		expect(stormRisk(on('partly', 500, 20))).toBe('possible');
		// Unstable but dry air, or rain from stable air, brings no storm.
		expect(stormRisk(on('clear', 2500, 5))).toBeNull();
		expect(stormRisk(on('rain', 100, 90))).toBeNull();
		expect(stormRisk(on('rain', undefined, 90))).toBeNull();
	});
});

describe('solarYield', () => {
	it('turns a day of sunlight into kWh per kWp after losses', () => {
		// 18 MJ/m² is 5 kWh/m², of which 80% reaches the grid.
		expect(solarYield(18)).toBe(4);
		expect(solarYield(1.31)).toBe(0.3);
		expect(solarYield(0)).toBe(0);
	});
});
