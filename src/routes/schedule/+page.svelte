<script lang="ts">
	import FakeForm from '#lib/components/FakeForm.svelte';
</script>

<svelte:head>
	<title>Book a visit — Rocky Health</title>
</svelte:head>

<div class="narrow">
	<h1>Book a visit</h1>
	<p class="lede">Pick a time that works. Same-week appointments are usually available.</p>

	<FakeForm id="schedule-form" eventName="Scheduled" submitLabel="Book visit">
		<label>
			Visit type
			<select>
				<option>New patient check-in</option>
				<option>Follow-up</option>
				<option>Physical therapy session</option>
				<option>Nutrition coaching</option>
			</select>
		</label>
		<label>
			Date
			<input type="date" autocomplete="off" />
		</label>
		<label>
			Time
			<input type="time" autocomplete="off" />
		</label>
	</FakeForm>
	<p class="muted small">
		Optional comparison: fires a client-side <code>Scheduled</code> event, so you can compare it with
		the server-side <code>Attended</code> event sent by the script.
	</p>
</div>

<style>
	.narrow {
		max-width: 32rem;
	}
	.small {
		font-size: 0.85rem;
	}
</style>
