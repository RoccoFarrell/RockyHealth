<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		getDeviceId,
		getConsentState,
		watchFreshpaint,
		statusMessage,
		type FpLike,
		type WatchState
	} from '../freshpaint';

	let fpState: WatchState = $state({ status: 'missing', timedOut: false });
	let deviceId: string | null = $state(null);
	let consent: Record<string, unknown> | null = $state(null);
	const message = $derived(statusMessage(fpState));

	onMount(() => {
		const w = window as unknown as { freshpaint?: FpLike };
		const store = () => ({ cookie: document.cookie, localStorage: window.localStorage });
		return watchFreshpaint(w, store, (s) => {
			fpState = s;
			deviceId = getDeviceId(w.freshpaint, store());
			consent = getConsentState(w.freshpaint);
		});
	});
</script>

<div class="fp-footer" role="status">
	{#if message}
		<span>{message}</span>
	{:else}
		<span>Device ID: <code>{deviceId}</code></span>
		<span>Consent: <code>{consent?.$consent_categories ? JSON.stringify(consent.$consent_categories) : 'no choice yet'}</code></span>
	{/if}
	<a href={resolve('/debug')}>Debug console →</a>
</div>
