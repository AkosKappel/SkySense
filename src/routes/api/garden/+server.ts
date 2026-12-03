import { json } from '@sveltejs/kit';
import { fetchGarden } from '#lib/server/open-meteo.js';
import { coordinatesParam, dateParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const HOUR = 3_600_000;

/** The week before `today` (the place's date) and the week from it, for the garden tile (X-16). */
export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);
	const today = dateParam(url, 'today');

	return upstream(async () => {
		const days = await memo(`garden:${coordinates.lat},${coordinates.lon}:${today}`, 3 * HOUR, () =>
			fetchGarden(coordinates, today, fetch)
		);
		// The days ahead are forecast, so hours rather than the past days' longer cache.
		setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=10800' });
		return json(days);
	});
};
