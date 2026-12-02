#!/usr/bin/env bash
# Send one server-side event to Freshpaint for a browser visitor's device ID.
#
#   ./scripts/send-server-event.sh --event Attended --device-id <id> [--use-distinct-id] \
#       [--time <unix-seconds>] [--consent '<json>'] [--dry-run]
#   ./scripts/send-server-event.sh --no-id ...     # test case 8: send without any ID
#
# Reads FRESHPAINT_ENV_ID from .env (override the file path with ENV_FILE).
# Optional FRESHPAINT_TRACK_URL in the environment or .env overrides the endpoint.
#
# TODO(verify): every Freshpaint-specific detail below comes from public docs or
# convention and hasn't been confirmed against a live environment:
#   - Endpoint https://api.perfalytics.com/track (Freshpaint HTTP API docs).
#   - The env ID goes in properties.token (Mixpanel-style; a third-party OpenAPI summary agrees).
#   - properties.time is unix SECONDS.
#   - The visitor is matched on properties.$device_id, or properties.distinct_id with --use-distinct-id.
# The debug console (src/lib/builders.ts) builds the identical payload; a test keeps them in sync.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/.env}"
DEFAULT_TRACK_URL="https://api.perfalytics.com/track"

usage() {
	cat >&2 <<'EOF'
Usage: send-server-event.sh (--device-id <id> | --no-id) [options]

  --event <name>       Event name (default: Attended)
  --device-id <id>     Freshpaint device ID to send
  --no-id              Send with no ID at all (test case 8)
  --use-distinct-id    Put the ID in distinct_id instead of $device_id
  --time <unix-secs>   Event time in unix seconds (default: now)
  --consent '<json>'   Include an explicit $consent object (default: no consent fields)
  --dry-run            Print the request and curl command without sending
EOF
}

die() {
	echo "Error: $*" >&2
	exit 2
}

# POSIX single-quote, matching shellQuote() in src/lib/builders.ts.
quote() {
	local s=${1//\'/\'\\\'\'}
	printf "'%s'" "$s"
}

event="Attended"
device_id=""
have_id=""
no_id=""
use_distinct=""
time_s=""
consent=""
dry_run=""

while [[ $# -gt 0 ]]; do
	case "$1" in
	--event) event="${2:?--event needs a value}"; shift 2 ;;
	--device-id) device_id="${2:?--device-id needs a value}"; have_id=1; shift 2 ;;
	--no-id) no_id=1; shift ;;
	--use-distinct-id) use_distinct=1; shift ;;
	--time) time_s="${2:?--time needs a value}"; shift 2 ;;
	--consent) consent="${2:?--consent needs a value}"; shift 2 ;;
	--dry-run) dry_run=1; shift ;;
	-h | --help) usage; exit 0 ;;
	*) usage; die "unknown option: $1" ;;
	esac
done

if [[ -n "$have_id" && -n "$no_id" ]] || [[ -z "$have_id" && -z "$no_id" ]]; then
	usage
	die "pass exactly one of --device-id <id> or --no-id"
fi

if [[ -z "$time_s" ]]; then
	time_s="$(date +%s)"
elif [[ ! "$time_s" =~ ^[0-9]{9,10}$ ]]; then
	die "--time must be unix seconds (10 digits), got: $time_s"
fi

if [[ -n "$consent" ]] && ! jq -e 'type == "object"' >/dev/null 2>&1 <<<"$consent"; then
	die "--consent must be a JSON object, e.g. --consent '{\"marketing\":false}'"
fi

# Only .env supplies the env ID, so a stray exported value can't leak into a test.
unset FRESHPAINT_ENV_ID
if [[ -f "$ENV_FILE" ]]; then
	set -a
	# shellcheck disable=SC1090
	. "$ENV_FILE"
	set +a
fi
[[ -n "${FRESHPAINT_ENV_ID:-}" ]] ||
	die "FRESHPAINT_ENV_ID is not set in $ENV_FILE. Copy .env.example to .env and fill it in."
track_url="${FRESHPAINT_TRACK_URL:-$DEFAULT_TRACK_URL}"

id_field=""
if [[ -n "$have_id" ]]; then
	if [[ -n "$use_distinct" ]]; then id_field="distinct_id"; else id_field='$device_id'; fi
fi

# Key order matches buildServerEvent(): token, time, <id>, $consent.
body="$(jq -cn \
	--arg event "$event" \
	--arg token "$FRESHPAINT_ENV_ID" \
	--argjson time "$time_s" \
	--arg idf "$id_field" \
	--arg id "$device_id" \
	--argjson consent "${consent:-null}" \
	'{event: $event,
	  properties: ({token: $token, time: $time}
	    + (if $idf == "" then {} else {($idf): $id} end)
	    + (if $consent == null then {} else {"$consent": $consent} end))}')"

echo "Request body:"
echo "$body"
echo

if [[ -n "$dry_run" ]]; then
	echo "curl command:"
	echo "curl -sS -X POST $track_url -H 'Content-Type: application/json' --data $(quote "$body")"
	exit 0
fi

resp_file="$(mktemp)"
trap 'rm -f "$resp_file"' EXIT
http_code="$(curl -sS -o "$resp_file" -w '%{http_code}' -X POST "$track_url" \
	-H 'Content-Type: application/json' --data "$body")"

echo "HTTP $http_code"
cat "$resp_file"
echo

[[ "$http_code" =~ ^2[0-9][0-9]$ ]] || exit 1
