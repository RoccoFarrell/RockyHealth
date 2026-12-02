import { describe, it, expect, vi } from 'vitest';
import {
	getDeviceId,
	getDistinctId,
	getConsentState,
	watchFreshpaint,
	statusMessage,
	type WatchState,
	fireEvent,
	type FpLike,
	type IdStore
} from './freshpaint';
import { eventLog } from './eventLog.svelte';

const empty: IdStore = { cookie: '' };

function fakeStorage(entries: Record<string, string>): IdStore['localStorage'] {
	const keys = Object.keys(entries);
	return {
		length: keys.length,
		key: (i: number) => keys[i] ?? null,
		getItem: (k: string) => entries[k] ?? null
	};
}

describe('getDeviceId', () => {
	it('prefers get_property("$device_id")', () => {
		const fp: FpLike = { get_property: (k) => (k === '$device_id' ? 'dev-1' : undefined) };
		expect(getDeviceId(fp, empty)).toBe('dev-1');
	});

	it('falls back to get_distinct_id() with the $device: prefix stripped', () => {
		const fp: FpLike = { get_property: () => undefined, get_distinct_id: () => '$device:dev-2' };
		expect(getDeviceId(fp, empty)).toBe('dev-2');
	});

	it('does not treat an identified distinct_id (no $device: prefix) as the device id', () => {
		const fp: FpLike = { get_distinct_id: () => 'user-42' };
		expect(getDeviceId(fp, empty)).toBeNull();
	});

	it('falls back to a freshpaint cookie', () => {
		const cookie =
			'x=1; fp_E_freshpaint=' + encodeURIComponent(JSON.stringify({ $device_id: 'dev-3' }));
		expect(getDeviceId(undefined, { cookie })).toBe('dev-3');
	});

	it('falls back to a freshpaint localStorage entry', () => {
		const localStorage = fakeStorage({
			other: 'x',
			fp_E_freshpaint: JSON.stringify({ $device_id: 'dev-4' })
		});
		expect(getDeviceId(undefined, { cookie: '', localStorage })).toBe('dev-4');
	});

	it('survives an SDK that throws and malformed storage', () => {
		const fp: FpLike = {
			get_property: () => {
				throw new Error('boom');
			}
		};
		expect(getDeviceId(fp, { cookie: 'fp_freshpaint=%7Bnot-json' })).toBeNull();
	});

	it('returns null when nothing is available', () => {
		expect(getDeviceId(undefined, empty)).toBeNull();
	});
});

describe('getDistinctId / getConsentState', () => {
	it('reads distinct id or null', () => {
		expect(getDistinctId({ get_distinct_id: () => 'abc' })).toBe('abc');
		expect(getDistinctId(undefined)).toBeNull();
	});

	it('reads consent from the SDK consent getters', () => {
		const fp: FpLike = {
			get_consent: () => ({ 'Google Ads': false, Mixpanel: true }),
			get_consent_categories: () => ({ marketing: false, analytics: true })
		};
		expect(getConsentState(fp)).toEqual({
			$consent_categories: { marketing: false, analytics: true },
			$consent: { 'Google Ads': false, Mixpanel: true }
		});
	});

	it('returns null before any consent election (empty or missing getters)', () => {
		expect(getConsentState({ get_consent: () => ({}), get_consent_categories: () => ({}) })).toBeNull();
		expect(getConsentState({ get_consent: () => undefined })).toBeNull();
		expect(getConsentState({})).toBeNull();
		expect(getConsentState(undefined)).toBeNull();
	});

	it('survives getters that throw', () => {
		const fp: FpLike = {
			get_consent: () => {
				throw new Error('boom');
			},
			get_consent_categories: () => ({ marketing: true })
		};
		expect(getConsentState(fp)).toEqual({ $consent_categories: { marketing: true } });
	});
});

describe('watchFreshpaint', () => {
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
	const opts = { intervalMs: 20, timeoutMs: 100 };

	function watch(win: { freshpaint?: FpLike }) {
		const states: WatchState[] = [];
		const stop = watchFreshpaint(win, () => empty, (s) => states.push(s), opts);
		return { states, stop, last: () => states.at(-1) };
	}

	it('reports missing, then timedOut, when Freshpaint never loads', async () => {
		const w = watch({});
		expect(w.last()).toEqual({ status: 'missing', timedOut: false });
		await sleep(180);
		expect(w.last()).toEqual({ status: 'missing', timedOut: true });
		w.stop();
	});

	it('distinguishes a loaded SDK whose device id cannot be read', async () => {
		const w = watch({ freshpaint: { get_property: () => undefined } });
		expect(w.last()?.status).toBe('no-id');
		w.stop();
	});

	it('keeps polling after the timeout and recovers when Freshpaint arrives late', async () => {
		const win: { freshpaint?: FpLike } = {};
		const w = watch(win);
		await sleep(180);
		expect(w.last()?.timedOut).toBe(true);
		win.freshpaint = { get_property: () => 'dev-9' };
		await sleep(60);
		expect(w.last()?.status).toBe('ready');
		w.stop();
	});

	it('stops polling after stop()', async () => {
		const w = watch({});
		w.stop();
		const n = w.states.length;
		await sleep(80);
		expect(w.states.length).toBe(n);
	});
});

describe('statusMessage', () => {
	it.each([
		[{ status: 'missing', timedOut: false }, 'Loading Freshpaint…'],
		[{ status: 'no-id', timedOut: false }, 'Loading Freshpaint…'],
		[{ status: 'missing', timedOut: true }, 'Freshpaint not loaded after 10s'],
		[
			{ status: 'no-id', timedOut: true },
			'Freshpaint loaded, but the device ID is not readable'
		],
		[{ status: 'ready', timedOut: false }, null]
	] as const)('%j → %j', (state, msg) => {
		expect(statusMessage(state)).toBe(msg);
	});
});

describe('fireEvent', () => {
	it('records sent:false when the SDK is missing', () => {
		const before = eventLog.length;
		expect(fireEvent('Sign Up', {}, undefined).sent).toBe(false);
		expect(eventLog.length).toBe(before + 1);
	});

	it('calls track once and records sent:true', () => {
		const track = vi.fn();
		const entry = fireEvent('Sign Up', {}, { track });
		expect(track).toHaveBeenCalledExactlyOnceWith('Sign Up', {});
		expect(entry.sent).toBe(true);
		expect(eventLog.at(-1)).toEqual(entry);
	});

	it('records sent:false when track throws', () => {
		const track = () => {
			throw new Error('blocked');
		};
		expect(fireEvent('Sign Up', {}, { track }).sent).toBe(false);
	});
});
