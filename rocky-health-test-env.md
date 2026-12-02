# Build: Rocky Health test site for Freshpaint server-side consent resolution

## Goal

Build a small static test site, **Rocky Health**, a fictional healthcare brand, and host it on GitHub Pages. GTM loads Freshpaint on the site. It's used to test Freshpaint's new **server-side consent resolution**:

- A visitor makes a consent choice in the browser through the consent manager.
- Later, a server-side event is sent for the same visitor with the same **Freshpaint device ID** and a timestamp. For this test it's sent with `curl` from my laptop.
- Freshpaint looks up the consent that was in effect at that timestamp. It attaches `$consent` and `$consent_categories` and sets `$consent_processed`. If it finds no consent decision for the device ID, it drops the event.

The site has to make it easy to (1) set or change consent, (2) see the current device ID, and (3) get a ready-to-run `curl` command for a server-side event with that device ID.

## Constraints

- **Fake data only.** No real patient data, no real form submissions and no backend. Forms only fire Freshpaint events and show a confirmation message.
- Plain static HTML, CSS and JS with no build step, so GitHub Pages serves it as-is.
- Add `<meta name="robots" content="noindex, nofollow">` to every page. The site is public but shouldn't get indexed.
- **Don't hardcode Freshpaint into the page.** Freshpaint must load only through GTM, the same way customers deploy it. The page contains only the GTM container snippet.
- **Don't build any consent functionality.** Consent comes from Freshpaint's own consent manager (FPCM). It's configured in the Freshpaint app and shows its banner automatically once the Freshpaint SDK loads through GTM. Don't add a cookie banner, consent UI, consent storage or a third-party CMP. The site only reads and displays what FPCM has already recorded.
- No secrets in the repo. The GTM container ID and Freshpaint environment ID are configuration, not secrets. Still, keep them in one place (`config.js` for the site, `.env` for scripts) and commit `.env.example` instead of `.env`.
- Mark anything about Freshpaint's API that you can't verify from public docs as `TODO(verify)`. Don't guess.

## Repo layout

```
rocky-health/
├── index.html          # Home: hero, "Get started" CTA, consent banner area
├── signup.html         # Sign Up form (fake) → fires "Sign Up"
├── schedule.html       # Book a visit (fake) → fires "Scheduled" client-side (optional, for comparison)
├── debug.html          # Test console (see below)
├── assets/
│   ├── styles.css
│   ├── config.js       # GTM_CONTAINER_ID, FRESHPAINT_ENV_ID
│   └── app.js          # shared helpers: getDeviceId(), event firing, curl builder
├── scripts/
│   ├── send-server-event.sh
│   └── test-matrix.md  # the manual test cases below, with a results table
├── .env.example        # FRESHPAINT_ENV_ID=
├── .gitignore          # .env
└── README.md           # setup + how to run tests
```

## Pages

### All pages
- GTM snippet in `<head>` and `<noscript>` iframe after `<body>`, using `GTM_CONTAINER_ID` from `config.js`. Use the placeholder `GTM-XXXXXXX` until I fill it in.
- A simple, believable clinic look (nav: Home, Sign Up, Book a Visit, Debug). An original Rocky Health logo in text or simple SVG. Don't imitate any real health brand.
- A small fixed footer bar with the **current Freshpaint device ID**, the **current consent state** (if readable) and a link to `debug.html`.

### `debug.html` — test console
- **Device ID panel:** shows the Freshpaint device ID and distinct ID with copy buttons. Poll for up to about 10s after load, because Freshpaint arrives asynchronously through GTM.
- **Consent panel:** read-only display of the current consent categories recorded by FPCM, if the SDK exposes them. If FPCM provides a supported way to reopen its preferences, add a "Change consent" button that calls it (`TODO(verify)`). Otherwise, note that consent can be reset by clearing site data or using a new browser profile.
- **curl builder:** inputs for event name (default `Attended`), the ID field to use (`$device_id` or `distinct_id`), timestamp (default: now; with a "-10 min" button to test resolving at an earlier time), and an optional `$consent` override. It outputs a ready-to-copy `curl` command and the equivalent `./scripts/send-server-event.sh ...` call.
- **Log:** a list of events this page fired, with timestamps.

### Getting the device ID
Freshpaint's JS SDK is Mixpanel-derived. Work out the correct, supported way to read the device ID and distinct ID from the loaded `freshpaint` object. Check the SDK's public methods, the cookie or localStorage it writes, and Freshpaint's docs. Put it behind `getDeviceId()` / `getDistinctId()` in `app.js`, and mark the approach `TODO(verify)` with a short note on how you found it. If more than one approach exists, use the first one that works and fall back to the next.

## Server-side event script

`scripts/send-server-event.sh`:

```
./scripts/send-server-event.sh --event Attended --device-id <id> [--use-distinct-id] [--time <unix-seconds>] [--consent '<json>']
```

- Reads `FRESHPAINT_ENV_ID` from `.env`.
- POSTs one event to Freshpaint's server-side track API. Look up the current endpoint and payload shape in Freshpaint's public docs and mark it `TODO(verify)`. Expected shape: event name, plus properties with the env ID/token, `distinct_id` and/or `$device_id`, and `time`.
- Sends `$device_id` by default. With `--use-distinct-id`, it puts the device ID in `distinct_id` instead.
- Includes **no** consent fields unless `--consent` is passed.
- Prints the request body and the HTTP response, and exits non-zero on non-2xx.
- Accepts `--dry-run` to print the curl command without sending.

## Manual setup (put these in README.md, I'll do them myself)

1. Create the GitHub repo and enable Pages (deploy from `main`, root).
2. **GTM:** create or choose my container, put its ID in `config.js`, and add Freshpaint's tag (Freshpaint's GTM template or its snippet as a Custom HTML tag) firing on All Pages. Publish.
3. **Freshpaint:** use a *test* environment and put its env ID in `config.js` and `.env`. Turn on and configure the Freshpaint Consent Manager (FPCM) in that environment. Nothing else needs deploying: the banner comes with the Freshpaint SDK that GTM already loads. Without a consent manager, consent resolution doesn't run and events just pass through.
4. Ask Evan Casey to enable the **"Server-side consent"** feature flag on that test environment.
5. Add one test destination gated on the marketing consent category, so allowed versus blocked sends are visible.

## Test matrix (`scripts/test-matrix.md`)

Use a table with these columns: case, steps, expected result, actual result, pass/fail. Note: each event needing a lookup is held at least **5 minutes** before processing, so check Event Verification after a wait.

| # | Case | Steps | Expected |
|---|------|-------|----------|
| 1 | Opted in | Accept all in browser → send `Attended` with that `$device_id` | `$consent_processed` set, consent shows opted in, destination receives it |
| 2 | Opted out | New browser profile, reject marketing → send with that device ID | `$consent_processed` set, marketing denied, destination does **not** receive it |
| 3 | ID in `distinct_id` | Repeat 1 with `--use-distinct-id` | Same as 1 |
| 4 | Unknown ID | Send with a random UUID | Event dropped (not processed) |
| 5 | App user ID (Lin Health case) | Send with a made-up app user ID as `distinct_id` | Event dropped, since the ID doesn't match a device ID |
| 6 | Consent changed over time | Opt in, wait, opt out → send with `--time` set before the opt-out | Resolves to **opted in** (consent as of the timestamp) |
| 7 | Customer sends consent | Send with `--consent` set explicitly | Freshpaint trusts the provided `$consent`; no lookup |
| 8 | No ID at all | Send without device ID | Dropped (confirm actual behavior) |

## Done when

- The site loads on GitHub Pages, GTM fires, and Freshpaint loads through GTM. The debug page shows a device ID.
- Changing consent on the site is reflected in the debug panel.
- `send-server-event.sh --dry-run` prints a valid command. A real send returns 2xx.
- README covers setup, config and how to run each test case.
- Every Freshpaint-specific assumption is marked `TODO(verify)`. Don't commit or push until I've reviewed the code.
