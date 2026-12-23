<script lang="ts">
	import './layout.css';
	import { onNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import type { Component } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, locales } from '#lib/paraglide/runtime.js';
	import { PUBLIC_PATHS, SITE_URL } from '#lib/site.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// P-11: the public pages name their production address, and the home page describes the app
	// for search engines. `<` is escaped so the JSON cannot close its script tag.
	const canonical = $derived(
		PUBLIC_PATHS.includes(page.url.pathname) ? SITE_URL + page.url.pathname : null
	);
	const structuredData = $derived(
		`<script type="application/ld+json">${JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: 'SkySense',
			url: SITE_URL,
			description: m.about_what(),
			applicationCategory: 'UtilitiesApplication',
			operatingSystem: 'Any',
			inLanguage: locales,
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }
		}).replaceAll('<', '\\u003c')}<${'/'}script>`
	);

	// `?` outside a text field lists the shortcuts (U-18). The list loads on the first press, and
	// the check stays inline rather than importing `keys.ts`, which kept every page's scripts in
	// budget (a shared module becomes a chunk of its own).
	let ShortcutsHelp = $state<Component<{ open: boolean }>>();
	let shortcutsOpen = $state(false);
	async function onkeydown(event: KeyboardEvent) {
		const typing = (event.target as HTMLElement).closest?.(
			'input, textarea, select, [contenteditable]'
		);
		if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey || typing) return;
		event.preventDefault();
		ShortcutsHelp ??= (await import('#lib/components/ShortcutsHelp.svelte')).default;
		shortcutsOpen = true;
	}

	// Place switches and day views cross-fade (U-08), where the browser supports it and the reader
	// has not asked for less motion.
	onNavigate((navigation) => {
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
			return;
		}
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<meta name="description" content={m.about_what()} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="SkySense" />
	<meta property="og:title" content="SkySense" />
	<meta property="og:description" content={m.about_what()} />
	<meta property="og:locale" content={getLocale()} />
	<meta property="og:image" content="{page.url.origin}/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={m.og_image_alt()} />
	<meta name="twitter:card" content="summary_large_image" />
	<link rel="icon" href={favicon} />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<link rel="manifest" href="/manifest.webmanifest" />
	{#if canonical}<link rel="canonical" href={canonical} />{/if}
	{#if page.url.pathname === '/'}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- our own JSON, with `<` escaped -->
		{@html structuredData}
	{/if}
	<!-- The browser's bar matches the default sky; SkyLayer sets a place's own. -->
	{#if data.theme === 'system' || data.theme === 'weather'}
		<meta name="theme-color" content="#c7d2fe" media="(prefers-color-scheme: light)" />
		<meta name="theme-color" content="#1e1b4b" media="(prefers-color-scheme: dark)" />
	{:else}
		<meta
			name="theme-color"
			content={{ light: '#c7d2fe', paper: '#ffffff', dark: '#1e1b4b' }[data.theme]}
		/>
	{/if}
</svelte:head>

<!-- A thin bar while a client navigation loads; the old page stays put, so nothing jumps. -->
<div class="fixed inset-x-0 top-0 z-50 h-0.5" aria-live="polite">
	{#if navigating.to}
		<div class="h-full animate-pulse bg-sun motion-reduce:animate-none"></div>
		<span class="sr-only">{m.loading_forecast()}</span>
	{/if}
</div>

<div class="contents" aria-busy={navigating.to ? 'true' : undefined}>
	{@render children()}
</div>

<svelte:window {onkeydown} />
{#if ShortcutsHelp}<ShortcutsHelp bind:open={shortcutsOpen} />{/if}
