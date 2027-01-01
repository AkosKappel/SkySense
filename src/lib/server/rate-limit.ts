// Requests per client for the API routes (T-18). The routes forward to free services with daily
// quotas; the CDN answers repeats before they reach us, so what is counted here is real upstream
// work. Per serverless instance: a client spread over many instances gets a little more.

type Verdict = { allowed: boolean; retryAfter: number };
export type Limiter = (key: string, now?: number, cost?: number) => Verdict;

/**
 * At most `limit` requests, or what they cost together, per `windowMs` for each key, in fixed
 * windows. A refused request costs nothing, so a cheaper one may still fit.
 */
export function rateLimiter(limit: number, windowMs: number, maxKeys = 10_000): Limiter {
	const windows = new Map<string, { start: number; count: number }>();
	return (key, now = Date.now(), cost = 1) => {
		let entry = windows.get(key);
		if (!entry || now - entry.start >= windowMs) {
			entry = { start: now, count: 0 };
			windows.delete(key);
			windows.set(key, entry);
			// Maps keep insertion order, so the first key is the one seen longest ago.
			if (windows.size > maxKeys) windows.delete(windows.keys().next().value!);
		}
		const allowed = entry.count + cost <= limit;
		if (allowed) entry.count += cost;
		return { allowed, retryAfter: allowed ? 0 : Math.ceil((entry.start + windowMs - now) / 1000) };
	};
}

/**
 * Who an address counts as: an IPv6 visitor usually has a whole /64 network to pick addresses from,
 * so the network is the visitor. An IPv4 address stays itself, also when written as IPv6.
 */
export function visitorOf(address: string): string {
	const ipv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
	if (ipv4 || !address.includes(':')) return ipv4 ?? address;
	const [head, tail = ''] = address.split('::');
	const [start, end] = [head, tail].map((part) => (part ? part.split(':') : []));
	const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
	return [...start, ...zeros, ...end]
		.slice(0, 4)
		.map((group) => parseInt(group, 16).toString(16))
		.join(':');
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * What the routes about the past cost of Open-Meteo's 5,000 calls an hour, which every forecast
 * shares: days / 14 × variables / 10. Other routes cost a few calls at most and need no budget.
 */
const ARCHIVE_CALLS: Record<string, number> = {
	'/api/climate': 275,
	'/api/record': 510,
	'/api/projection': 550,
	'/api/history': 11
};

/**
 * The limits of the API routes, by route id. A page view makes about five requests (the forecast
 * while rendering, then climate, recent rain and the like), the radar a few more: 120 a minute
 * leaves room for quick browsing. The past has a budget of its own: a visitor gets about three new
 * places with their history an hour, and all visitors together leave a fifth for the forecasts.
 */
export function apiLimiter(): (address: string, route: string, now?: number) => Verdict {
	const requests = rateLimiter(120, MINUTE);
	const archive = rateLimiter(2500, HOUR);
	const archiveOfAll = rateLimiter(4000, HOUR);
	return (address, route, now = Date.now()) => {
		const visitor = visitorOf(address);
		const request = requests(visitor, now);
		const calls = ARCHIVE_CALLS[route];
		if (!request.allowed || !calls) return request;
		const own = archive(visitor, now, calls);
		return own.allowed ? archiveOfAll('all', now, calls) : own;
	};
}
