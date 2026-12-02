// Pure builders shared by the debug console. scripts/send-server-event.sh builds the
// same payload; tests/send-server-event.test.ts keeps the two byte-for-byte in sync.
//
// TODO(verify): payload shape. Assumed Mixpanel-style:
//   { event, properties: { token: <env id>, time: <unix seconds>, $device_id | distinct_id, [$consent] } }
// Source: Freshpaint HTTP API docs (endpoint) + Mixpanel-derived convention; a third-party
// OpenAPI summary places the env ID in properties.token. Confirm field names and time unit.

export type IdField = '$device_id' | 'distinct_id' | null;

export interface ServerEventInput {
	event: string;
	idField: IdField;
	id: string | null;
	time: number;
	envId: string;
	consent?: Record<string, unknown> | null;
}

export interface ServerEvent {
	event: string;
	properties: Record<string, unknown>;
}

/** POSIX single-quote a string so a shell passes it through unchanged. */
export function shellQuote(s: string): string {
	return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Accepts unix seconds (9–10 digits). Rejects ms, decimals, negatives and junk. */
export function parseUnixSeconds(input: string | number): number {
	const s = String(input).trim();
	if (!/^\d{9,10}$/.test(s)) throw new Error('timestamp must be unix seconds (10 digits)');
	return Number(s);
}

export function buildServerEvent(o: ServerEventInput): ServerEvent {
	const properties: Record<string, unknown> = { token: o.envId, time: o.time };
	if (o.idField) properties[o.idField] = o.id;
	if (o.consent) properties.$consent = o.consent;
	return { event: o.event, properties };
}

export function buildCurlCommand(payload: object, url: string): string {
	return `curl -sS -X POST ${url} -H 'Content-Type: application/json' --data ${shellQuote(JSON.stringify(payload))}`;
}

export function buildScriptCommand(o: {
	event: string;
	id: string | null;
	useDistinctId: boolean;
	time: number;
	consent?: object | null;
}): string {
	const parts = ['./scripts/send-server-event.sh', '--event', shellQuote(o.event)];
	if (o.id === null) parts.push('--no-id');
	else parts.push('--device-id', shellQuote(o.id));
	if (o.useDistinctId && o.id !== null) parts.push('--use-distinct-id');
	parts.push('--time', String(o.time));
	if (o.consent) parts.push('--consent', shellQuote(JSON.stringify(o.consent)));
	return parts.join(' ');
}

export function defaultCurlInputs(now: number = Date.now()) {
	return {
		event: 'Attended',
		idField: '$device_id' as const,
		time: Math.floor(now / 1000),
		consent: ''
	};
}
