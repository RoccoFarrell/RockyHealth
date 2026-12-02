# Rocky Health: Freshpaint server-side consent test site

Rocky Health is a **fictional** clinic site used to test Freshpaint's **server-side consent
resolution**:

1. A visitor makes a consent choice in the browser with the Freshpaint Consent Manager (FPCM).
2. Later, a server-side event is sent for the same **Freshpaint device ID** with a timestamp
   (`scripts/send-server-event.sh`).
3. Freshpaint looks up the consent in effect at that timestamp. It attaches `$consent` and
   `$consent_categories` and sets `$consent_processed`, or drops the event if it finds no consent
   for that device.

All data is fake. Forms only fire Freshpaint events, and nothing is submitted anywhere.

**Stack:** SvelteKit 3 + Svelte 5, prerendered to static HTML with `adapter-static`, deployed to
GitHub Pages by GitHub Actions. Freshpaint loads only through GTM, the same way customers deploy it.

## Where things live

| What | Where |
|---|---|
| **GTM container snippet** | `src/app.html`, the only place. Every page is rendered from this file. Uses Google's current GTM install snippet; paste the one GTM gives you here. |
| Freshpaint env ID (site) | `src/lib/config.ts` → `FRESHPAINT_ENV_ID` |
| Freshpaint env ID (script) | `.env` → copy `.env.example` to `.env` and fill in `FRESHPAINT_ENV_ID` (`.env` is gitignored) |
| Device ID / consent readers | `src/lib/freshpaint.ts` |
| curl / payload builders | `src/lib/builders.ts` (the script builds the identical payload) |
| Pages | `src/routes/` (Home, Sign Up, Book a Visit, Debug) |

## Local development

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (builders, SDK readers, send-server-event.sh)
npm run test:build   # builds the site, then checks every built page
```

`npm run test:build` checks each prerendered page for:

- the GTM head snippet as the first script
- any `<noscript>` iframe (optional in Google's current snippet) right after `<body>`
- the same container ID everywhere
- the robots `noindex` meta
- no direct Freshpaint loading

It also checks that the snippet exists only in `src/app.html`, and that links work under a
GitHub Pages sub-path.

Locally, with the placeholder GTM ID, the footer shows "Freshpaint not loaded after 10s". That's expected.

## Manual setup

1. **GitHub:** create the repo and push `main`. Under **Settings → Pages**, set
   **Source: GitHub Actions**. (The site has a build step, so "deploy from branch" won't work.)
   `.github/workflows/deploy.yml` runs the tests, builds with `BASE_PATH=/<repo name>`, and deploys.
2. **GTM:** create or choose your container and paste its install snippet into `src/app.html`. Add
   Freshpaint's tag (Freshpaint's GTM template, or its snippet as a Custom HTML tag) firing on
   **All Pages**, then publish.
3. **Freshpaint:** use a **test** environment. Put its env ID in `src/lib/config.ts` and `.env`.
   Turn on and configure the **Freshpaint Consent Manager (FPCM)** in that environment. Nothing
   else needs deploying, because the banner and consent button come with the SDK that GTM loads.
   Without a consent manager, consent resolution doesn't run and events pass straight through.
4. Ask **Evan Casey** to enable the **"Server-side consent"** feature flag on that test environment.
5. Add one **test destination gated on the marketing consent category**, so allowed and blocked
   sends are visible.

### Verify GTM on every page

Open GTM **Preview** (Tag Assistant) against the GitHub Pages URL. Visit Home, Sign Up, Book a
Visit and Debug, and confirm on each that the container loads and the Freshpaint tag fires. Then
open **Debug**, which should show a device ID within about 10s.

## Sending a server-side event

```bash
cp .env.example .env    # then set FRESHPAINT_ENV_ID
./scripts/send-server-event.sh --event Attended --device-id <id> [--use-distinct-id] \
    [--time <unix-seconds>] [--consent '<json>'] [--dry-run]
./scripts/send-server-event.sh --event Attended --no-id     # send with no ID (test case 8)
```

- Sends `$device_id` by default. `--use-distinct-id` puts the ID in `distinct_id` instead.
- Sends **no** consent fields unless `--consent` is passed.
- Prints the request body and the HTTP response, and exits non-zero on a non-2xx response.
- `--dry-run` prints the curl command without sending.
- Needs `jq` and `curl`.

The **Debug** page builds the same command, already filled in with this browser's device ID.

## Running the test cases

See [`scripts/test-matrix.md`](scripts/test-matrix.md) for the 8 cases, their exact commands, and
a results table. Events that need a consent lookup are held **at least 5 minutes**, so check
Event Verification after waiting.

## TODO(verify) list

Every Freshpaint-specific assumption is marked in the code. To list them:

```bash
grep -rn 'TODO(verify)' src scripts
```

Consent is no longer a guess: it's read with the SDK's public `get_consent()` and
`get_consent_categories()`, confirmed by reading the SDK source. The remaining items are:

- the track endpoint (`https://api.perfalytics.com/track`)
- the payload shape (env ID in `properties.token`, `time` in unix seconds)
- how the device ID is read: `get_property('$device_id')`, then a `$device:`-prefixed
  `get_distinct_id()`, then the SDK's cookie or localStorage
