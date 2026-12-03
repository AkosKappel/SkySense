import { json } from '@sveltejs/kit';
import { fetchRecent } from '#lib/server/open-meteo.js';
import { coordinatesParam, dateParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const HOUR = 3_600_000;

/** The rain of the days before `today` (the place's date, so the reader's clock does not matter). */
export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);
	const today = dateParam(url, 'today');

	return upstream(async () => {
		const days = await memo(`recent:${coordinates.lat},${coordinates.lon}:${today}`, 6 * HOUR, () =>
			fetchRecent(coordinates, today, fetch)
		);
		// Past days settle within a day as the models' analyses catch up, so hours, not weeks.
		setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=21600' });
		return json(days);
	});
};
