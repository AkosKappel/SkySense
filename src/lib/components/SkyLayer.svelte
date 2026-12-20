<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import {
		hazeBackground,
		skies,
		skyBackground,
		type Falling,
		type Sky,
		type SkyKind
	} from '#lib/sky.js';
	import { isLight, weatherScheme } from '#lib/theme.js';

	// The place's sky behind the tiles, plus falling rain or snow and fog's haze. Particles stay off
	// under reduced motion and pause while the tab is hidden.
	let {
		kind,
		paint = skies[kind],
		falling,
		haze = false
	}: { kind: SkyKind; paint?: Sky; falling: Falling | null; haze?: boolean } = $props();

	let canvas = $state<HTMLCanvasElement>();

	// A new sky fades in over the last one (CSS can not blend two gradients), as when scrubbing
	// through the hours or a wall display passing sunrise. Two layers at most: a sky caught
	// halfway through its fade becomes the one underneath and shows in full.
	let next = 1;
	let layers = $state([{ id: 0, background: untrack(() => skyBackground(paint)) }]);
	$effect.pre(() => {
		const background = skyBackground(paint);
		untrack(() => {
			if (layers.at(-1)?.background !== background)
				layers = [...layers.slice(-1), { id: next++, background }];
		});
	});

	// "Like the weather" (U-13) picks the scheme from this sky. A style in the server-rendered head,
	// not an attribute set after hydration, so the first paint is already right.
	const scheme = $derived(page.data.theme === 'weather' ? weatherScheme(kind) : null);
	const light = () => (scheme ? scheme === 'light' : isLight());

	// The phone's status bar takes the top of the sky (U-05), and the default again on leaving.
	// Paper (U-15) shows no sky, so its bar stays white.
	$effect(() => {
		if (page.data.theme === 'paper') return;
		const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
		const before = metas.map((meta) => meta.content);
		const top = light() ? paint.light[0] : paint.stops[0];
		for (const meta of metas) meta.content = top;
		return () => metas.forEach((meta, i) => (meta.content = before[i]));
	});

	$effect(() => {
		if (!canvas || !falling || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const context = canvas.getContext('2d');
		if (!context) return;
		const { snow, count, slant, thunder } = falling;
		const onLight = light();
		let width = 0;
		let height = 0;
		const resize = () => {
			width = canvas!.width = innerWidth;
			height = canvas!.height = innerHeight;
		};
		resize();
		const drops = Array.from({ length: count }, () => ({
			x: Math.random() * width,
			y: Math.random() * height,
			speed: snow ? 0.6 + Math.random() * 0.8 : 7 + Math.random() * 5,
			size: snow ? 1 + Math.random() * 2 : 10 + Math.random() * 10
		}));
		// Lightning: a faint double flicker every 8 to 20 seconds. Faint, so the text over it keeps
		// its contrast, and far below three flashes a second (WCAG 2.3.1).
		let flashAt = performance.now() + 8000 + Math.random() * 12_000;
		let frame = 0;
		const draw = (now: number) => {
			context.clearRect(0, 0, width, height);
			if (thunder) {
				const since = now - flashAt;
				if (since > 400) flashAt = now + 8000 + Math.random() * 12_000;
				else if (since >= 0 && (since < 90 || (since > 180 && since < 260))) {
					context.fillStyle = onLight ? 'rgb(255 255 255 / 0.35)' : 'rgb(255 255 255 / 0.07)';
					context.fillRect(0, 0, width, height);
				}
			}
			context.fillStyle = context.strokeStyle = onLight
				? 'rgb(15 23 42 / 0.22)'
				: 'rgb(255 255 255 / 0.35)';
			context.lineWidth = 1;
			for (const drop of drops) {
				drop.y += drop.speed;
				drop.x += drop.speed * slant + (snow ? Math.sin(drop.y / 40) * 0.4 : 0);
				if (drop.y > height) [drop.y, drop.x] = [-drop.size, Math.random() * width];
				// Blown off one side, a drop comes back on the other.
				if (drop.x < -20) drop.x += width + 40;
				else if (drop.x > width + 20) drop.x -= width + 40;
				context.beginPath();
				if (snow) {
					context.arc(drop.x, drop.y, drop.size, 0, Math.PI * 2);
					context.fill();
				} else {
					// Along the way it falls, with the slight lean it always had.
					context.moveTo(drop.x, drop.y);
					context.lineTo(drop.x - (slant - 0.1) * drop.size, drop.y - drop.size);
					context.stroke();
				}
			}
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);
		addEventListener('resize', resize);
		return () => {
			cancelAnimationFrame(frame);
			removeEventListener('resize', resize);
		};
	});
</script>

<svelte:head>
	{#if scheme}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- a constant, one of two schemes -->
		{@html `<style>html:root[data-theme='weather']{color-scheme:${scheme}}</style>`}
	{/if}
</svelte:head>

<div
	class="pointer-events-none fixed inset-0 -z-1 print:hidden forced-colors:hidden"
	data-sky={kind}
>
	{#each layers as layer (layer.id)}
		<div class="sky-layer absolute inset-0" style:background={layer.background}></div>
	{/each}
	{#if haze}<div class="sky-haze absolute inset-0" style:background={hazeBackground()}></div>{/if}
	{#if falling}<canvas bind:this={canvas} class="absolute inset-0 size-full" aria-hidden="true"
		></canvas>{/if}
</div>
