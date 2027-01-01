import { describe, expect, it } from 'vitest';
import { apiLimiter, rateLimiter, visitorOf } from './rate-limit.js';

describe('rateLimiter', () => {
	it('allows up to the limit per window and key, then says when to retry', () => {
		const limit = rateLimiter(2, 60_000);
		expect(limit('a', 0).allowed).toBe(true);
		expect(limit('a', 1000).allowed).toBe(true);
		expect(limit('a', 2000)).toEqual({ allowed: false, retryAfter: 58 });
		expect(limit('b', 2000).allowed).toBe(true);
		expect(limit('a', 60_000).allowed).toBe(true);
	});

	it('forgets the oldest keys beyond its size', () => {
		const limit = rateLimiter(1, 60_000, 2);
		limit('a', 0);
		limit('b', 0);
		limit('c', 0);
		expect(limit('a', 1).allowed).toBe(true);
		expect(limit('c', 1).allowed).toBe(false);
	});
});

describe('visitorOf', () => {
	it.each([
		['2001:db8:1:2:aaaa::1', '2001:db8:1:2'],
		['2001:0DB8:1:2::', '2001:db8:1:2'],
		['2001:db8::1', '2001:db8:0:0'],
		['::1', '0:0:0:0'],
		['203.0.113.7', '203.0.113.7'],
		['::ffff:203.0.113.7', '203.0.113.7']
	])('counts %s as %s', (address, visitor) => {
		expect(visitorOf(address)).toBe(visitor);
	});
});

describe('apiLimiter', () => {
	it('gives each visitor a few new places with their history an hour', () => {
		const limit = apiLimiter();
		const view = (address: string, now: number) =>
			['/api/climate', '/api/history', '/api/record'].map((r) => limit(address, r, now).allowed);
		for (let i = 1; i <= 3; i++) {
			expect(view(`2001:db8::${i}`, 0)).toEqual([true, true, true]);
		}
		// The same network again, for the heavy record: refused until the hour is over.
		expect(limit('2001:db8::4', '/api/record', 60_000)).toEqual({
			allowed: false,
			retryAfter: 3540
		});
		expect(limit('2001:db8::4', '/api/forecast', 60_000).allowed).toBe(true);
		expect(limit('203.0.113.7', '/api/record', 60_000).allowed).toBe(true);
		expect(limit('2001:db8::4', '/api/record', 3_600_000).allowed).toBe(true);
	});

	it('keeps part of the hour for forecasts, however many visitors look at the past', () => {
		const limit = apiLimiter();
		const answers = Array.from({ length: 10 }, (_, i) => limit(`192.0.2.${i}`, '/api/record', 0));
		expect(answers.filter((a) => a.allowed)).toHaveLength(7);
		expect(limit('192.0.2.99', '/api/forecast', 0).allowed).toBe(true);
	});
});
