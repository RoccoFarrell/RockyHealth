<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fireEvent, type FpLike } from '../freshpaint';

	// Test-site form: fires one Freshpaint event and shows a confirmation.
	// Field values are never read or sent anywhere. Only the form id goes on the event.
	let {
		id,
		eventName,
		submitLabel,
		children
	}: { id: string; eventName: string; submitLabel: string; children: Snippet } = $props();

	let confirmed = $state(false);

	function onsubmit(e: SubmitEvent) {
		e.preventDefault();
		const fp = (window as unknown as { freshpaint?: FpLike }).freshpaint;
		fireEvent(eventName, { form: id }, fp);
		(e.currentTarget as HTMLFormElement).reset();
		confirmed = true;
	}
</script>

<form {id} class="stack card" {onsubmit} autocomplete="off">
	{@render children()}
	<button class="btn" type="submit">{submitLabel}</button>
	{#if confirmed}
		<p class="notice" role="status">Thanks! (Test site: nothing was submitted.)</p>
	{/if}
</form>
