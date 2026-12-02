<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head>
	<title>Rocky Health — Care that meets you where you are</title>
</svelte:head>

<section class="hero">
	<p class="eyebrow">Primary care · Physical therapy · Nutrition</p>
	<h1>Care that meets you where you are.</h1>
	<p class="lede">
		Rocky Health pairs you with a care team that knows you, online or in one of our neighborhood
		clinics. Same-week visits, clear pricing, no runaround.
	</p>
	<p><a class="btn" href={resolve('/signup')}>Get started</a></p>
	<p class="muted small">
		Rocky Health is a fictional brand on a test site. Nothing here is real or submitted anywhere.
	</p>
</section>

<section class="grid">
	<article class="card">
		<h3>Primary care</h3>
		<p class="muted">Annual check-ups, everyday concerns and ongoing care with one clinician.</p>
	</article>
	<article class="card">
		<h3>Physical therapy</h3>
		<p class="muted">Guided recovery plans with in-person and video sessions.</p>
	</article>
	<article class="card">
		<h3>Nutrition coaching</h3>
		<p class="muted">Practical plans built around the food you already like.</p>
	</article>
</section>

<style>
	.hero {
		padding-block: 1rem 3rem;
	}
	.eyebrow {
		color: var(--accent);
		font-weight: 600;
		letter-spacing: 0.02em;
		margin: 0 0 0.5rem;
	}
	.small {
		font-size: 0.85rem;
	}
</style>
