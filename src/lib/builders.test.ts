import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
	shellQuote,
	parseUnixSeconds,
	buildServerEvent,
	buildCurlCommand,
	buildScriptCommand,
	defaultCurlInputs
} from './builders';

/** Let bash evaluate a quoted word and return what it becomes. */
const bashEval = (quoted: string) => execFileSync('bash', ['-c', `printf %s ${quoted}`]).toString();

describe('shellQuote', () => {
	it('wraps in single quotes and escapes embedded single quotes', () => {
		expect(shellQuote("a'b")).toBe("'a'\\''b'");
	});
	it('survives a round trip through bash', () => {
		expect(bashEval(shellQuote(`it's "x" $HOME`))).toBe(`it's "x" $HOME`);
	});
});

describe('parseUnixSeconds', () => {
	it('accepts 10-digit seconds as string or number', () => {
		expect(parseUnixSeconds('1764700000')).toBe(1764700000);
		expect(parseUnixSeconds(1764700000)).toBe(1764700000);
	});
	it.each(['1764700000000', 'abc', '-5', '', '1764700000.5'])('rejects %j', (bad) => {
		expect(() => parseUnixSeconds(bad)).toThrow('timestamp must be unix seconds (10 digits)');
	});
});

describe('buildServerEvent', () => {
	const base = { event: 'Attended', id: 'd1', time: 1764700000, envId: 'E' };

	it('puts the id in $device_id with exact key order and no consent', () => {
		const p = buildServerEvent({ ...base, idField: '$device_id' });
		expect(JSON.stringify(p)).toBe(
			'{"event":"Attended","properties":{"token":"E","time":1764700000,"$device_id":"d1"}}'
		);
	});
	it('uses distinct_id only when asked', () => {
		const p = buildServerEvent({ ...base, idField: 'distinct_id' });
		expect(p.properties.distinct_id).toBe('d1');
		expect(p.properties).not.toHaveProperty('$device_id');
	});
	it('omits both id keys when idField is null', () => {
		const p = buildServerEvent({ ...base, idField: null, id: null });
		expect(p.properties).not.toHaveProperty('$device_id');
		expect(p.properties).not.toHaveProperty('distinct_id');
	});
	it('adds $consent last only when provided', () => {
		const p = buildServerEvent({ ...base, idField: '$device_id', consent: { marketing: false } });
		expect(p.properties.$consent).toEqual({ marketing: false });
		expect(Object.keys(p.properties)).toEqual(['token', 'time', '$device_id', '$consent']);
	});
});

describe('buildCurlCommand', () => {
	const payload = buildServerEvent({
		event: 'Attended',
		idField: '$device_id',
		id: 'd1',
		time: 1764700000,
		envId: 'E',
		consent: { note: "O'Brien" }
	});
	const cmd = buildCurlCommand(payload, 'https://api.perfalytics.com/track');

	it('posts JSON to the url', () => {
		expect(cmd.startsWith('curl -sS -X POST https://api.perfalytics.com/track')).toBe(true);
		expect(cmd).toContain("-H 'Content-Type: application/json'");
	});
	it('quotes the body so bash yields the exact payload, even with single quotes', () => {
		const quoted = cmd.slice(cmd.indexOf('--data ') + '--data '.length);
		expect(JSON.parse(bashEval(quoted))).toEqual(payload);
	});
});

describe('buildScriptCommand', () => {
	it('builds the device-id form with --use-distinct-id', () => {
		expect(
			buildScriptCommand({ event: 'Attended', id: 'd1', useDistinctId: true, time: 1764700000 })
		).toBe(
			"./scripts/send-server-event.sh --event 'Attended' --device-id 'd1' --use-distinct-id --time 1764700000"
		);
	});
	it('uses --no-id when id is null', () => {
		const cmd = buildScriptCommand({ event: 'Attended', id: null, useDistinctId: false, time: 1 });
		expect(cmd).toContain('--no-id');
		expect(cmd).not.toContain('--device-id');
	});
	it('appends quoted --consent JSON', () => {
		const cmd = buildScriptCommand({
			event: 'Attended',
			id: 'd1',
			useDistinctId: false,
			time: 1764700000,
			consent: { note: "O'Brien" }
		});
		expect(cmd.endsWith(`--consent ${shellQuote('{"note":"O\'Brien"}')}`)).toBe(true);
	});
});

describe('defaultCurlInputs', () => {
	it('defaults to Attended / $device_id / now in seconds', () => {
		expect(defaultCurlInputs(1764700000123)).toEqual({
			event: 'Attended',
			idField: '$device_id',
			time: 1764700000,
			consent: ''
		});
	});
});
