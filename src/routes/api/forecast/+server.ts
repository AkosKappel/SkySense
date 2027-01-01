import { json } from '@sveltejs/kit';
import { SKYSENSE_FIXTURES } from '$app/env/private';
import {
	countryAt,
	demoScenarios,
	fetchForecast,
	fetchHolidays,
	fetchMarine,
	fetchNowcast,
	type DemoScenario
} from '#lib/server/open-meteo.js';
import { coordinatesParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import { skyEvents } from '#lib/server/sky.js';
import { auroraTonight, fetchKp } from '#lib/server/aurora.js';
import { atPlace, warningsAt } from '#lib/server/warnings.js';
import { holidaysWithin, languagesOf, type PlaceHolidays } from '#lib/holidays.js';
import { seaToday } from '#lib/sea.js';
import type { Coordinates } from '#lib/weather.js';
import type { RequestHandler } from './$types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Extras around the forecast give up after this, or on failure, rather than hold it up. */
function optional<T>(work: Promise<T>): Promise<T | null> {
	const timeout = new Promise<null>((done) => setTimeout(() => done(null), 1500));
	return Promise.race([work.catch(() => null), timeout]);
}

/**
 * The place's country, looked up at about 10 km so more places share one Nominatim request; a
 * place right on a border may get its neighbour's.
 */
function placeCountry(coordinates: Coordinates, fetchFn: typeof fetch) {
	const area = {
		lat: Math.round(coordinates.lat * 10) / 10,
		lon: Math.round(coordinates.lon * 10) / 10
	};
	return memo(`country:${area.lat},${area.lon}`, 30 * DAY, () => countryAt(area, fetchFn));
}

/** The public holidays of the place's country (F-26), this year and the next from December. */
async function placeHolidays(country: Promise<string | null>, fetchFn: typeof fetch) {
	return optional(
		(async () => {
			const code = await country;
			if (!code) return null;
			// The recordings are from November 2026, whatever the year is now.
			const now = SKYSENSE_FIXTURES ? new Date('2026-11-10') : new Date();
			const years = [
				now.getUTCFullYear(),
				...(now.getUTCMonth() === 11 ? [now.getUTCFullYear() + 1] : [])
			];
			const lists = await Promise.all(
				years.map((year) =>
					memo(`holidays:${code}:${year}`, 30 * DAY, () => fetchHolidays(code, year, fetchFn))
				)
			);
			return { country: code, list: lists.flat() };
		})()
	);
}

export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);

	// Only honoured with fixtures on (fetchForecast checks), so production ignores it.
	const demoParam = url.searchParams.get('demo');
	const demo = demoScenarios.find((d) => d === demoParam) as DemoScenario | undefined;

	const country = placeCountry(coordinates, fetch);
	const holidaysLookup = placeHolidays(country, fetch);
	// Official warnings (X-01), in Europe; without an answer in time the page shows none.
	const warningsLookup = optional(
		country.then((code) => (code ? warningsAt(coordinates, code, fetch) : []))
	);
	const nowcastLookup = optional(
		memo(`nowcast:${coordinates.lat},${coordinates.lon}`, 10 * MINUTE, () =>
			fetchNowcast(coordinates, fetch)
		)
	);
	// Waves change slowly; an hour's cache serves a coast's many readers.
	const marineLookup = optional(
		memo(`marine:${coordinates.lat},${coordinates.lon}`, HOUR, () =>
			fetchMarine(coordinates, fetch)
		)
	);
	// One NOAA forecast serves every place; without it there is simply no aurora line.
	const kpLookup = optional(memo('kp', HOUR, () => fetchKp(fetch)));
	return upstream(async () => {
		// The health check shares this cache entry, so the moon is added after it, not inside it.
		const forecast = await memo(
			`forecast:${coordinates.lat},${coordinates.lon}:${demo ?? ''}`,
			10 * MINUTE,
			() => fetchForecast(coordinates, fetch, demo)
		);
		const { time } = forecast.current;
		const kp = (await kpLookup) ?? [];
		const sky = {
			...skyEvents(coordinates, time, forecast),
			aurora: auroraTonight(kp, coordinates, time, forecast)
		};
		const found = await holidaysLookup;
		const holidays: PlaceHolidays | null = found && {
			languages: languagesOf(found.country),
			days: holidaysWithin(found.list, forecast.days[0].date, forecast.days.length)
		};
		// The two hours from the current quarter hour; recordings hold the whole day.
		const steps = await nowcastLookup;
		const nowcast = steps?.filter((s) => s.time >= `${time.slice(0, 13)}:00`).slice(0, 9);
		const marine = await marineLookup;
		const sea = marine && seaToday(marine, time);
		const issued = await warningsLookup;
		const warnings = issued && atPlace(issued, forecast);
		// Open-Meteo updates hourly; 15 minutes keeps "now" fresh while the CDN absorbs repeats. When
		// the warnings did not answer in time, the copy is short-lived: by the next request they are
		// usually in memory, and readers should not miss one for 25 minutes.
		setHeaders({
			'cache-control': issued
				? 'public, max-age=300, s-maxage=900, stale-while-revalidate=600, stale-if-error=86400'
				: 'public, max-age=60, s-maxage=60, stale-if-error=86400'
		});
		return json({
			...forecast,
			sky,
			...(holidays && { holidays }),
			...(sea && { sea }),
			...(nowcast?.length && { nowcast }),
			...(warnings?.length && { warnings })
		});
	});
};
