import { describe, expect, it } from 'vitest';
import { dateParam } from './params.js';

const read = (value: string) => dateParam(new URL(`http://localhost/?date=${value}`), 'date');

describe('dateParam', () => {
	it('takes real dates only', () => {
		expect(read('2028-02-29')).toBe('2028-02-29');
		for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-1', '']) {
			expect(() => read(value), value).toThrow();
		}
	});
});
