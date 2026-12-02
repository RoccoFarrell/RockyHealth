<script lang="ts">
	import { onMount } from 'svelte';
	import {
		getDeviceId,
		getDistinctId,
		getConsentState,
		watchFreshpaint,
		statusMessage,
		fireEvent,
		type FpLike,
		type WatchState
	} from '#lib/freshpaint.ts';
	import { eventLog } from '#lib/eventLog.svelte.ts';
	import {
		buildServerEvent,
		buildCurlCommand,
		buildScriptCommand,
		parseUnixSeconds,
		defaultCurlInputs
	} from '#lib/builders.ts';
	import { FRESHPAINT_ENV_ID, FRESHPAINT_TRACK_URL } from '#lib/config.ts';
	import CopyField from '#lib/components/CopyField.svelte';

	let fpState: WatchState = $state({ status: 'missing', timedOut: false });
	const message = $derived(statusMessage(fpState));
	let deviceId: string | null = $state(null);
	let distinctId: string | null = $state(null);
	let consent: Record<string, unknown> | null = $state(null);

	// curl builder inputs
	const defaults = defaultCurlInputs();
	let eventName = $state(defaults.event);
	let idField: '$device_id' | 'distinct_id' | 'none' = $state(defaults.idField);
	let idValue = $state('');
	let timeInput = $state(String(defaults.time));
	let consentInput = $state(defaults.consent);

	const w = () => window as unknown as { freshpaint?: FpLike };
	const store = () => ({ cookie: document.cookie, localStorage: window.localStorage });

	onMount(() =>
		watchFreshpaint(w(), store, (s) => {
			fpState = s;
			deviceId = getDeviceId(w().freshpaint, store());
			distinctId = getDistinctId(w().freshpaint);
			consent = getConsentState(w().freshpaint);
			if (!idValue && deviceId) idValue = deviceId;
		})
	);

	function setNow() {
		timeInput = String(Math.floor(Date.now() / 1000));
	}
	function minusTen() {
		let t: number;
		try {
			t = parseUnixSeconds(timeInput);
		} catch {
			t = Math.floor(Date.now() / 1000);
		}
		timeInput = String(t - 600);
	}

	const built = $derived.by(() => {
		try {
			const time = parseUnixSeconds(timeInput);
			let consentObj: Record<string, unknown> | null = null;
			if (consentInput.trim()) {
				const parsed = JSON.parse(consentInput);
				if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
					throw new Error('$consent override must be a JSON object');
				}
				consentObj = parsed;
			}
			const id = idField === 'none' ? null : idValue.trim();
			if (id === '') throw new Error('Enter an ID, or choose "none" to send without one');
			if (!eventName.trim()) throw new Error('Enter an event name');
			const payload = buildServerEvent({
				event: eventName.trim(),
				idField: idField === 'none' ? null : idField,
				id,
				time,
				envId: FRESHPAINT_ENV_ID || '<FRESHPAINT_ENV_ID>',
				consent: consentObj
			});
			return {
				curl: buildCurlCommand(payload, FRESHPAINT_TRACK_URL),
				script: buildScriptCommand({
					event: eventName.trim(),
					id,
					useDistinctId: idField === 'distinct_id',
					time,
					consent: consentObj
				}),
				error: null
			};
		} catch (e) {
			const msg = e instanceof SyntaxError ? `$consent override is not valid JSON: ${e.message}` : (e as Error).message;
			return { curl: '', script: '', error: msg };
		}
	});

	const fmtTime = (d: Date) => d.toTimeString().slice(0, 8);
	const fmtIso = (t: string) => {
		try {
			return new Date(parseUnixSeconds(t) * 1000).toLocaleString();
		} catch {
			return '';
		}
	};
</script>

<svelte:head>
	<title>Debug console — Rocky Health</title>
</svelte:head>

<h1>Test console</h1>
<p class="lede">
	Read the Freshpaint IDs and consent for this browser, then build a server-side event for the same
	visitor.
</p>

<div class="panels">
	<section id="device-panel" class="card stack">
		<h2>Device</h2>
		{#if message}
			<p class={fpState.timedOut ? 'error' : 'muted'}>{message}.</p>
			{#if fpState.timedOut && fpState.status === 'missing'}
				<p class="muted small">
					Check the GTM container ID in <code>src/app.html</code> and that the Freshpaint tag is
					published in GTM. Still watching, so this updates if it loads late.
				</p>
			{:else if fpState.timedOut}
				<p class="muted small">
					<code>window.freshpaint</code> exists, so GTM is fine. The ID readers in
					<code>src/lib/freshpaint.ts</code> (marked <code>TODO(verify)</code>) don't match this SDK.
					The ID may also only appear after you answer the consent banner. Still watching.
				</p>
			{/if}
		{:else}
			<div>
				<h3>Device ID</h3>
				<CopyField label="device ID" text={deviceId ?? 'unknown'} />
			</div>
			<div>
				<h3>Distinct ID</h3>
				<CopyField label="distinct ID" text={distinctId ?? 'unknown'} />
			</div>
		{/if}
		<!-- TODO(verify): ID read order is documented in src/lib/freshpaint.ts -->
	</section>

	<section id="consent-panel" class="card stack">
		<h2>Consent</h2>
		{#if fpState.status === 'missing'}
			<p class="muted">Available once Freshpaint loads.</p>
		{:else if consent}
			<pre>{JSON.stringify(consent, null, 2)}</pre>
		{:else}
			<p class="muted">No consent choice recorded yet. Answer the Freshpaint banner.</p>
		{/if}
		<p class="muted small">
			Read-only, refreshed every 2s. Change consent with Freshpaint's own consent button on the
			page. To start over, clear this site's data or use a new browser profile.
		</p>
	</section>

	<section id="curl-panel" class="card stack wide">
		<h2>Server-side event</h2>
		{#if !FRESHPAINT_ENV_ID}
			<p class="notice">Set <code>FRESHPAINT_ENV_ID</code> in <code>src/lib/config.ts</code> to fill in the token.</p>
		{/if}
		<div class="form-grid">
			<label>
				Event name
				<input bind:value={eventName} />
			</label>
			<fieldset>
				<legend>Send the ID as</legend>
				<label class="inline"><input type="radio" bind:group={idField} value="$device_id" /> <code>$device_id</code></label>
				<label class="inline"><input type="radio" bind:group={idField} value="distinct_id" /> <code>distinct_id</code></label>
				<label class="inline"><input type="radio" bind:group={idField} value="none" /> none (case 8)</label>
			</fieldset>
			<label>
				ID value
				<input bind:value={idValue} disabled={idField === 'none'} placeholder="device ID, a random UUID, or an app user ID" />
			</label>
			<label>
				Timestamp (unix seconds)
				<input bind:value={timeInput} inputmode="numeric" />
				<span class="muted small">{fmtIso(timeInput)}</span>
			</label>
			<div class="row">
				<button class="btn small secondary" type="button" onclick={setNow}>Now</button>
				<button class="btn small secondary" type="button" onclick={minusTen}>−10 min</button>
			</div>
			<label class="full">
				<span><code>$consent</code> override (optional JSON object)</span>
				<textarea bind:value={consentInput} rows="2" placeholder={'{"marketing": false}'}></textarea>
			</label>
		</div>

		{#if built.error}
			<p class="error" role="alert">{built.error}</p>
		{:else}
			<h3>curl</h3>
			<CopyField label="curl" text={built.curl} />
			<h3>Script</h3>
			<CopyField label="script command" text={built.script} />
		{/if}
	</section>

	<section id="log-panel" class="card stack wide">
		<h2>Event log</h2>
		<div>
			<button
				class="btn small"
				type="button"
				onclick={() => fireEvent('Debug Test', { page: 'debug' }, w().freshpaint)}
			>
				Fire “Debug Test” event
			</button>
		</div>
		{#if eventLog.length === 0}
			<p class="muted">No events fired on this page yet.</p>
		{:else}
			<ol>
				{#each eventLog as e, i (i)}
					<li><code>{fmtTime(e.at)}</code> {e.name} — {e.sent ? 'sent' : 'not sent (Freshpaint not loaded)'}</li>
				{/each}
			</ol>
		{/if}
	</section>
</div>

<style>
	.panels {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
		margin-top: 1.5rem;
	}
	.wide {
		grid-column: 1 / -1;
	}
	h2 {
		font-size: 1.2rem;
	}
	h3 {
		font-size: 0.9rem;
		color: var(--muted);
		margin: 0 0 0.3rem;
	}
	.form-grid {
		display: grid;
		gap: 0.9rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		align-items: end;
	}
	.full {
		grid-column: 1 / -1;
	}
	fieldset {
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 0.4rem 0.75rem;
		margin: 0;
	}
	legend {
		font-weight: 500;
		padding: 0 0.25rem;
	}
	.row {
		display: flex;
		gap: 0.5rem;
	}
	.small {
		font-size: 0.85rem;
	}
	ol {
		margin: 0;
		padding-left: 1.25rem;
	}
</style>
