import { expect, test } from '@playwright/test';
import { savePlace } from './helpers.js';

test('pages send a content security policy and the other security headers', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});

	const response = await page.goto('/p/48.15,17.11/Bratislava');
	const headers = response?.headers() ?? {};
	const csp = headers['content-security-policy'] ?? '';

	expect(csp).toContain("default-src 'self'");
	expect(csp).toContain("frame-ancestors 'none'");
	expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
	expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['permissions-policy']).toContain('geolocation=(self)');

	// The page still hydrates under the policy: a client-side interaction works.
	await savePlace(page);
	expect(errors.filter((e) => e.includes('Content Security Policy'))).toEqual([]);
});

test('API responses send the security headers too', async ({ request }) => {
	const response = await request.get('/api/forecast?lat=48.15&lon=17.11');
	expect(response.ok()).toBe(true);
	expect(response.headers()['x-content-type-options']).toBe('nosniff');
});

test('robots.txt and the sitemap point crawlers at the public pages only', async ({ request }) => {
	const robots = await (await request.get('/robots.txt')).text();
	expect(robots).toContain('Sitemap: http://localhost:4173/sitemap.xml');
	const sitemap = await (await request.get('/sitemap.xml')).text();
	expect(sitemap).toContain('<loc>http://localhost:4173/about</loc>');
	expect(sitemap).not.toContain('/p/');
});

test('security.txt says where to report a vulnerability, until when', async ({ request }) => {
	const response = await request.get('/.well-known/security.txt');
	expect(response.ok()).toBe(true);
	const text = await response.text();
	expect(text).toContain('Contact: https://github.com/AkosKappel/SkySense/security/advisories/new');
	const expires = new Date(/^Expires: (.+)$/m.exec(text)![1]);
	// The standard asks for less than a year ahead; renew it before it runs out.
	expect(expires.getTime()).toBeGreaterThan(Date.now());
});

test('pages describe themselves for link previews', async ({ page }) => {
	await page.goto('/about');
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
		'content',
		'http://localhost:4173/og.png'
	);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute(
		'content',
		'SkySense answers the questions you actually have about the weather, and says how sure it is.'
	);
	// Public pages name the production address (P-11); place pages are personal and do not.
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://skysense.akoskappel.dev/about'
	);
	await page.goto('/');
	await expect(page).toHaveTitle('SkySense · The weather, made sense of.');
	const app = JSON.parse(
		(await page.locator('script[type="application/ld+json"]').textContent()) ?? ''
	);
	expect(app).toMatchObject({ '@type': 'WebApplication', name: 'SkySense' });
	await page.goto('/p/48.15,17.11/Bratislava');
	await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
	await page.goto('/map/48.15,17.11/Bratislava');
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('only the embeddable card may be framed by other sites', async ({ page }) => {
	const embed = await page.goto('/embed/48.15,17.11/Bratislava');
	expect(embed?.headers()['content-security-policy']).toContain('frame-ancestors *');
	await expect(page.getByRole('heading', { level: 1, name: 'Bratislava' })).toBeVisible();
	await expect(page.getByText('Rain until 16:00. Dry after that.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Full forecast on SkySense' })).toHaveAttribute(
		'target',
		'_blank'
	);
	const place = await page.goto('/p/48.15,17.11/Bratislava');
	expect(place?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});
