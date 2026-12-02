<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<a class="logo" href={resolve('/')} aria-label="Rocky Health home">
	<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
		<rect width="34" height="34" rx="9" fill="var(--brand)" />
		<path d="M6 25 L14 12 L19 19 L22 15 L28 25 Z" fill="var(--brand-soft)" />
		<circle cx="24" cy="9.5" r="3" fill="var(--accent)" />
	</svg>
	<span>Rocky<strong>Health</strong></span>
</a>

<style>
	.logo {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		color: var(--ink);
		text-decoration: none;
		font-size: 1.25rem;
		letter-spacing: -0.01em;
	}
	strong {
		color: var(--brand);
		font-weight: 700;
	}
</style>
