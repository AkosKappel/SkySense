import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Every axe rule, WCAG 2.2 AA and best practices; the violations list must be empty. */
export async function expectAccessible(page: Page) {
	// A colour transition caught halfway reads as low contrast, so running transitions end first.
	// Only transitions: the sky's long animations would hold the check up. Capped, just in case.
	await page.evaluate(() =>
		Promise.race([
			Promise.all(
				document
					.getAnimations()
					.filter((a) => a instanceof CSSTransition)
					.map((a) => a.finished.catch(() => undefined))
			),
			new Promise((done) => setTimeout(done, 1000))
		])
	);
	const results = await new AxeBuilder({ page }).analyze();
	expect(
		results.violations.map(
			(v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`
		)
	).toEqual([]);
}
