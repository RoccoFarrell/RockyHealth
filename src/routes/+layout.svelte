<script lang="ts">
	import '#lib/styles.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
	import FpFooter from '#lib/components/FpFooter.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const nav = [
		{ href: resolve('/'), route: '/', label: 'Home' },
		{ href: resolve('/signup'), route: '/signup', label: 'Sign Up' },
		{ href: resolve('/schedule'), route: '/schedule', label: 'Book a Visit' },
		{ href: resolve('/debug'), route: '/debug', label: 'Debug' }
	];
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<header class="site-header">
	<div class="container">
		<Logo />
		<nav class="site-nav" aria-label="Main">
			{#each nav as item (item.route)}
				<a href={item.href} aria-current={page.route.id === item.route ? 'page' : undefined}>
					{item.label}
				</a>
			{/each}
		</nav>
	</div>
</header>

<main class="container">
	{@render children()}
</main>

<FpFooter />
