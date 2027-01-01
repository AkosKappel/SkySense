// The forecast as the app uses it, shared by server and browser. Times are the place's local
// wall-clock time ("2026-11-10T14:00"), also after a daylight saving change in the ten days.

import type { PlaceHolidays } from '#lib/holidays.js';
import type { Pressure } from '#lib/pressure.js';
import type { NowcastStep } from '#lib/nowcast.js';
import type { Sea } from '#lib/sea.js';
import type { Warning } from '#lib/warnings.js';

export type Condition =
	'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'showers' | 'snow' | 'thunder';

export type Current = {
	time: string;
	temp: number;
	feels: number;
	condition: Condition;
	isDay: boolean;
	wind: number;
	gust: number;
	windDirection: number;
	humidity: number;
	/** Sea-level pressure and its three-hour change (H-06); missing in older recordings. */
	pressure?: Pressure | null;
	/** Snow on the ground in cm (X-23); missing in older recordings. */
	snowDepth?: number;
};

export type Hour = {
	time: string;
	/** Seconds east of UTC in this hour: it differs between the two 02:00 when summer time ends. */
	offset?: number;
	temp: number;
	feels: number;
	condition: Condition;
	isDay: boolean;
	rainChance: number;
	rain: number;
	wind: number;
	gust: number;
	uv: number;
	/** Visibility in metres, dew point in °C and cloud cover in % (F-23); missing in older recordings. */
	visibility?: number;
	dewPoint?: number;
	clouds?: number;
	/** Low and mid cloud in %, the layers that hide the sky (X-23); missing in older recordings. */
	lowClouds?: number;
	/** The ensemble's spread for this hour (C-01), missing when the ensemble is unavailable. */
	spread?: Spread;
	/** European Air Quality Index (H-03), missing where or when the air quality API has none. */
	aqi?: number;
	/** The strongest pollen this hour, in grains per m³; Europe only, missing when there is none. */
	pollen?: { kind: Pollen; grains: number };
};

export const pollenKinds = ['alder', 'birch', 'grass', 'mugwort', 'olive', 'ragweed'] as const;
export type Pollen = (typeof pollenKinds)[number];

/** How 51 runs of the ECMWF ensemble disagree: the 10th and 90th percentile and the share with rain. */
export type Spread = {
	/** °C: one run in ten is colder than this. */
	low: number;
	/** °C: one run in ten is warmer than this. */
	high: number;
	/** Percent of runs with at least 0.1 mm of rain (or snow, as water) in the hour. */
	rain: number;
};

export type Day = {
	date: string;
	condition: Condition;
	max: number;
	min: number;
	rainChance: number;
	rain: number;
	/** Null during polar night or midnight sun. */
	sunrise: string | null;
	sunset: string | null;
	uvMax: number;
	/** Fresh snow in cm and minutes of sunshine (X-23); missing in older recordings. */
	snowfall?: number;
	sunshine?: number;
	/** The day's highest CAPE in J/kg and solar radiation in MJ/m² (X-23); missing in older recordings. */
	capeMax?: number;
	radiation?: number;
};

/**
 * Whether thunderstorms may come (X-23). CAPE is the energy a rising air parcel gains; on its own
 * it says the air could carry storms, not that something will set them off, so it counts only
 * with a real chance of rain. A forecast thunderstorm settles it.
 */
export function stormRisk(day: Day): 'likely' | 'possible' | null {
	if (day.condition === 'thunder') return 'likely';
	const cape = day.capeMax ?? 0;
	if (cape >= 1000 && day.rainChance >= 30) return 'likely';
	if (cape >= 300 && day.rainChance >= 20) return 'possible';
	return null;
}

/** Losses in the inverter, wiring, heat and dirt: what a typical system delivers of the sunlight. */
const PERFORMANCE_RATIO = 0.8;

/**
 * Roughly what solar panels make in a day per kWp installed (X-23), from the sunlight on flat
 * ground: 1 kWh/m² is the light a 1 kWp panel is rated at for one hour. Tilted panels catch more in
 * winter, so this is a floor rather than a promise.
 */
export const solarYield = (megajoules: number) =>
	Math.round((megajoules / 3.6) * PERFORMANCE_RATIO * 10) / 10;

/** The moon's next events (H-07), as the place's wall-clock times. */
export type Sky = {
	/** Null when the moon does not rise or set within a day (near the poles). */
	moonrise: string | null;
	moonset: string | null;
	fullMoon: string;
	newMoon: string;
	/** The next eclipse within two weeks that can be seen from the place, at its peak. */
	eclipse?: SkyEclipse | null;
	/** Bright planets up after dusk tonight, brightest first. */
	planets?: Planet[];
	/** Tonight's strongest geomagnetic activity when the aurora may be seen from the place. */
	aurora?: { kp: number; south: boolean } | null;
};

export type SkyEclipse = {
	body: 'sun' | 'moon';
	kind: 'partial' | 'annular' | 'total';
	at: string;
};

export type Planet = 'venus' | 'jupiter' | 'mars' | 'saturn';

export type Forecast = {
	timezone: string;
	/** The place's offset from UTC now, for "8 hours ahead of you" (F-13). */
	utcOffsetSeconds: number;
	/** Metres above sea level (F-28). */
	elevation?: number;
	/** When our server got it from Open-Meteo (UTC ISO); CDN copies keep this time. */
	fetchedAt: string;
	current: Current;
	/** Every hour from the current one to the end of the last day (the day view needs them). */
	hours: Hour[];
	/** Ten days, starting today. */
	days: Day[];
	/** Added by `/api/forecast`; the other pages that load a forecast do without it. */
	sky?: Sky;
	/** The country's public holidays in these days (F-26), from `/api/forecast` where it found them. */
	holidays?: PlaceHolidays;
	/** Today's waves and the sea temperature at coastal places (X-18), from `/api/forecast`. */
	sea?: Sea;
	/** Rain in quarter hours for the next two hours, where a model runs at that step (M-02). */
	nowcast?: NowcastStep[];
	/** Official warnings at the place now or within a day (X-01), from `/api/forecast` in Europe. */
	warnings?: Warning[];
};

/** WMO weather interpretation codes, as Open-Meteo documents them. */
export function conditionOf(code: number): Condition {
	if (code === 0 || code === 1) return 'clear';
	if (code === 2) return 'partly';
	if (code === 3) return 'cloudy';
	if (code === 45 || code === 48) return 'fog';
	if (code >= 51 && code <= 57) return 'drizzle';
	if ((code >= 61 && code <= 67) || code === 80 || code === 81 || code === 82) {
		return code >= 80 ? 'showers' : 'rain';
	}
	if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
	if (code >= 95) return 'thunder';
	return 'cloudy';
}

/** A chance of rain from which the umbrella answer says yes. */
export const RAIN_LIKELY = 50;

export type RainWindow = {
	from: string;
	until: string;
	startsNow: boolean;
	/** Still wet at the end of the hours looked at, so `until` is not when it stops. */
	openEnded: boolean;
	/** An hour of it reaches RAIN_LIKELY; otherwise it is only what the hours' icons show. */
	likely: boolean;
	/** How long it lasts; the clock times can be an hour more or less apart on a daylight saving change. */
	hours: number;
	/** What falls: thunderstorms win over everything, snow only when no hour brings rain. */
	kind: 'rain' | 'snow' | 'mixed' | 'thunder';
};

const wet: Condition[] = ['drizzle', 'rain', 'showers'];

/** Whether something falls from the sky in this weather. */
export const isFalling = (condition: Condition) =>
	wet.includes(condition) || condition === 'snow' || condition === 'thunder';

/**
 * Rain is likely, or the hour's icon shows it. The two come from different models: a trace of rain
 * often has a weather code but a chance near 0%, and the text must not call such an hour dry.
 */
export const mayRain = (hour: Hour) => hour.rainChance >= RAIN_LIKELY || isFalling(hour.condition);

/**
 * Every stretch of likely or possible rain within the next `withinHours`. `until` is the hour the
 * rain is expected to stop, so a single rainy hour 14:00 gives 14:00 to 15:00.
 */
export function rainSpells(hours: Hour[], withinHours = 24): RainWindow[] {
	const window = hours.slice(0, withinHours);
	const spells: RainWindow[] = [];
	for (let start = 0; start < window.length; start++) {
		if (!mayRain(window[start])) continue;
		let end = start;
		while (end + 1 < window.length && mayRain(window[end + 1])) end++;
		const during = window.slice(start, end + 1);
		const conditions = during.map((h) => h.condition);
		const snow = conditions.includes('snow');
		spells.push({
			from: window[start].time,
			until: hours[end + 1]?.time ?? addHour(hours[end].time),
			startsNow: start === 0,
			openEnded: end === window.length - 1,
			likely: during.some((h) => h.rainChance >= RAIN_LIKELY),
			hours: during.length,
			kind: conditions.includes('thunder')
				? 'thunder'
				: snow && conditions.some((c) => wet.includes(c))
					? 'mixed'
					: snow
						? 'snow'
						: 'rain'
		});
		start = end;
	}
	return spells;
}

/** The first stretch of likely rain within the next `withinHours`. */
export const nextRain = (hours: Hour[], withinHours = 24): RainWindow | null =>
	rainSpells(hours, withinHours).find((spell) => spell.likely) ?? null;

function addHour(time: string): string {
	const date = new Date(`${time}:00Z`);
	date.setUTCHours(date.getUTCHours() + 1);
	return date.toISOString().slice(0, 16);
}

export type Coordinates = { lat: number; lon: number };

/** Two decimals is about 1 km: precise enough for weather, and nearby visitors share a cache entry. */
export function roundCoordinates({ lat, lon }: Coordinates): Coordinates {
	return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

/** Reads "48.15,17.11" from a place URL; null for anything that is not a point on Earth. */
export function parseCoordinates(value: string): Coordinates | null {
	const match = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value.trim());
	if (!match) return null;
	const lat = Number(match[1]);
	const lon = Number(match[2]);
	if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
	return roundCoordinates({ lat, lon });
}

/** Unique within a forecast, for keyed lists: a wall-clock time alone repeats when summer time ends. */
export const hourKey = ({ time, offset }: Hour) => `${time}${offset}`;

export function formatCoordinates(coordinates: Coordinates): string {
	const { lat, lon } = roundCoordinates(coordinates);
	return `${lat},${lon}`;
}
