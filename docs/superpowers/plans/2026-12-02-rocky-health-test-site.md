# Rocky Health Test Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A SvelteKit site for Rocky Health, a fictional clinic, prerendered to static files and hosted on GitHub Pages, plus a shell script. Together they exercise Freshpaint's server-side consent resolution: set consent in the browser, read the device ID, then send a matching server-side event with `curl`.

**Architecture:** SvelteKit with `adapter-static` prerenders every route to HTML. The GTM container snippet lives **only** in `src/app.html`, the shell every page is rendered from, so it's on every page by construction. A test over the build output confirms that. Freshpaint arrives only through GTM. Browser-only logic (SDK readers, payload/curl builders) lives in plain TS modules under `src/lib/` and is unit-tested with Vitest. Svelte components stay thin. Every link does a full page load (`data-sveltekit-reload`), so GTM and Freshpaint initialize on each page like a normal multi-page customer site. GitHub Actions builds and deploys to Pages.

**Tech Stack:** Svelte 5.59 (runes), SvelteKit 3.4, `@sveltejs/adapter-static` 4.0, Vite 8, Vitest 5, TypeScript. Scaffolded with `npx sv create` (sv 1.7). Bash + `curl` + `jq` for the script. Node 26.

**Spec:** `rocky-health-test-env.md` (repo root). Rocco has since changed it as follows: use Svelte (so there **is** a build step), the GTM snippet goes in one shared template with the real ID pasted in, and there's no "change consent" button because FPCM places its own.

## Global Constraints

- Fake data only. No backend, no real form submission. Forms fire Freshpaint events and show a confirmation. Field values are never sent anywhere.
- Every page has `<meta name="robots" content="noindex, nofollow">`. It goes in `src/app.html`.
- GTM: Google's standard snippet, verbatim, appears only in `src/app.html`. The `<script>` part goes as high in `<head>` as possible, and the `<noscript>` iframe goes immediately after `<body>`. Use the placeholder `GTM-XXXXXXX`, which Rocco replaces. The ID isn't stored or read anywhere else.
- Freshpaint is never loaded by the app. No `<script src>`, no npm SDK, no inline loader. The only loader is GTM.
- No consent UI, banner, storage, CMP, or "change consent" button. FPCM injects its own banner and preferences button. The site only reads and displays FPCM state.
- Config: `src/lib/config.ts` (`FRESHPAINT_ENV_ID`, `FRESHPAINT_TRACK_URL`) for the site, committed because they're config, not secrets. `.env` for the script. Commit `.env.example`, never `.env`.
- Anything about Freshpaint's API that isn't verified gets marked `TODO(verify)` with a one-line note on its source.
- **Don't commit or push until Rocco has reviewed the code.** The "Checkpoint" steps stage files only.
- Original branding only: a text/SVG "Rocky Health" logo, no imitation of real health brands.
- SvelteKit 3 is newer than some reference material. Where this plan names a SvelteKit API (`$app/paths`, `app.html` placeholders, `prerender`), follow what `sv create` generates and the installed version's docs if they differ.

### Freshpaint assumptions (all `TODO(verify)`)

| Assumption | Value used | Source |
|---|---|---|
| Server-side track endpoint | `https://api.perfalytics.com/track`, `POST`, JSON | Freshpaint HTTP API docs |
| Payload shape | `{"event": <name>, "properties": {"token": <envId>, "time": <unix s>, "$device_id"\|"distinct_id": <id>, ["$consent": <json>]}}` | Spec + Mixpanel-derived convention; a third-party OpenAPI spec says `properties.token` |
| `time` unit | Unix **seconds** | Spec (`--time <unix-seconds>`) |
| Device ID read | 1. `freshpaint.get_property('$device_id')` → 2. `freshpaint.get_distinct_id()` with `$device:` prefix stripped → 3. a cookie/localStorage entry whose key contains `freshpaint`, parsed as JSON, field `$device_id` | Mixpanel-derived SDK conventions |
| Consent read | `freshpaint.get_property('$consent')` → `null` (show "not readable") | Guess, needs verification against FPCM |

## Review Focus

1. **Freshpaint never loads** (placeholder GTM ID, ad blocker, tag not published). The footer and debug page should say "Freshpaint not loaded after 10s", not stay blank or throw. Pinned in Task 2 (`waitForFreshpaint` resolves `null`) and Task 3 (footer state).
2. **Site served under a sub-path** (`https://<user>.github.io/<repo>/`). Links, CSS, and JS must resolve there, not 404 at the domain root. Pinned in Task 3 (build with `BASE_PATH=/rocky-health`, then assert asset and link URLs are prefixed).
3. **Consent JSON containing single quotes or spaces** in `--consent` or the debug override. The generated command must still paste and run in zsh. Pinned in Task 1 (`shellQuote`) and Task 5 (dry-run round-trip).
4. **Timestamp entered in milliseconds** (13 digits). Reject it with a clear message. Pinned in Task 1 (`parseUnixSeconds`) and Task 5.
5. **Missing `.env` or empty `FRESHPAINT_ENV_ID`.** The script exits non-zero with a message naming `.env.example` and sends nothing. Pinned in Task 5.

---

### Task 0: Scaffold SvelteKit

**Files:** generated by `sv create`. Then modify `svelte.config.js`, `.gitignore`, and `package.json`. Create `static/.nojekyll` and `src/routes/+layout.ts`.

- [ ] **Step 1:** Run `npx sv create .` in the repo with these choices: minimal template, TypeScript, Vitest add-on, no other add-ons, npm. Keep the existing `.gitignore` and `.env.example` entries (`.env` must stay ignored, and `build/` and `.svelte-kit/` should be added).
- [ ] **Step 2:** `npm i -D @sveltejs/adapter-static`. In `svelte.config.js`, use `adapter-static` with `pages: 'build'`, `assets: 'build'`, `fallback: undefined`, and `strict: true`, and set `paths.base = process.env.BASE_PATH ?? ''`.
- [ ] **Step 3:** `src/routes/+layout.ts`: `export const prerender = true;`. Create an empty `static/.nojekyll` so GitHub Pages serves `_app/`.
- [ ] **Step 4:** Add scripts to `package.json`: `"test": "vitest run"`, and `"test:build": "npm run build && vitest run tests/build"`.
- [ ] **Step 5: Verify:** `npm run build` writes `build/index.html`, and `npm run check` passes.
- [ ] **Step 6: Checkpoint:** `git add -A` (`.env` must not appear in `git status`).

### Task 1: Payload and command builders (`src/lib/builders.ts`)

**Files:**
- Create: `src/lib/builders.ts`
- Test: `src/lib/builders.test.ts`

**Interfaces (Produces):**
- `shellQuote(s: string): string`: POSIX single-quote quoting (`'` → `'\''`).
- `parseUnixSeconds(input: string | number): number`: throws `Error('timestamp must be unix seconds (10 digits)')` for anything that isn't a positive integer of 9–10 digits.
- `type IdField = '$device_id' | 'distinct_id' | null`
- `buildServerEvent(o: {event: string; idField: IdField; id: string | null; time: number; envId: string; consent?: Record<string, unknown> | null}): {event: string; properties: Record<string, unknown>}`. Property key order is `token, time, <id>, $consent`. The id key is omitted when `idField` is null. `$consent` is omitted unless provided.
- `buildCurlCommand(payload: object, url: string): string`: `curl -sS -X POST <url> -H 'Content-Type: application/json' --data <shellQuote(JSON.stringify(payload))>`
- `buildScriptCommand(o: {event: string; id: string | null; useDistinctId: boolean; time: number; consent?: object | null}): string`: `./scripts/send-server-event.sh --event '<e>' --device-id '<id>' [--use-distinct-id] --time <t> [--consent '<json>']`. When `id` is null, it uses `--no-id` in place of `--device-id`.
- `defaultCurlInputs(now = Date.now()): {event: 'Attended'; idField: '$device_id'; time: number; consent: ''}`, where `time = Math.floor(now / 1000)`.

- [ ] **Step 1: Write failing tests:**
  - `shellQuote("a'b") === "'a'\\''b'"`
  - `parseUnixSeconds('1764700000') === 1764700000`. These throw: `'1764700000000'`, `'abc'`, `'-5'`, `''`.
  - `buildServerEvent({event:'Attended', idField:'$device_id', id:'d1', time:1764700000, envId:'E'})` → `JSON.stringify` equals `'{"event":"Attended","properties":{"token":"E","time":1764700000,"$device_id":"d1"}}'`.
  - `idField:'distinct_id'` uses the `distinct_id` key only. `idField:null` gives neither id key. `consent:{marketing:false}` adds `$consent`.
  - `buildCurlCommand`: the `--data` argument, unquoted through `bash -c` (`child_process.execFileSync('bash', ['-c', 'printf %s ' + quoted])`), `JSON.parse`s back to the payload when consent contains `O'Brien` (Review Focus 3).
  - `buildScriptCommand({event:'Attended', id:'d1', useDistinctId:true, time:1764700000})` equals `"./scripts/send-server-event.sh --event 'Attended' --device-id 'd1' --use-distinct-id --time 1764700000"`. With `id:null`, it contains `--no-id`.
  - `defaultCurlInputs(1764700000123).time === 1764700000`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** in `src/lib/builders.ts`. These are pure functions with no browser globals.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Checkpoint:** stage both files.

### Task 2: Freshpaint readers and event log (`src/lib/freshpaint.ts`, `src/lib/eventLog.svelte.ts`)

**Files:**
- Create: `src/lib/freshpaint.ts`, `src/lib/eventLog.svelte.ts`
- Test: `src/lib/freshpaint.test.ts`

**Interfaces (Produces):** every reader takes its dependencies as parameters, so tests pass fakes and callers pass `window`. Every reader catches SDK exceptions and treats them as "not available". These are only called from `onMount`/`$effect`, never during prerender.
- `type FpLike = { get_property?(k: string): unknown; get_distinct_id?(): string; track?(n: string, p?: object): void }`
- `getDeviceId(fp: FpLike | undefined, store: {cookie: string; localStorage?: Pick<Storage, 'length' | 'key' | 'getItem'>}): string | null`: tries the three fallbacks in the assumptions table, in order. Has a `TODO(verify)` comment block saying how each one was found.
- `getDistinctId(fp: FpLike | undefined): string | null`
- `getConsentState(fp: FpLike | undefined): Record<string, unknown> | null`: `TODO(verify)`.
- `waitForFreshpaint(win: {freshpaint?: FpLike}, store: () => {cookie: string; localStorage?: …}, opts?: {timeoutMs?: number; intervalMs?: number}): Promise<FpLike | null>`. Defaults are 10000 and 250. It resolves once `win.freshpaint` exists and `getDeviceId` is non-null, resolves `null` on timeout, and never rejects.
- `eventLog`: a module-level `$state` array of `{name: string; props: object; at: Date; sent: boolean}`.
- `fireEvent(name: string, props: object, fp: FpLike | undefined): LogEntry`: calls `fp.track(name, props)` when available, pushes the entry onto `eventLog`, and returns it. `sent` is `false` if `track` is missing or throws.

- [ ] **Step 1: Write failing tests** with fakes:
  - `get_property('$device_id')` returns `'dev-1'` → `'dev-1'`.
  - `get_property` undefined and `get_distinct_id()` returns `'$device:dev-2'` → `'dev-2'`.
  - `fp` undefined with cookie `'x=1; fp_E_freshpaint=' + encodeURIComponent(JSON.stringify({$device_id:'dev-3'}))` → `'dev-3'`. The same works through a fake `localStorage` with a matching key.
  - `get_property` throws → falls through without throwing. Nothing available → `null`.
  - `waitForFreshpaint({}, …, {timeoutMs:300, intervalMs:50})` resolves `null` in under 500 ms (Review Focus 1). With `freshpaint` assigned after 100 ms (and returning a device ID), it resolves to that object.
  - `fireEvent('Sign Up', {}, undefined).sent === false`. With a fake `track`, it's called once with `('Sign Up', {})`, `sent === true`, and `eventLog` length increases by 1.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Checkpoint.**

### Task 3: App shell: `app.html` (GTM), layout, nav, footer, home page, build-output test

**Files:**
- Modify: `src/app.html`
- Create: `src/routes/+layout.svelte`, `src/lib/components/Logo.svelte`, `src/lib/components/FpFooter.svelte`, `src/lib/styles.css`, `src/lib/config.ts`, `src/routes/+page.svelte`
- Test: `tests/build/pages.test.ts`

**Interfaces:**
- `src/lib/config.ts`: `export const FRESHPAINT_ENV_ID = ''; export const FRESHPAINT_TRACK_URL = 'https://api.perfalytics.com/track'; // TODO(verify)`
- `src/app.html`, in this order:
  1. `<head>` starts with the charset meta.
  2. Then the GTM head snippet, verbatim, with `GTM-XXXXXXX`.
  3. Then the robots meta, viewport, and `%sveltekit.head%`.
  4. `<body>` opens and is immediately followed by the GTM `<noscript>` iframe.
  5. Then `<div style="display: contents" data-sveltekit-reload>%sveltekit.body%</div>`, so every link does a full page load.

  Add a comment above the snippet: "Replace GTM-XXXXXXX in both places with your container ID."
- `+layout.svelte`: imports `styles.css` and renders the header (`Logo`, nav: Home, Sign Up, Book a Visit, Debug), then `{@render children()}`, then `<FpFooter />`. Nav hrefs are built with SvelteKit's base-path helper from `$app/paths`, so they work under `BASE_PATH` (Review Focus 2).
- `FpFooter.svelte`: a fixed bar showing "Device ID: …", "Consent: …" (or "not readable"), and a link to Debug. In `onMount` it shows "Loading Freshpaint…", then calls `waitForFreshpaint(window, …)`, then shows either the values or "Freshpaint not loaded after 10s". It polls `getConsentState` every 2 s so consent changes appear without a reload, and clears the interval on destroy.
- Home (`+page.svelte`): hero headline, "Get started" CTA linking to Sign Up, three fake service cards. No banner markup, because FPCM injects its own.

- [ ] **Step 1: Write failing build-output tests** (`tests/build/pages.test.ts`). They read every `build/**/*.html` and require that `index.html`, `signup`, `schedule`, and `debug` pages exist. Until Tasks 4 and 6 exist, keep the expected list as a constant that later tasks extend. For every page, check:
  - The GTM head script (`googletagmanager.com/gtm.js`) appears before any other `<script>`, the `<noscript>` with `googletagmanager.com/ns.html?id=` is the first child of `<body>`, and both IDs match `/GTM-[A-Z0-9]+/` and are equal.
  - The exact robots meta is present.
  - No `<script>` `src` or inline body contains `perfalytics` or `freshpaint.io`, and `node_modules` contains no Freshpaint package.
  - `data-sveltekit-reload` is present.
  - Source check: `grep -r "googletagmanager" src` matches only `src/app.html` (the snippet lives in one place).
  - `.gitignore` contains `.env`, and `.env.example` contains `FRESHPAINT_ENV_ID=`.
  - Base path (Review Focus 2): a second `describe` runs `BASE_PATH=/rocky-health npm run build` into a temp dir (or reuses the build when `process.env.BASE_PATH` is set). Every `href`/`src` starting with `/` begins with `/rocky-health/`.
- [ ] **Step 2: Run** `npm run test:build`. Expected: FAIL.
- [ ] **Step 3: Build** `app.html`, `config.ts`, `styles.css` (a calm clinic palette as CSS custom properties, a fixed footer, and a nav that works on mobile), `Logo`, `FpFooter`, the layout, and Home.
- [ ] **Step 4: Run** `npm test && npm run test:build`. Expected: PASS for the pages that exist. Run `npm run dev` and open the site. The footer should show "Freshpaint not loaded after 10s" (placeholder GTM), and View Source should show the GTM snippet in head and body.
- [ ] **Step 5: Checkpoint.**

### Task 4: Sign Up and Book a Visit

**Files:**
- Create: `src/lib/components/FakeForm.svelte`, `src/routes/signup/+page.svelte`, `src/routes/schedule/+page.svelte`
- Modify: `tests/build/pages.test.ts` (expected pages)

**Interfaces:**
- `FakeForm.svelte` props: `{id: string; eventName: string; children: Snippet}`. On submit it calls `preventDefault()`, then `fireEvent(eventName, {form: id}, window.freshpaint)` with **no field values**. Then it resets the form and shows "Thanks! (Test site: nothing was submitted.)". It renders `<form>` with no `action`.
- Sign Up uses `id="signup-form"` and fires `"Sign Up"`. Fields: name, email, password, terms checkbox, `autocomplete="off"`, placeholders like "Jane Example".
- Book a Visit uses `id="schedule-form"` and fires `"Scheduled"`. Fields: visit type select, date, time, plus a note that this is the optional client-side comparison event.

- [ ] **Step 1: Extend the build tests:** the `signup` and `schedule` pages exist and contain a `<form>` with no `action` attribute.
- [ ] **Step 2: Run** `npm run test:build`. Expected: FAIL.
- [ ] **Step 3: Build** `FakeForm` and both pages.
- [ ] **Step 4: Run** the tests. Expected: PASS. In `npm run dev`, submitting each form shows the confirmation, doesn't navigate, and returns `sent: false` while Freshpaint isn't loaded. The event log is in memory, and every link does a full page load, so the Debug log only shows events fired on the Debug page. That matches the spec ("events this page fired"). Check form events in Freshpaint's Event Verification instead.
- [ ] **Step 5: Checkpoint.**

### Task 5: `scripts/send-server-event.sh`

**Files:**
- Create: `scripts/send-server-event.sh` (chmod +x)
- Test: `tests/send-server-event.test.ts`

**Interfaces:**
- CLI: `--event <name>` (default `Attended`), `--device-id <id>` | `--no-id` (exactly one is required; `--no-id` is for matrix case 8), `--use-distinct-id`, `--time <unix-seconds>` (default `date +%s`), `--consent '<json>'`, `--dry-run`.
- Env: reads `${ENV_FILE:-<repo>/.env}`. `FRESHPAINT_ENV_ID` is required. `FRESHPAINT_TRACK_URL` defaults to `https://api.perfalytics.com/track` (`TODO(verify)`).
- Output: prints `Request body:` plus the compact JSON. With `--dry-run`, prints the curl command and exits 0. Otherwise it prints `HTTP <code>` and the response body, and exits 1 on non-2xx.
- The body is built with `jq -cn` and must equal `JSON.stringify(buildServerEvent(...))` from Task 1.

- [ ] **Step 1: Write failing tests** (spawn the script, with `ENV_FILE` pointing at a temp file containing `FRESHPAINT_ENV_ID=TESTENV`):
  - `--dry-run --device-id d1 --time 1764700000` → exit 0, and the body equals `JSON.stringify(buildServerEvent({event:'Attended', idField:'$device_id', id:'d1', time:1764700000, envId:'TESTENV'}))` (cross-check with the site).
  - `--use-distinct-id` → uses the `distinct_id` key. `--no-id` → neither id key.
  - `--consent "{\"note\":\"O'Brien\"}"` → `$consent.note === "O'Brien"` (Review Focus 3). `--consent 'not json'` → exit ≠ 0, stderr mentions `--consent`.
  - Without `--consent`, the body doesn't contain `consent`.
  - `--time 1764700000000` → exit ≠ 0, stderr mentions `unix seconds` (Review Focus 4).
  - `ENV_FILE=/nonexistent` and an empty `FRESHPAINT_ENV_ID=` → exit ≠ 0, stderr mentions `.env.example` (Review Focus 5).
  - Neither `--device-id` nor `--no-id` → exit ≠ 0 and prints usage.
  - Real send to a local `http.createServer` on `127.0.0.1` (`FRESHPAINT_TRACK_URL` override). A 500 response gives exit 1 and stdout contains `HTTP 500`. A 200 response gives exit 0, and the server received the exact body. Use async `spawn` so the server isn't blocked.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** with `set -euo pipefail`. Load `.env` with `set -a; . "$ENV_FILE"; set +a`, validate `--consent` with `jq -e .`, and use `curl -sS -o <tmp> -w '%{http_code}'`. Add a `TODO(verify)` header comment covering endpoint, token field, and time unit.
- [ ] **Step 4: Run** `npm test` and `bash -n scripts/send-server-event.sh`, plus `shellcheck` if it's installed. Expected: PASS.
- [ ] **Step 5: Checkpoint.**

### Task 6: Debug console (`src/routes/debug/+page.svelte`)

**Files:**
- Create: `src/routes/debug/+page.svelte`, `src/lib/components/CopyButton.svelte`
- Modify: `tests/build/pages.test.ts` (expected pages and panel ids)

**Interfaces:**
- Consumes: everything from Tasks 1 and 2, plus `config.ts`.
- `CopyButton.svelte` props: `{text: string}`. Uses `navigator.clipboard.writeText`. If that's missing or rejects, it selects the adjacent text and shows "Press ⌘C".
- Sections:
  - `#device-panel`: device ID and distinct ID, each with a `CopyButton`. Shows "Waiting for Freshpaint…", then either the values or "not loaded after 10s — check the GTM container ID in src/app.html and that the Freshpaint tag is published".
  - `#consent-panel`: read-only JSON of `getConsentState()`, refreshed every 2 s, or "not readable from SDK". A note says to change consent with Freshpaint's on-page button, or reset it by clearing site data or using a new browser profile.
  - `#curl-panel`: inputs for event name, ID-field radio (`$device_id`/`distinct_id`/none), device ID (prefilled from the device panel and editable, for matrix cases 4 and 5), timestamp with "Now" and "−10 min" buttons (±600), and an optional `$consent` JSON textarea. A `$derived` value builds the payload, which renders as two `<pre>` blocks (curl and script) with copy buttons. An invalid timestamp or consent JSON shows an inline error in place of the commands. An empty `FRESHPAINT_ENV_ID` shows the warning "Set FRESHPAINT_ENV_ID in src/lib/config.ts".
  - `#log-panel`: an `<ol>` over `eventLog`, formatted as `HH:MM:SS name — sent/not sent`.

- [ ] **Step 1: Extend the build tests:** the `debug` page exists and contains the four panel ids.
- [ ] **Step 2: Run** `npm run test:build`. Expected: FAIL.
- [ ] **Step 3: Build** the page and `CopyButton`.
- [ ] **Step 4: Run** `npm test && npm run test:build`. Expected: PASS. Manual check in `npm run dev`:
  - "−10 min" subtracts exactly 600.
  - With `O'Brien` in the consent override, the copied command runs under zsh.
  - With clipboard blocked, Copy falls back to selecting the text.
- [ ] **Step 5: Checkpoint.**

### Task 7: Deploy workflow, test matrix, README

**Files:**
- Create: `.github/workflows/deploy.yml`, `scripts/test-matrix.md`, `README.md`

- [ ] **Step 1: `deploy.yml`:** runs on push to `main` and `workflow_dispatch`, with permissions `pages: write`, `id-token: write`, `contents: read`. Steps: checkout → `actions/setup-node` (Node 22 LTS or newer, with npm cache) → `npm ci` → `npm test` → `BASE_PATH=/${{ github.event.repository.name }} npm run build` → `actions/upload-pages-artifact` (path `build`) → `actions/deploy-pages`. Use the current major versions of those actions.
- [ ] **Step 2: `scripts/test-matrix.md`:** a table with columns `# | Case | Steps | Expected | Actual | Pass/Fail`, covering the 8 spec cases. Steps give exact invocations, for example case 4 `--device-id "$(uuidgen | tr A-Z a-z)"`, case 5 `--device-id app-user-48213 --use-distinct-id`, case 6 `--time <timestamp captured before opt-out>`, case 8 `--no-id`. Note at the top: wait at least 5 minutes, then check Event Verification.
- [ ] **Step 3: `README.md`:**
  - What the site is for and the stack.
  - Local dev: `npm install`, `npm run dev`, `npm test`, `npm run test:build`.
  - Config: the GTM ID goes in `src/app.html` only (two places in that file). The Freshpaint env ID goes in `src/lib/config.ts`. `.env` is created from `.env.example`.
  - Manual setup:
    1. Create the GitHub repo and set Pages **Source: GitHub Actions**. This differs from the original spec's "deploy from main/root" because the site is now built.
    2. In GTM, add the Freshpaint tag firing on All Pages, then publish.
    3. In the Freshpaint test environment, configure FPCM.
    4. Ask Evan Casey to enable the "Server-side consent" flag.
    5. Add a destination gated on the marketing consent category.
  - GTM verification: open GTM Preview / Tag Assistant against the Pages URL, visit all 4 pages, and confirm the container loads and the Freshpaint tag fires on each.
  - How to run each matrix case.
  - A "TODO(verify) list" (`grep -rn 'TODO(verify)' src scripts`).
- [ ] **Step 4: Verify:** `npm test && npm run test:build` passes. `grep -rn 'TODO(verify)' src scripts` covers every row of the assumptions table. `npx --yes action-validator .github/workflows/deploy.yml` passes if it's available; otherwise do a YAML lint.
- [ ] **Step 5: Checkpoint**, then **stop for Rocco's review.** Commit only after approval.

### Task 8: Deploy and acceptance (after review; Rocco does the manual setup)

- [ ] Rocco: replace `GTM-XXXXXXX` in `src/app.html`, create the repo, set Pages to GitHub Actions, then commit and push to `main`. The workflow deploys the site.
- [ ] Acceptance (spec "Done when"):
  - Tag Assistant shows GTM and Freshpaint on all 4 pages.
  - `/debug/` shows a device ID.
  - Changing consent with FPCM's button updates the consent panel within 2 s.
  - `./scripts/send-server-event.sh --dry-run --device-id <id>` prints a valid command, and a real send returns 2xx.
- [ ] Run matrix cases 1–8, fill in Actual and Pass/Fail, and resolve each `TODO(verify)`.
