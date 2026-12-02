import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildServerEvent } from '../src/lib/builders';

const SCRIPT = join(import.meta.dirname, '../scripts/send-server-event.sh');
const dir = mkdtempSync(join(tmpdir(), 'rocky-env-'));
const ENV_FILE = join(dir, '.env');
writeFileSync(ENV_FILE, 'FRESHPAINT_ENV_ID=TESTENV\n');

function run(args: string[], env: Record<string, string> = {}) {
	const r = spawnSync('bash', [SCRIPT, ...args], {
		env: { ...process.env, ENV_FILE, ...env },
		encoding: 'utf8'
	});
	return { code: r.status, out: r.stdout, err: r.stderr };
}

/** The compact JSON line printed after "Request body:". */
const body = (out: string) => out.split('\n')[out.split('\n').indexOf('Request body:') + 1];

describe('send-server-event.sh --dry-run', () => {
	it('builds the same payload as the debug console', () => {
		const r = run(['--dry-run', '--device-id', 'd1', '--time', '1764700000']);
		expect(r.code).toBe(0);
		expect(body(r.out)).toBe(
			JSON.stringify(
				buildServerEvent({
					event: 'Attended',
					idField: '$device_id',
					id: 'd1',
					time: 1764700000,
					envId: 'TESTENV'
				})
			)
		);
		expect(r.out).toContain('curl -sS -X POST https://api.perfalytics.com/track');
	});

	it('puts the id in distinct_id with --use-distinct-id', () => {
		const p = JSON.parse(body(run(['--dry-run', '--device-id', 'd1', '--use-distinct-id']).out));
		expect(p.properties.distinct_id).toBe('d1');
		expect(p.properties).not.toHaveProperty('$device_id');
	});

	it('sends no id with --no-id', () => {
		const p = JSON.parse(body(run(['--dry-run', '--no-id']).out));
		expect(p.properties).not.toHaveProperty('$device_id');
		expect(p.properties).not.toHaveProperty('distinct_id');
	});

	it('defaults time to now in unix seconds', () => {
		const p = JSON.parse(body(run(['--dry-run', '--device-id', 'd1']).out));
		expect(Math.abs(p.properties.time - Date.now() / 1000)).toBeLessThan(5);
	});

	it('passes --consent JSON through, including single quotes', () => {
		const r = run(['--dry-run', '--device-id', 'd1', '--consent', `{"note":"O'Brien"}`]);
		expect(JSON.parse(body(r.out)).properties.$consent).toEqual({ note: "O'Brien" });
	});

	it('includes no consent fields unless --consent is passed', () => {
		const b = body(run(['--dry-run', '--device-id', 'd1']).out);
		expect(b).toMatch(/^\{"event"/);
		expect(b).not.toContain('consent');
	});

	it('rejects invalid --consent JSON', () => {
		const r = run(['--dry-run', '--device-id', 'd1', '--consent', 'not json']);
		expect(r.code).not.toBe(0);
		expect(r.err).toContain('--consent');
	});

	it('rejects a millisecond timestamp', () => {
		const r = run(['--dry-run', '--device-id', 'd1', '--time', '1764700000000']);
		expect(r.code).not.toBe(0);
		expect(r.err).toContain('unix seconds');
	});

	it('requires --device-id or --no-id', () => {
		const r = run(['--dry-run']);
		expect(r.code).not.toBe(0);
		expect(r.err).toContain('Usage');
	});

	it.each([
		['missing .env', join(dir, 'nope.env')],
		['empty env id', (() => (writeFileSync(join(dir, 'empty.env'), 'FRESHPAINT_ENV_ID=\n'), join(dir, 'empty.env')))()]
	])('fails clearly on %s', (_label, file) => {
		const r = run(['--dry-run', '--device-id', 'd1'], { ENV_FILE: file });
		expect(r.code).not.toBe(0);
		expect(r.err).toContain('.env.example');
	});
});

describe('send-server-event.sh real send', () => {
	let server: Server;
	let status = 200;
	let received = '';
	let url = '';

	beforeAll(async () => {
		server = createServer((req, res) => {
			let data = '';
			req.on('data', (c) => (data += c));
			req.on('end', () => {
				received = data;
				res.writeHead(status, { 'Content-Type': 'application/json' });
				res.end(status === 200 ? '{"ok":true}' : '{"error":"nope"}');
			});
		});
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
		url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/track`;
	});
	afterAll(() => server.close());

	function runAsync(args: string[]) {
		return new Promise<{ code: number | null; out: string }>((resolve) => {
			const p = spawn('bash', [SCRIPT, ...args], {
				env: { ...process.env, ENV_FILE, FRESHPAINT_TRACK_URL: url }
			});
			let out = '';
			p.stdout.on('data', (c) => (out += c));
			p.on('close', (code) => resolve({ code, out }));
		});
	}

	it('exits 0 on 2xx and sends the exact body', async () => {
		status = 200;
		const r = await runAsync(['--device-id', 'd1', '--time', '1764700000']);
		expect(r.code).toBe(0);
		expect(r.out).toContain('HTTP 200');
		expect(received).toBe(body(r.out));
	});

	it('exits 1 on non-2xx and prints the response', async () => {
		status = 500;
		const r = await runAsync(['--device-id', 'd1']);
		expect(r.code).toBe(1);
		expect(r.out).toContain('HTTP 500');
		expect(r.out).toContain('nope');
	});
});
