// Activity windows as an iCalendar file (X-11), made in the browser and downloaded, no server.
// Times are the place's wall clock; with its time zone they become UTC, so a calendar anywhere
// shows them right, also after a daylight saving change inside the ten days.
import { localToUtc } from '#lib/time.js';

export type CalendarEvent = { start: string; end: string; title: string; description: string };

/** "2026-11-12T12:00" in Europe/Bratislava becomes "20261112T110000Z". */
function utcStamp(local: string, timeZone: string): string {
	return new Date(localToUtc(local, timeZone))
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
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
	timeZone: string,
	uidSuffix: string,
	now = new Date()
): string {
	const stamp = now
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//SkySense//Activity windows//EN',
		'CALSCALE:GREGORIAN',
		...events.flatMap((event) => [
			'BEGIN:VEVENT',
			`UID:${event.start}-${uidSuffix}@skysense`,
			`DTSTAMP:${stamp}`,
			`DTSTART:${utcStamp(event.start, timeZone)}`,
			`DTEND:${utcStamp(event.end, timeZone)}`,
			`SUMMARY:${escapeText(event.title)}`,
			`DESCRIPTION:${escapeText(event.description)}`,
			'END:VEVENT'
		]),
		'END:VCALENDAR'
	];
	// The format wants CRLF line endings.
	return lines.map(fold).join('\r\n') + '\r\n';
}
