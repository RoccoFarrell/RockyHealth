import { describe, it, expect } from 'vitest';
import { copyText } from './clipboard';

describe('copyText', () => {
	it('reports copied when the Clipboard API succeeds', async () => {
		let got = '';
		const clipboard = { writeText: async (t: string) => void (got = t) };
		await expect(copyText('abc', clipboard)).resolves.toBe('copied');
		expect(got).toBe('abc');
	});

	it('reports failed when the Clipboard API is missing', async () => {
		await expect(copyText('abc', undefined)).resolves.toBe('failed');
	});

	it('reports failed when the Clipboard API rejects (permission / insecure context)', async () => {
		const clipboard = { writeText: () => Promise.reject(new Error('denied')) };
		await expect(copyText('abc', clipboard)).resolves.toBe('failed');
	});
});
