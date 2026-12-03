import { json } from '@sveltejs/kit';
import { fetchHindcast } from '#lib/server/open-meteo.js';
import { coordinatesParam, dateParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const HOUR = 3_600_000;

/** The days before `today` (the place's date), forecast a day ahead and as they turned out (X-14). */
export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);
	const today = dateParam(url, 'today');

	return upstream(async () => {
		const days = await memo(
			`hindcast:${coordinates.lat},${coordinates.lon}:${today}`,
			6 * HOUR,
			() => fetchHindcast(coordinates, today, fetch)
		);
		// Yesterday's values settle as the next model runs come in, like the recent rain.
		setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=21600' });
		return json(days);
	});
};
