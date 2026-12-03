import { error, json } from '@sveltejs/kit';
import { fetchClimate } from '#lib/server/open-meteo.js';
import { coordinatesParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const DAY = 86_400_000;

export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);
	const month = url.searchParams.get('month') ?? '';
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) error(400, 'month must be YYYY-MM');

	return upstream(async () => {
		const climate = await memo(`climate:${coordinates.lat},${coordinates.lon}:${month}`, DAY, () =>
			fetchClimate(coordinates, month, fetch)
		);
		// The past does not change: one archive request per place and month, then the CDN answers.
		setHeaders({ 'cache-control': 'public, max-age=86400, s-maxage=2592000' });
		return json(climate);
	});
};
