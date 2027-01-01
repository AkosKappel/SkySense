import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { formatter } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import { metric } from '#lib/units.js';
import RadarView from './RadarView.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/env/public', () => ({ CARTO_BASEMAP_KEY: '' }));

afterEach(() => vi.unstubAllGlobals());

it('says so when the network fails, instead of showing an empty map', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
	);
	const screen = await render(RadarView, {
		coordinates: { lat: 48.15, lon: 17.11 },
		place: 'Bratislava',
		zone: { timezone: 'Europe/Bratislava', utcOffsetSeconds: 3600 },
		f: formatter('en', metric)
	});
	await expect.element(screen.getByText(m.radar_unavailable())).toBeVisible();
	await expect.element(screen.getByRole('region')).not.toBeInTheDocument();
});
