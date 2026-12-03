import { json } from '@sveltejs/kit';
import { fetchArea } from '#lib/server/open-meteo.js';
import { coordinatesParam, dateParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const HOUR = 3_600_000;

/** A day of hourly weather on a grid around a place, for "where is the weather better?" (M-10). */
export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);
	const date = dateParam(url, 'date');

	return upstream(async () => {
		// Forty-nine points count as many calls against Open-Meteo's daily limit, so an hour's cache.
		const cells = await memo(`area:${coordinates.lat},${coordinates.lon}:${date}`, HOUR, () =>
			fetchArea(coordinates, date, fetch)
		);
		setHeaders({
			'cache-control':
				'public, max-age=900, s-maxage=3600, stale-while-revalidate=1800, stale-if-error=86400'
		});
		return json(cells);
	});
};
