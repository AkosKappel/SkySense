import { describe, expect, it } from 'vitest';
import { contains, type Outline } from './geo.js';

// A 10° square with a 2° hole in its middle, and a second square to the east.
const square = (x: number, y: number, size: number) => [
	[x, y],
	[x + size, y],
	[x + size, y + size],
	[x, y + size],
	[x, y]
];
const holed: Outline = { type: 'Polygon', coordinates: [square(0, 0, 10), square(4, 4, 2)] };
const two: Outline = {
	type: 'MultiPolygon',
	coordinates: [[square(0, 0, 10)], [square(20, 0, 5)]]
};

describe('contains', () => {
	it('finds a point inside the outline and not in its hole', () => {
		expect(contains(holed, { lat: 2, lon: 2 })).toBe(true);
		expect(contains(holed, { lat: 5, lon: 5 })).toBe(false);
		expect(contains(holed, { lat: 2, lon: 12 })).toBe(false);
	});

	it('looks in every part of a multipolygon', () => {
		expect(contains(two, { lat: 2, lon: 22 })).toBe(true);
		expect(contains(two, { lat: 2, lon: 15 })).toBe(false);
	});
});
