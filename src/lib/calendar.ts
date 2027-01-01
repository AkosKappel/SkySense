// Activity windows as an iCalendar file (X-11), made in the browser and downloaded, no server.
// Times are written in UTC, so a calendar anywhere shows them right.
import type { ActivityWindow } from '#lib/activities.js';
import { localToUtc, type Zone } from '#lib/time.js';

export type CalendarEvent = Pick<ActivityWindow, 'from' | 'hours'> & {
	title: string;
	description: string;
};

/** An instant in milliseconds as "20261112T110000Z". */
const utcStamp = (instant: number) =>
	new Date(instant)
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');

/** The first hour's own offset says which 02:00 is meant on the night summer time ends. */
function startOf({ from, hours }: CalendarEvent, zone: Zone): number {
	const offset = hours[0]?.offset;
	return offset === undefined ? localToUtc(from, zone) : Date.parse(`${from}Z`) - offset * 1000;
}

/**
 * Commas, semicolons and backslashes are special in text values; newlines become \n. A lone \r
 * counts as one: the place's name comes from the address, and must not start a line of its own.
 */
const escapeText = (text: string) =>
	text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n?|\n/g, '\\n');

const encoder = new TextEncoder();

/**
 * Lines may be at most 75 octets (RFC 5545, 3.1); longer ones continue on lines that start with a
 * space. Counted in UTF-8 bytes and split between characters, so "ő" is never cut in half.
 */
export function fold(line: string): string {
	const parts: string[] = [];
	let part = '';
	let bytes = 0;
	for (const char of line) {
		const size = encoder.encode(char).length;
		// Continuation lines lose one octet to their leading space.
		const limit = parts.length ? 74 : 75;
		if (bytes + size > limit) {
			parts.push(part);
			part = '';
			bytes = 0;
		}
		part += char;
		bytes += size;
	}
	parts.push(part);
	return parts.join('\r\n ');
}

export function toIcs(
	events: CalendarEvent[],
	zone: Zone,
	uidSuffix: string,
	now = new Date()
): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//SkySense//Activity windows//EN',
		'CALSCALE:GREGORIAN',
		...events.flatMap((event) => {
			const start = startOf(event, zone);
			return [
				'BEGIN:VEVENT',
				`UID:${event.from}-${uidSuffix}@skysense`,
				`DTSTAMP:${utcStamp(now.getTime())}`,
				`DTSTART:${utcStamp(start)}`,
				// Counted in hours, as the clock times can be one apart on a daylight saving change.
				`DTEND:${utcStamp(start + event.hours.length * 3_600_000)}`,
				`SUMMARY:${escapeText(event.title)}`,
				`DESCRIPTION:${escapeText(event.description)}`,
				'END:VEVENT'
			];
		}),
		'END:VCALENDAR'
	];
	// The format wants CRLF line endings.
	return lines.map(fold).join('\r\n') + '\r\n';
}
