import { loadPlace } from '#lib/load-place.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, fetch, data }) => ({
	...(await loadPlace(params, fetch)),
	savedWall: data.savedWall
});
