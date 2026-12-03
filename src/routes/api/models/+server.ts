import { json } from '@sveltejs/kit';
import { fetchModels } from '#lib/server/open-meteo.js';
import { coordinatesParam, upstream } from '#lib/server/params.js';
import { memo } from '#lib/server/memo.js';
import type { RequestHandler } from './$types';

const MINUTE = 60_000;

export const GET: RequestHandler = async ({ url, fetch, setHeaders }) => {
	const coordinates = coordinatesParam(url);

	return upstream(async () => {
		const runs = await memo(`models:${coordinates.lat},${coordinates.lon}`, 10 * MINUTE, () =>
			fetchModels(coordinates, fetch)
		);
		setHeaders({
			'cache-control':
				'public, max-age=300, s-maxage=900, stale-while-revalidate=600, stale-if-error=86400'
		});
		return json(runs);
	});
};
