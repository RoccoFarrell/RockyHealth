# Server-side consent resolution: test matrix

> **Wait before checking.** Each event that needs a consent lookup is held for at least
> **5 minutes** before processing. Check **Event Verification** in Freshpaint after waiting.

Setup for every case:

- Open the site, then **Debug** (`/debug`), and copy the device ID. "Send the ID as" and the
  timestamp are set in the debug console, or with the script flags shown below.
- Run commands from the repo root, with `.env` filled in (see README).
- The `--consent` JSON shape is `TODO(verify)`. Use whatever FPCM records, as shown in the debug
  consent panel.

| # | Case | Steps | Expected | Actual | Pass/Fail |
|---|------|-------|----------|--------|-----------|
| 1 | Opted in | Accept all in the FPCM banner. Then: `./scripts/send-server-event.sh --event Attended --device-id <device id>` | `$consent_processed` set, consent shows opted in, destination receives it | | |
| 2 | Opted out | New browser profile, reject marketing in FPCM, copy the new device ID. Then: `./scripts/send-server-event.sh --event Attended --device-id <device id>` | `$consent_processed` set, marketing denied, destination does **not** receive it | | |
| 3 | ID in `distinct_id` | Repeat 1: `./scripts/send-server-event.sh --event Attended --device-id <device id> --use-distinct-id` | Same as 1 | | |
| 4 | Unknown ID | `./scripts/send-server-event.sh --event Attended --device-id "$(uuidgen \| tr A-Z a-z)"` | Event dropped (not processed) | | |
| 5 | App user ID (Lin Health case) | `./scripts/send-server-event.sh --event Attended --device-id app-user-48213 --use-distinct-id` | Event dropped, since the ID doesn't match a device ID | | |
| 6 | Consent changed over time | Accept all in FPCM, then note the time: `T=$(date +%s)`. Wait a few minutes, then reject marketing with FPCM's consent button. Then: `./scripts/send-server-event.sh --event Attended --device-id <device id> --time $T` | Resolves to **opted in** (consent as of the timestamp) | | |
| 7 | Customer sends consent | `./scripts/send-server-event.sh --event Attended --device-id <device id> --consent '{"marketing":false}'` | Freshpaint trusts the provided `$consent`; no lookup | | |
| 8 | No ID at all | `./scripts/send-server-event.sh --event Attended --no-id` | Dropped (confirm actual behavior) | | |

Tips:

- Add `--dry-run` to any command to print the request without sending it.
- The debug console's **−10 min** button sets the timestamp ten minutes back, which helps with case 6.
- A non-2xx response makes the script exit 1 and print Freshpaint's response body.
