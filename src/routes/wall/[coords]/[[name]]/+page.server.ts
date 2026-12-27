import { WALL_COOKIE } from '#lib/wall.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, url }) => ({
	// Reading the query makes this run again after a save, which changes it.
	query: url.search,
	savedWall: cookies.get(WALL_COOKIE)
});
