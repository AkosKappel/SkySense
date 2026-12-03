import type { Map as LeafletMap } from 'leaflet';
import { CARTO_BASEMAP_KEY } from '$app/env/public';
import type { Coordinates } from '#lib/weather.js';

/** Leaflet and its stylesheet, loaded together on demand. */
export async function loadLeaflet(): Promise<typeof import('leaflet')> {
	const [L] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
	return L;
}

/** A RainViewer radar frame's tile URL template. */
export const radarTiles = (host: string, path: string) =>
	`${host}${path}/256/{z}/{x}/{y}/2/1_1.png`;

/** The place as a dot in the theme's ink and sun colours, read from the element showing the map. */
export function addPlaceDot(
	L: typeof import('leaflet'),
	map: LeafletMap,
	container: HTMLElement,
	{ lat, lon }: Coordinates
) {
	const token = (name: string) => getComputedStyle(container).getPropertyValue(name);
	L.circleMarker([lat, lon], {
		radius: 6,
		color: token('--color-ink'),
		weight: 2,
		fillOpacity: 1,
		fillColor: token('--color-sun'),
		interactive: false
	}).addTo(map);
}

/** CARTO's dark basemap under a map's own layers; without a key, the map's plain background. */
export function addBasemap(L: typeof import('leaflet'), map: LeafletMap) {
	// A map may show its credits itself, without the control (the map tile).
	map.attributionControl?.setPrefix(false);
	if (!CARTO_BASEMAP_KEY) return;
	L.tileLayer(
		`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_BASEMAP_KEY}`,
		{
			attribution:
				'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
			subdomains: 'abcd'
		}
	).addTo(map);
}
