// Checks the *built* site (run via `npm run test:build`), so it proves what GitHub
// Pages will actually serve: GTM on every page, exactly once, from one source file.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = join(import.meta.dirname, '../..');
const BUILD = join(ROOT, 'build');

/** Prerendered pages that must exist. Later tasks extend this list. */
// trailingSlash 'always' → <route>/index.html, which GitHub Pages serves for both
// /route and /route/.
const EXPECTED_PAGES = [
	'index.html',
	'signup/index.html',
	'schedule/index.html',
	'debug/index.html'
];

/** Pages with a fake form: must exist, have no action, and never navigate anywhere. */
const FORM_PAGES = { 'signup/index.html': 'signup-form', 'schedule/index.html': 'schedule-form' };

function htmlFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true, recursive: true })
		.filter((d) => d.isFile() && d.name.endsWith('.html'))
		.map((d) => relative(dir, join(d.parentPath, d.name)));
}

// Accepts both of Google's GTM install formats:
//  - current (Oct 2026+): <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-…">
//  - legacy inline loader: (function(w,d,s,l,i){…})(window,document,'script','dataLayer','GTM-…')
const gtmHeadId = (html: string) =>
	html.match(/<script[^>]*src="https:\/\/www\.googletagmanager\.com\/gtm\.js\?id=(GTM-[A-Z0-9]+)"/)?.[1] ??
	html.match(/googletagmanager\.com\/gtm\.js[\s\S]*?\}\)\(window,document,'script','dataLayer','(GTM-[A-Z0-9]+)'\)/)?.[1];
const gtmNoscriptId = (html: string) =>
	html.match(/googletagmanager\.com\/ns\.html\?id=(GTM-[A-Z0-9]+)/)?.[1];

describe('built pages', () => {
	const pages = htmlFiles(BUILD);
	const read = (p: string) => readFileSync(join(BUILD, p), 'utf8');

	it('prerenders every expected page', () => {
		for (const p of EXPECTED_PAGES) expect(pages, p).toContain(p);
	});

	describe.each(pages)('%s', (page) => {
		const html = read(page);

		it('has the GTM head snippet as the first script', () => {
			const firstScript = html.slice(html.indexOf('<script'));
			expect(firstScript.slice(0, firstScript.indexOf('</script>'))).toContain(
				'googletagmanager.com/gtm.js'
			);
			expect(html.indexOf('<script')).toBeLessThan(html.indexOf('</head>'));
		});

		it('has a GTM container ID in the head snippet', () => {
			expect(gtmHeadId(html)).toBeDefined();
		});

		// Google's current snippet drops the <noscript> iframe; if it's kept, it must be
		// right after <body> and use the same container ID.
		it('places any GTM noscript iframe right after <body> with the same ID', () => {
			if (!gtmNoscriptId(html)) return expect(html).not.toContain('ns.html?id=');
			expect(html).toMatch(/<body[^>]*>\s*(?:<!--[\s\S]*?-->\s*)*<noscript><iframe src="https:\/\/www\.googletagmanager\.com\/ns\.html\?id=GTM-/);
			expect(gtmNoscriptId(html)).toBe(gtmHeadId(html));
		});

		it('has the robots noindex meta', () => {
			expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
		});

		it('never loads Freshpaint directly', () => {
			const scripts = html.match(/<script[\s\S]*?<\/script>/g) ?? [];
			for (const s of scripts) expect(s).not.toMatch(/perfalytics|freshpaint\.io/);
		});

		it('forces full page loads on links', () => {
			expect(html).toContain('data-sveltekit-reload');
		});
	});

	it.each(Object.entries(FORM_PAGES))('%s has a fake form #%s with no action', (page, id) => {
		const form = read(page).match(new RegExp(`<form[^>]*id="${id}"[^>]*>`))?.[0];
		expect(form).toBeDefined();
		expect(form).not.toMatch(/\saction=/);
	});

	it.each(Object.keys(FORM_PAGES))('%s form fields have no name, so a pre-hydration submit sends nothing', (page) => {
		const html = read(page);
		const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'));
		expect(form).toMatch(/<input/);
		expect(form).not.toMatch(/<(input|select|textarea)[^>]*\sname=/);
	});

	it('the debug page has the device, consent, curl and log panels', () => {
		const html = read('debug/index.html');
		for (const id of ['device-panel', 'consent-panel', 'curl-panel', 'log-panel']) {
			expect(html, id).toContain(`id="${id}"`);
		}
	});

	it('uses one container ID across all pages', () => {
		expect(new Set(pages.map((p) => gtmHeadId(read(p)))).size).toBe(1);
	});
});

describe('source', () => {
	it('keeps the GTM snippet in src/app.html only', () => {
		const out = execFileSync('grep', ['-rl', 'googletagmanager', 'src'], { cwd: ROOT })
			.toString()
			.trim()
			.split('\n');
		expect(out).toEqual(['src/app.html']);
	});

	it('does not depend on a Freshpaint npm package', () => {
		const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
		const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
		expect(deps.filter((d) => d.includes('freshpaint'))).toEqual([]);
	});

	it('uses an original favicon, not the scaffold Svelte logo', () => {
		const svg = readFileSync(join(ROOT, 'src/lib/assets/favicon.svg'), 'utf8');
		expect(svg.toLowerCase()).not.toContain('svelte');
	});

	it('CI runs the built-page checks and never cancels an in-flight deploy', () => {
		const wf = readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
		expect(wf).toContain('npm run test:build');
		expect(wf).toMatch(/cancel-in-progress: false/);
	});

	it('ignores .env and ships .env.example', () => {
		expect(readFileSync(join(ROOT, '.gitignore'), 'utf8')).toMatch(/^\.env$/m);
		expect(readFileSync(join(ROOT, '.env.example'), 'utf8')).toMatch(/^FRESHPAINT_ENV_ID=/m);
	});
});

describe('under a GitHub Pages sub-path', () => {
	let out = '';

	beforeAll(() => {
		out = mkdtempSync(join(tmpdir(), 'rocky-base-'));
		execFileSync('npx', ['vite', 'build'], {
			cwd: ROOT,
			env: { ...process.env, BASE_PATH: '/rocky-health', BUILD_DIR: out },
			stdio: 'ignore'
		});
	}, 120_000);

	it('every internal href/src resolves to a built file when served from /rocky-health/', () => {
		const pages = htmlFiles(out);
		let checked = 0;
		for (const p of pages) {
			const pageUrl = '/rocky-health/' + p.replace(/index\.html$/, '');
			const html = readFileSync(join(out, p), 'utf8');
			for (const [, u] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
				if (/^(https?:|mailto:|data:|#)/.test(u)) continue;
				const path = new URL(u, 'https://x.github.io' + pageUrl).pathname;
				expect(path, `${p}: ${u}`).toMatch(/^\/rocky-health\//);
				const file = path.slice('/rocky-health/'.length) + (path.endsWith('/') ? 'index.html' : '');
				expect(existsSync(join(out, file)), `${p}: ${u} → ${file}`).toBe(true);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(20);
	});

	it('serves every page at both /route and /route/ (route/index.html)', () => {
		for (const p of EXPECTED_PAGES) expect(existsSync(join(out, p)), p).toBe(true);
	});

	it('writes the base build into its own directory', () => {
		expect(existsSync(join(out, 'index.html'))).toBe(true);
	});
});
