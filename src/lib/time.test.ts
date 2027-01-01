import { describe, expect, it } from 'vitest';
import { darkness, daylightTrend } from './daylight.js';
import {
	addDays,
	formatHour,
	formatMonth,
	formatPastDate,
	formatTime,
	formatWeekday,
	hoursAhead,
	intlLocale,
	localToUtc,
	placeTime,
	wallClock
} from './time.js';
import type { Day, Hour } from './weather.js';

describe('local times', () => {
	it('shows the place’s wall-clock time whatever the reader’s zone', () => {
		expect(formatTime('2026-11-10T16:22', 'en-GB', '24')).toBe('16:22');
		expect(formatTime('2026-11-10T16:22', 'en-US', '12')).toBe('4:22 PM');
		expect(formatTime('2026-11-10T00:05', 'de', '24')).toBe('00:05');
	});

	it('shows hours and weekdays in the language', () => {
		expect(formatHour('2026-11-10T09:00', 'hu', '24')).toBe('09');
		expect(formatWeekday('2026-11-10', 'de')).toMatch(/^Di/);
		expect(formatWeekday('2026-11-10', 'sk')).toBe('ut');
	});

	it('picks British or US English by clock', () => {
		expect(intlLocale('en', '24')).toBe('en-GB');
		expect(intlLocale('en', '12')).toBe('en-US');
		expect(intlLocale('sk', '12')).toBe('sk');
	});
});

describe('darkness', () => {
	const today: Day = {
		date: '2026-11-10',
		condition: 'clear',
		max: 10,
		min: 2,
		rainChance: 0,
		rain: 0,
		sunrise: '2026-11-10T06:50',
		sunset: '2026-11-10T16:22',
		uvMax: 1
	};
	const tomorrow: Day = { ...today, date: '2026-11-11', sunrise: '2026-11-11T06:52' };
	const hours = (isDay: boolean): Hour[] => [
		{
			time: '2026-11-10T12:00',
			temp: 0,
			feels: 0,
			condition: 'clear',
			isDay,
			rainChance: 0,
			rain: 0,
			wind: 0,
			gust: 0,
			uv: 0
		}
	];

	it('tells when the sun sets during the day', () => {
		expect(darkness('2026-11-10T10:00', today, tomorrow, [])).toEqual({
			kind: 'sets',
			at: '2026-11-10T16:22'
		});
	});

	it('gives tomorrow’s sunrise after sunset', () => {
		expect(darkness('2026-11-10T20:00', today, tomorrow, [])).toEqual({
			kind: 'dark',
			sunrise: '2026-11-11T06:52'
		});
	});

	it('gives today’s sunrise before dawn', () => {
		expect(darkness('2026-11-10T05:00', today, tomorrow, [])).toEqual({
			kind: 'dark',
			sunrise: '2026-11-10T06:50'
		});
	});

	it('tells polar night from midnight sun', () => {
		const noSun = { ...today, sunrise: null, sunset: null };
		expect(darkness('2026-11-10T12:00', noSun, tomorrow, hours(false))).toEqual({
			kind: 'polar-night'
		});
		expect(darkness('2026-11-10T12:00', noSun, tomorrow, hours(true))).toEqual({
			kind: 'midnight-sun'
		});
	});
});

describe('daylightTrend', () => {
	const today = { sunrise: '2026-11-10T06:50', sunset: '2026-11-10T16:22' } as Day;

	it('gives today’s length and tomorrow’s change in minutes', () => {
		const tomorrow = { sunrise: '2026-11-11T06:52', sunset: '2026-11-11T16:21' } as Day;
		expect(daylightTrend(today, tomorrow)).toEqual({ minutes: 572, change: -3 });
	});

	it('has nothing to say without a sunrise or sunset', () => {
		expect(daylightTrend(today, undefined)).toBeNull();
		expect(daylightTrend({ ...today, sunset: null }, today)).toBeNull();
	});
});

describe('hoursAhead', () => {
	it('compares the place with the reader, in hours', () => {
		// Singapore (UTC+8) read in Bratislava in winter (UTC+1).
		expect(hoursAhead(8 * 3600, 60)).toBe(7);
		expect(hoursAhead(-5 * 3600, 60)).toBe(-6);
		expect(hoursAhead(19800, 0)).toBe(5.5);
		expect(hoursAhead(3600, 60)).toBe(0);
	});
});

describe('past dates and months', () => {
	it('names the year for past dates and can leave it off months', () => {
		expect(formatPastDate('2025-07-20', 'en-GB')).toBe('20 July 2025');
		expect(formatPastDate('2025-07-20', 'de')).toBe('20. Juli 2025');
		expect(formatMonth('2025-07', 'en-GB')).toBe('Jul');
		expect(formatMonth('2025-12', 'en-GB', true)).toBe('Dec 2025');
	});
});

const bratislava = { timezone: 'Europe/Bratislava', utcOffsetSeconds: 3600 };

describe('localToUtc', () => {
	it('uses the offset in force at that moment, across daylight saving changes', () => {
		const iso = (local: string, timezone: string) =>
			new Date(localToUtc(local, { timezone, utcOffsetSeconds: 0 })).toISOString();
		expect(iso('2026-03-28T12:00', 'Europe/Bratislava')).toBe('2026-03-28T11:00:00.000Z');
		expect(iso('2026-03-29T12:00', 'Europe/Bratislava')).toBe('2026-03-29T10:00:00.000Z');
		expect(iso('2026-11-10T16:00', 'Asia/Singapore')).toBe('2026-11-10T08:00:00.000Z');
		expect(iso('2026-11-10T16:00', 'America/New_York')).toBe('2026-11-10T21:00:00.000Z');
		expect(iso('2026-11-10T16:00', 'Asia/Kolkata')).toBe('2026-11-10T10:30:00.000Z');
	});
});

describe('placeTime', () => {
	it("gives the place's wall-clock time at an instant, not the reader's", () => {
		const at = (iso: string) => placeTime(bratislava, Date.parse(iso));
		expect(at('2026-11-13T23:30Z')).toBe('2026-11-14T00:30');
		// A minute before and at the change to summer time.
		expect(at('2027-03-28T00:59Z')).toBe('2027-03-28T01:59');
		expect(at('2027-03-28T01:00Z')).toBe('2027-03-28T03:00');
	});

	it("falls back on the forecast's offset for a zone the browser does not know", () => {
		const zone = { timezone: 'Europe/Atlantis', utcOffsetSeconds: 7200 };
		expect(placeTime(zone, Date.parse('2026-11-13T12:00Z'))).toBe('2026-11-13T14:00');
	});
});

describe('wallClock', () => {
	it('skips an hour when summer time begins', () => {
		const clock = wallClock(bratislava);
		expect(clock('2027-03-28T01:00')).toEqual({ time: '2027-03-28T01:00', offset: 3600 });
		expect(clock('2027-03-28T02:00')).toEqual({ time: '2027-03-28T03:00', offset: 7200 });
	});

	it('repeats an hour when summer time ends, told apart by the offset', () => {
		const clock = wallClock({ ...bratislava, utcOffsetSeconds: 7200 });
		expect(clock('2026-10-25T02:00')).toEqual({ time: '2026-10-25T02:00', offset: 7200 });
		expect(clock('2026-10-25T03:00')).toEqual({ time: '2026-10-25T02:00', offset: 3600 });
	});

	it('leaves a zone without daylight saving alone', () => {
		const clock = wallClock({ timezone: 'Asia/Singapore', utcOffsetSeconds: 28800 });
		expect(clock('2027-03-28T02:00')).toEqual({ time: '2027-03-28T02:00', offset: 28800 });
	});
});

describe('addDays', () => {
	it.each([
		['2026-12-31', 1, '2027-01-01'],
		['2024-03-01', -1, '2024-02-29'],
		['2026-03-29', 1, '2026-03-30'],
		['2026-01-10', -10, '2025-12-31'],
		['2026-05-05', 0, '2026-05-05']
	])('%s plus %i days is %s', (date, n, expected) => {
		expect(addDays(date, n)).toBe(expected);
	});
});
