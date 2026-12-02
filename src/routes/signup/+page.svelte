<script lang="ts">
	import FakeForm from '#lib/components/FakeForm.svelte';
</script>

<svelte:head>
	<title>Sign up — Rocky Health</title>
</svelte:head>

<div class="narrow">
	<h1>Create your account</h1>
	<p class="lede">Get matched with a care team in a few minutes.</p>

	<FakeForm id="signup-form" eventName="Sign Up" submitLabel="Create account">
		<label>
			Full name
			<input placeholder="Jane Example" autocomplete="off" />
		</label>
		<label>
			Email
			<input type="email" placeholder="jane@example.com" autocomplete="off" />
		</label>
		<label>
			Password
			<input type="password" placeholder="Anything — it's a test" autocomplete="off" />
		</label>
		<label class="inline">
			<input type="checkbox" />
			I agree to the (fictional) terms of service
		</label>
	</FakeForm>
	<p class="muted small">Fires a client-side <code>Sign Up</code> event. Please use made-up details.</p>
</div>

<style>
	.narrow {
		max-width: 32rem;
	}
	.small {
		font-size: 0.85rem;
	}
</style>
