import { describe, expect, it } from 'vitest';
import { fold, toIcs } from './calendar.js';
import type { Hour } from './weather.js';

const bratislava = { timezone: 'Europe/Bratislava', utcOffsetSeconds: 3600 };
/** A window's hours; only their number and the first one's offset matter here. */
const hours = (...offsets: (number | undefined)[]) => offsets.map((offset) => ({ offset }) as Hour);

describe('toIcs', () => {
	const ics = toIcs(
		[
			{
				from: '2026-11-12T12:00',
				hours: hours(3600),
				title: 'Run, Bratislava',
				description: 'Score 97; dry, calm'
			}
		],
		bratislava,
		'run',
		new Date('2026-11-10T09:00:00Z')
	);

	it('writes one event per window in UTC', () => {
		expect(ics).toContain('DTSTART:20261112T110000Z');
		expect(ics).toContain('DTEND:20261112T120000Z');
		expect(ics).toContain('DTSTAMP:20261110T090000Z');
		expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
	});

	it('exports the right instant around a daylight saving change', () => {
		const stamps = (from: string, ...offsets: (number | undefined)[]) =>
			toIcs([{ from, hours: hours(...offsets), title: '', description: '' }], bratislava, 'run')
				.match(/DT(?:START|END):\w+/g)
				?.join(' ');
		// Summer time begins at 01:00 UTC on 28 March 2027 and ends at 01:00 UTC on 31 October.
		expect(stamps('2027-03-27T12:00', 3600)).toBe(
			'DTSTART:20270327T110000Z DTEND:20270327T120000Z'
		);
		expect(stamps('2027-03-28T12:00', 7200)).toBe(
			'DTSTART:20270328T100000Z DTEND:20270328T110000Z'
		);
		expect(stamps('2027-03-28T01:00', 3600, 7200)).toBe(
			'DTSTART:20270328T000000Z DTEND:20270328T020000Z'
		);
		// Both 02:00 of that night, each an hour long.
		expect(stamps('2027-10-31T02:00', 7200)).toBe(
			'DTSTART:20271031T000000Z DTEND:20271031T010000Z'
		);
		expect(stamps('2027-10-31T02:00', 3600)).toBe(
			'DTSTART:20271031T010000Z DTEND:20271031T020000Z'
		);
		// Hours without an offset take the zone's.
		expect(stamps('2027-03-28T12:00', undefined)).toBe(
			'DTSTART:20270328T100000Z DTEND:20270328T110000Z'
		);
	});

	it('escapes text values and uses CRLF', () => {
		expect(ics).toContain('SUMMARY:Run\\, Bratislava');
		expect(ics).toContain('DESCRIPTION:Score 97\\; dry\\, calm');
		expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
		expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
	});

	it('keeps a line break in a name from adding lines to the file', () => {
		const event = { from: '2026-11-12T12:00', hours: hours(0), description: '' };
		const file = toIcs([{ ...event, title: 'Run\rURL:x\r\nURL:y' }], bratislava, 'run');
		expect(file).toContain('SUMMARY:Run\\nURL:x\\nURL:y\r\n');
	});

	it('folds lines longer than 75 octets without cutting a character', () => {
		const line = `DESCRIPTION:${'ő'.repeat(60)}`;
		const folded = fold(line);
		const lines = folded.split('\r\n');
		expect(lines.length).toBeGreaterThan(1);
		for (const part of lines) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
		expect(lines.slice(1).every((part) => part.startsWith(' '))).toBe(true);
		expect(folded.replace(/\r\n /g, '')).toBe(line);
		expect(fold('SUMMARY:Run')).toBe('SUMMARY:Run');
	});
});
