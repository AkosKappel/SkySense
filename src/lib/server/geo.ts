// Point in polygon for GeoJSON outlines, as [lon, lat] rings: the first ring is the outline and
// the rest are holes. Ray casting on plain degrees, which is exact enough for warning areas the
// size of a district; an outline crossing the date line would need splitting first.

type Ring = number[][];
export type Outline =
	{ type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

function inRing(lon: number, lat: number, ring: Ring): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

const inPolygon = (lon: number, lat: number, [outline, ...holes]: Ring[]) =>
	inRing(lon, lat, outline) && !holes.some((hole) => inRing(lon, lat, hole));

export function contains(shape: Outline, { lat, lon }: { lat: number; lon: number }): boolean {
	return shape.type === 'Polygon'
		? inPolygon(lon, lat, shape.coordinates)
		: shape.coordinates.some((polygon) => inPolygon(lon, lat, polygon));
}
