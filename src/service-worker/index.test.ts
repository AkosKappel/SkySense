import { beforeEach, describe, expect, it, vi } from 'vitest';

type FetchEvent = { request: Request; respondWith: (answer: Promise<Response>) => void };
type Listener = (event: FetchEvent) => void;

const ORIGIN = 'https://skysense.test';
const listeners: Record<string, Listener> = {};
vi.mock('$app/env', () => ({ version: 'test' }));
vi.mock('$app/manifest', () => ({ assets: [{ path: 'icon-192.png' }], immutable: [] }));
vi.mock('$app/service-worker', () => ({
	self: {
		location: { origin: 'https://skysense.test' },
		addEventListener: (type: string, listener: Listener) => (listeners[type] = listener)
	}
}));
await import('./index.js');

/** The browser's cache as a list of addresses in the order they were stored. */
const stored = new Map<string, Response>();
const urlOf = (request: Request | string) =>
	new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;
const cache = {
	match: async (request: Request) => stored.get(request.url),
	put: vi.fn(
		async (request: Request, response: Response) => void stored.set(request.url, response)
	),
	keys: async () => [...stored.keys()].map((url) => new Request(url)),
	delete: async (request: Request) => stored.delete(request.url)
};

async function open(path: string): Promise<Response> {
	let answer: Promise<Response> | undefined;
	listeners.fetch({ request: new Request(ORIGIN + path), respondWith: (a) => (answer = a) });
	return answer!;
}

describe('service worker', () => {
	beforeEach(() => {
		stored.clear();
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('fresh'))
		);
		vi.stubGlobal('caches', {
			open: async () => cache,
			match: async (request: Request | string) => stored.get(urlOf(request))
		});
	});

	it('answers from the network when storage is full or blocked', async () => {
		cache.put.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
		expect(await (await open('/api/forecast?lat=1&lon=1')).text()).toBe('fresh');

		const blocked = () => Promise.reject(new DOMException('blocked', 'SecurityError'));
		vi.stubGlobal('caches', { open: blocked, match: blocked });
		expect(await (await open('/api/forecast?lat=1&lon=1')).text()).toBe('fresh');
		expect(await (await open('/icon-192.png')).text()).toBe('fresh');
	});

	it('answers with the kept copy when the network fails', async () => {
		await open('/api/forecast?lat=1&lon=1');
		vi.stubGlobal(
			'fetch',
			vi.fn(() => Promise.reject(new TypeError('offline')))
		);
		expect((await open('/api/forecast?lat=1&lon=1')).ok).toBe(true);
		await expect(open('/api/forecast?lat=2&lon=2')).rejects.toThrow('offline');
	});

	it('keeps forty of each kind, and the others when one of them is opened', async () => {
		for (let i = 0; i < 45; i++) await open(`/api/forecast?lat=${i}&lon=1`);
		for (let i = 0; i < 30; i++) await open(`/api/recent?lat=${i}&lon=1`);
		const count = (path: string) => [...stored.keys()].filter((url) => url.includes(path)).length;
		expect(count('/api/forecast')).toBe(40);
		// The home page is `/`, which every other address starts with.
		stored.set(`${ORIGIN}/`, new Response());
		vi.spyOn(Request.prototype, 'mode', 'get').mockReturnValue('navigate');
		await open('/?choose');
		expect(count('/api/forecast')).toBe(40);
		expect(count('/api/recent')).toBe(30);
	});
});
