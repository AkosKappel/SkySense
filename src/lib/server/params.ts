import { error } from '@sveltejs/kit';
import { WeatherServiceError } from '#lib/server/open-meteo.js';
import { parseCoordinates, roundCoordinates, type Coordinates } from '#lib/weather.js';

/** The `lat` and `lon` query parameters, rounded to 2 decimals, or a 400. */
export function coordinatesParam(url: URL): Coordinates {
	const parsed = parseCoordinates(
		`${url.searchParams.get('lat') ?? ''},${url.searchParams.get('lon') ?? ''}`
	);
	if (!parsed) error(400, 'lat and lon must be valid coordinates');
	return roundCoordinates(parsed);
}

/** A `YYYY-MM-DD` query parameter that is a real date, or a 400. */
export function dateParam(url: URL, name: string): string {
	const value = url.searchParams.get(name) ?? '';
	const ms = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN;
	// Date.parse reads 30 February as 2 March, so the date has to come out as it went in.
	if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
		error(400, `${name} must be YYYY-MM-DD`);
	}
	return value;
}

/** Runs a route's upstream work, answering 502 when the upstream service fails. */
export async function upstream<T>(
	work: () => Promise<T>,
	message = 'Weather service unavailable'
): Promise<T> {
	try {
		return await work();
	} catch (cause) {
		if (cause instanceof WeatherServiceError) error(502, message);
		throw cause;
	}
}
