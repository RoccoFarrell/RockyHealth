// Readers for the Freshpaint SDK that GTM loads onto the page. Nothing here loads
// Freshpaint; it only reads what is already on `window`. Every reader takes its
// dependencies as arguments (tests pass fakes, components pass `window`) and treats
// any SDK exception as "not available". Call only from the browser (onMount/$effect).

import { eventLog, type LogEntry } from './eventLog.svelte';

export interface FpLike {
	get_property?(key: string): unknown;
	get_distinct_id?(): string;
	track?(name: string, props?: object): void;
}

export interface IdStore {
	cookie: string;
	localStorage?: Pick<Storage, 'length' | 'key' | 'getItem'>;
}

function attempt<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

const nonEmpty = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

const DEVICE_PREFIX = '$device:';

function deviceIdFromJson(raw: string | null | undefined): string | null {
	if (!raw) return null;
	const parsed = attempt(() => JSON.parse(raw));
	return parsed && typeof parsed === 'object' ? nonEmpty(parsed.$device_id) : null;
}

/*
 * TODO(verify): how to read the Freshpaint device ID. Freshpaint's JS SDK is
 * Mixpanel-derived, so these approaches follow Mixpanel's conventions. None of them
 * is confirmed in Freshpaint's public docs yet. They're tried in order:
 *   1. freshpaint.get_property('$device_id'). In Mixpanel, the SDK keeps $device_id
 *      in its persisted super-properties.
 *   2. freshpaint.get_distinct_id(). Before identify(), Mixpanel's ID merge sets the
 *      distinct_id to "$device:<device id>", so stripping the prefix gives the device
 *      ID. After identify() it's a user ID, which is ignored here.
 *   3. The SDK's persistence. Mixpanel stores a JSON cookie (or localStorage entry)
 *      named like "mp_<token>_mixpanel". This assumes Freshpaint uses "*freshpaint*"
 *      keys and reads its "$device_id" field.
 * Check these against the live SDK in devtools: `freshpaint.get_property('$device_id')`,
 * `document.cookie`, and Application → Local Storage.
 */
export function getDeviceId(fp: FpLike | undefined, store: IdStore): string | null {
	const fromProperty = nonEmpty(attempt(() => fp?.get_property?.('$device_id')));
	if (fromProperty) return fromProperty;

	const distinct = nonEmpty(attempt(() => fp?.get_distinct_id?.()));
	if (distinct?.startsWith(DEVICE_PREFIX)) return nonEmpty(distinct.slice(DEVICE_PREFIX.length));

	for (const pair of store.cookie.split(';')) {
		const eq = pair.indexOf('=');
		if (eq < 0 || !pair.slice(0, eq).includes('freshpaint')) continue;
		const id = deviceIdFromJson(attempt(() => decodeURIComponent(pair.slice(eq + 1).trim())));
		if (id) return id;
	}

	const ls = store.localStorage;
	if (ls) {
		for (let i = 0; i < ls.length; i++) {
			const key = attempt(() => ls.key(i));
			if (!key?.includes('freshpaint')) continue;
			const id = deviceIdFromJson(attempt(() => ls.getItem(key)));
			if (id) return id;
		}
	}
	return null;
}

export function getDistinctId(fp: FpLike | undefined): string | null {
	return nonEmpty(attempt(() => fp?.get_distinct_id?.()));
}

/*
 * TODO(verify): where FPCM exposes the current consent choice. This guesses that it
 * is kept as the "$consent" super-property. Check in devtools after making a choice
 * in the FPCM banner.
 */
export function getConsentState(fp: FpLike | undefined): Record<string, unknown> | null {
	const v = attempt(() => fp?.get_property?.('$consent'));
	return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

/**
 * missing: no `window.freshpaint` (check GTM). no-id: the SDK is loaded but no device ID
 * can be read (check the TODO(verify) readers above). ready: a device ID is readable.
 */
export type FpStatus = 'missing' | 'no-id' | 'ready';
export interface WatchState {
	status: FpStatus;
	/** True once `timeoutMs` has passed without reaching `ready`. Polling continues regardless. */
	timedOut: boolean;
}

/** User-facing status line, or null when the device ID is readable. */
export function statusMessage(s: WatchState): string | null {
	if (s.status === 'ready') return null;
	if (!s.timedOut) return 'Loading Freshpaint…';
	return s.status === 'missing'
		? 'Freshpaint not loaded after 10s'
		: 'Freshpaint loaded, but the device ID is not readable';
}

/**
 * Polls Freshpaint's state and calls `onChange` immediately and on every tick. It never
 * gives up, so a late GTM load, or an ID that only appears after the visitor answers the
 * FPCM banner, still gets picked up. Returns a stop function.
 */
export function watchFreshpaint(
	win: { freshpaint?: FpLike },
	store: () => IdStore,
	onChange: (s: WatchState) => void,
	{ timeoutMs = 10_000, intervalMs = 500 }: { timeoutMs?: number; intervalMs?: number } = {}
): () => void {
	const deadline = Date.now() + timeoutMs;
	const tick = () => {
		const fp = win.freshpaint;
		const status: FpStatus = !fp
			? 'missing'
			: getDeviceId(fp, attempt(store) ?? { cookie: '' })
				? 'ready'
				: 'no-id';
		onChange({ status, timedOut: status !== 'ready' && Date.now() >= deadline });
	};
	tick();
	const timer = setInterval(tick, intervalMs);
	return () => clearInterval(timer);
}

export function fireEvent(name: string, props: object, fp: FpLike | undefined): LogEntry {
	let sent = false;
	if (fp?.track) {
		sent = attempt(() => (fp.track!(name, props), true)) ?? false;
	}
	const entry: LogEntry = { name, props, at: new Date(), sent };
	eventLog.push(entry);
	return entry;
}
