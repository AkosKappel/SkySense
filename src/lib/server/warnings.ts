import { SKYSENSE_FIXTURES } from '$app/env/private';
import { z } from 'zod';
import { hazards, type Warning, type WarningLevel, type WarningText } from '#lib/warnings.js';
import type { Coordinates } from '#lib/weather.js';
import { contains, type Outline } from './geo.js';
import { memo } from './memo.js';
import { WeatherServiceError } from './open-meteo.js';

// Official warnings (X-01) from MeteoAlarm through EUMETNET's MeteoGate API: free, no key, CC BY 4.0
// ("EUMETNET – MeteoAlarm"). It lists a country's warning areas with a bounding box and a link to
// each area's outline; the outline is fetched here only to test whether the place lies in it and is
// never passed on. About 50 requests an hour are allowed, so the country's list is shared for 10
// minutes, an outline for a day and a message until it changes.

const LIST_URL = 'https://api.meteogate.eu/warnings/collections/warnings/locations';
/** The countries MeteoAlarm covers, by their ISO code; MeteoAlarm calls the United Kingdom UK. */
const MEMBERS = new Set(
	'AD AT BA BE BG CH CY CZ DE DK EE ES FI FR GR HR HU IE IL IS IT LT LU LV MD ME MK MT NL NO PL PT RO RS SE SI SK UA UK'.split(
		' '
	)
);
const LEVELS = '2; yellow; Moderate|3; orange; Severe|4; red; Extreme';
/** A country's list rarely runs past two pages of 100; more would spend the hour's requests. */
const MAX_PAGES = 4;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const linkSchema = z.object({ rel: z.string(), href: z.string() });
const listSchema = z.object({
	features: z
		.array(
			z.object({
				id: z.string(),
				links: z.array(linkSchema),
				properties: z.object({
					alertId: z.string(),
					indexArea: z.number(),
					supersededByAlertId: z.string().nullish()
				}),
				geometry: z.object({ coordinates: z.array(z.array(z.array(z.number()))) })
			})
		)
		.default([]),
	metadata: z.object({ total_pages: z.number() }).optional()
});

type Area = {
	/** The warning and which of its areas, which name the same outline in every language. */
	key: string;
	alertId: string;
	box: { west: number; south: number; east: number; north: number };
	outline: string;
	message: string;
};

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z';

/** One country's areas under a warning now or in the next day, the replaced ones left out. */
export function toAreas(raw: unknown): { areas: Area[]; pages: number } {
	const parsed = listSchema.safeParse(raw);
	if (!parsed.success) throw new WeatherServiceError('Unexpected warnings response');
	const areas = new Map<string, Area>();
	for (const feature of parsed.data.features) {
		const { alertId, indexArea, supersededByAlertId } = feature.properties;
		const key = `${alertId}-${indexArea}`;
		const href = (rel: string) => feature.links.find((link) => link.rel === rel)?.href;
		const [outline, message] = [href('geometry'), href('json')];
		if (supersededByAlertId || areas.has(key) || !outline || !message) continue;
		const ring = feature.geometry.coordinates[0] ?? [];
		const lons = ring.map(([lon]) => lon);
		const lats = ring.map(([, lat]) => lat);
		areas.set(key, {
			key,
			alertId,
			box: {
				west: Math.min(...lons),
				south: Math.min(...lats),
				east: Math.max(...lons),
				north: Math.max(...lats)
			},
			outline,
			message
		});
	}
	return { areas: [...areas.values()], pages: parsed.data.metadata?.total_pages ?? 1 };
}

const outlineSchema = z.object({
	geometry: z.discriminatedUnion('type', [
		z.object({ type: z.literal('Polygon'), coordinates: z.array(z.array(z.array(z.number()))) }),
		z.object({
			type: z.literal('MultiPolygon'),
			coordinates: z.array(z.array(z.array(z.array(z.number()))))
		})
	])
});

const infoSchema = z.object({
	language: z.string().default('en'),
	event: z.string().default(''),
	headline: z.string().optional(),
	description: z.string().optional(),
	instruction: z.string().optional(),
	onset: z.string().optional(),
	effective: z.string().optional(),
	expires: z.string(),
	senderName: z.string().optional(),
	web: z.string().optional(),
	parameter: z
		.union([
			z.array(z.object({ valueName: z.string(), value: z.string() })),
			z.object({ valueName: z.string(), value: z.string() }).transform((p) => [p])
		])
		.default([])
});
const capSchema = z.object({
	identifier: z.string(),
	msgType: z.string(),
	info: z.union([z.array(infoSchema), infoSchema.transform((info) => [info])])
});

const APP_LANGUAGES = ['en', 'de', 'sk', 'hu', 'es'];

/** A CAP time ("2026-12-20T06:00:00-00:00") as the place's wall-clock time. */
const placeTime = (cap: string, utcOffsetSeconds: number) =>
	new Date(Date.parse(cap) + utcOffsetSeconds * 1000).toISOString().slice(0, 16);

const number = (value: string | undefined) => Number.parseInt(value ?? '', 10);

/**
 * A warning from a CAP message as MeteoAlarm serves it (JSON), or null for a cancellation, a
 * message without a warning level, or one it can not read.
 */
export function toWarning(raw: unknown, utcOffsetSeconds: number): Warning | null {
	const parsed = capSchema.safeParse(raw);
	if (!parsed.success || parsed.data.msgType === 'Cancel') return null;
	const infos = parsed.data.info;
	const first = infos[0];
	if (!first) return null;
	const param = (name: string) => first.parameter.find((p) => p.valueName === name)?.value;
	const level = number(param('awareness_level'));
	if (!(level >= 2 && level <= 4)) return null;
	const type = number(param('awareness_type'));

	const texts: Record<string, WarningText> = {};
	for (const info of infos) {
		const language = info.language.slice(0, 2).toLowerCase();
		const text: WarningText = {
			headline: (info.headline || info.event).trim(),
			description: (info.description ?? '').trim(),
			...(info.instruction?.trim() && { instruction: info.instruction.trim() })
		};
		if (APP_LANGUAGES.includes(language)) texts[language] ??= text;
		texts.first ??= text;
	}
	return {
		id: parsed.data.identifier,
		level: level as WarningLevel,
		hazard: hazards[type as keyof typeof hazards] ?? null,
		onset: placeTime(first.onset ?? first.effective ?? first.expires, utcOffsetSeconds),
		expires: placeTime(first.expires, utcOffsetSeconds),
		sender: first.senderName ?? '',
		...(first.web && /^https?:\/\//.test(first.web) && { web: first.web }),
		texts
	};
}

const fixtures = import.meta.glob<{ default: unknown }>('./fixtures/warnings-*.json');
async function fixture(name: string): Promise<unknown> {
	const load = fixtures[`./fixtures/warnings-${name}.json`];
	if (!load) throw new WeatherServiceError(`No warnings fixture ${name}`);
	return (await load()).default;
}

async function getJson(url: string, fetchFn: typeof fetch): Promise<unknown> {
	let response: Response;
	try {
		response = await fetchFn(url, { signal: AbortSignal.timeout(5000) });
	} catch (cause) {
		throw new WeatherServiceError('Warnings unreachable', { cause });
	}
	// No content: no warnings in the country.
	if (response.status === 204) return { features: [] };
	if (!response.ok) throw new WeatherServiceError(`Warnings: ${response.status}`);
	return response.json();
}

/**
 * The country's warning areas. Warnings sent in the last 23 hours (the API allows under 24) and in
 * force now or within a day: one sent earlier and still in force is missed, though services renew
 * most of theirs daily.
 */
async function countryAreas(country: string, fetchFn: typeof fetch): Promise<Area[]> {
	if (SKYSENSE_FIXTURES) {
		// Recorded for Slovakia only; the other fixture places have none.
		const recorded = fixtures[`./fixtures/warnings-list-${country.toLowerCase()}.json`];
		return recorded ? toAreas((await recorded()).default).areas : [];
	}
	const hour = Math.floor(Date.now() / HOUR) * HOUR;
	const query = new URLSearchParams({
		datetime: `${iso(hour - 22 * HOUR)}/${iso(hour + HOUR)}`,
		active: `${iso(hour)}/${iso(hour + 24 * HOUR)}`,
		awareness_level: LEVELS
	});
	const url = (page: number) => `${LIST_URL}/${country}?${query}&page=${page}`;
	const first = toAreas(await getJson(url(1), fetchFn));
	const rest = await Promise.all(
		Array.from({ length: Math.min(first.pages, MAX_PAGES) - 1 }, async (_, i) =>
			toAreas(await getJson(url(i + 2), fetchFn))
		)
	);
	return [first, ...rest].flatMap((page) => page.areas);
}

const inBox = ({ box }: Area, { lat, lon }: Coordinates) =>
	lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;

/**
 * The results that came through, so one failed request does not hide the other warnings. Fails
 * when none did: "unknown" must not pass for "no warnings".
 */
async function settled<T>(work: Promise<T>[]): Promise<T[]> {
	const results = await Promise.allSettled(work);
	const done = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
	const failed = results.find((r) => r.status === 'rejected');
	if (failed && !done.length) throw failed.reason;
	return done;
}

/**
 * The warnings at a place in a MeteoAlarm country (`country` as ISO 3166-1 alpha-2, any case), with
 * times in UTC: it runs beside the forecast, before the place's offset is known (`atPlace`).
 * Elsewhere none.
 */
export async function warningsAt(
	coordinates: Coordinates,
	country: string,
	fetchFn: typeof fetch = fetch
): Promise<Warning[]> {
	const code = country.toUpperCase() === 'GB' ? 'UK' : country.toUpperCase();
	if (!MEMBERS.has(code)) return [];
	const areas = await memo(`warnings:${code}`, 10 * MINUTE, () => countryAreas(code, fetchFn));
	const outline = (area: Area) =>
		memo(`warning-area:${area.key}`, 24 * HOUR, async () => {
			const raw = SKYSENSE_FIXTURES
				? await fixture(`area-${area.key}`)
				: await getJson(area.outline, fetchFn);
			const parsed = outlineSchema.safeParse(raw);
			if (!parsed.success) throw new WeatherServiceError('Unexpected warning area');
			return parsed.data.geometry as Outline;
		});
	const hits = await settled(
		areas
			.filter((area) => inBox(area, coordinates))
			.map(async (area) => ({
				area,
				inside: contains(await outline(area), coordinates)
			}))
	);
	const alerts = [
		...new Map(hits.filter((h) => h.inside).map((h) => [h.area.alertId, h.area])).values()
	];
	const messages = await settled(
		alerts.map((area) =>
			memo(`warning:${area.alertId}`, HOUR, async () =>
				SKYSENSE_FIXTURES ? fixture(`cap-${area.alertId}`) : getJson(area.message, fetchFn)
			)
		)
	);
	return messages.map((raw) => toWarning(raw, 0)).filter((warning) => warning !== null);
}

/** Warnings with their times moved from UTC to the place's wall clock. */
export function atPlace(warnings: Warning[], utcOffsetSeconds: number): Warning[] {
	const shift = (time: string) => placeTime(`${time}Z`, utcOffsetSeconds);
	return warnings.map((w) => ({ ...w, onset: shift(w.onset), expires: shift(w.expires) }));
}
