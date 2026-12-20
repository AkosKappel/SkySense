<script lang="ts" module>
	import { m } from '#lib/paraglide/messages.js';
	import type { Hazard, Warning } from '#lib/warnings.js';

	const levels = { 2: m.warning_level_2, 3: m.warning_level_3, 4: m.warning_level_4 };
	const hazardNames: Record<Hazard, () => string> = {
		wind: m.warning_hazard_wind,
		snowIce: m.warning_hazard_snowIce,
		thunderstorm: m.warning_hazard_thunderstorm,
		fog: m.warning_hazard_fog,
		heat: m.warning_hazard_heat,
		cold: m.warning_hazard_cold,
		coastal: m.warning_hazard_coastal,
		fire: m.warning_hazard_fire,
		avalanche: m.warning_hazard_avalanche,
		rain: m.warning_hazard_rain,
		flood: m.warning_hazard_flood,
		rainFlood: m.warning_hazard_rainFlood
	};

	/** "Yellow warning: wind", for the wall display too. */
	export const warningTitle = (w: Warning) =>
		levels[w.level]({ hazard: (w.hazard ? hazardNames[w.hazard] : m.warning_hazard_other)() });
</script>

<script lang="ts">
	import { TriangleAlert } from '@lucide/svelte';
	import type { Formatter } from '#lib/format.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { warningText } from '#lib/warnings.js';

	// Official warnings (X-01) above everything else on the place: the level and the hazard in the
	// reader's language, when, and the weather service's own words on request. The level is in the
	// words, so its colour is never the only sign of it.
	let { warnings, today, f }: { warnings: Warning[]; today: string; f: Formatter } = $props();

	/** "07:00 to 18:00" today, with the weekday when it starts or ends on another day. */
	function when(w: Warning) {
		const [from, until] = [f.time(w.onset), f.time(w.expires)];
		const sameDay = w.onset.slice(0, 10) === w.expires.slice(0, 10);
		if (sameDay && w.onset.startsWith(today)) return m.window_range({ from, until });
		const day = (time: string) => f.weekday(time.slice(0, 10));
		return sameDay
			? m.window_range_on({ day: day(w.onset), from, until })
			: m.window_range({ from: `${day(w.onset)} ${from}`, until: `${day(w.expires)} ${until}` });
	}
</script>

<section class="flex flex-col gap-3" aria-label={m.warnings_label()}>
	{#each warnings as warning (warning.id)}
		{@const text = warningText(warning, getLocale())}
		<div class="glass p-5">
			<p class="flex items-start gap-2 text-lg font-bold">
				<TriangleAlert
					size={22}
					class={['mt-0.5 shrink-0', warning.level === 4 ? 'text-rose' : 'text-warm']}
					aria-hidden="true"
				/>
				{warningTitle(warning)}
			</p>
			<p class="mt-1 pl-8 text-sm text-ink-muted">{when(warning)}</p>
			<details class="mt-2 pl-8">
				<summary class="min-h-11 cursor-pointer content-center text-sm font-semibold">
					{m.warning_details()}
				</summary>
				<p class="mt-1 font-semibold">{text.headline}</p>
				{#if text.description}
					<p class="mt-1 text-sm whitespace-pre-line">{text.description}</p>
				{/if}
				{#if text.instruction}
					<p class="mt-2 text-sm whitespace-pre-line">{text.instruction}</p>
				{/if}
			</details>
			<!-- Credit stays visible, as CC BY 4.0 asks. -->
			<p class="mt-1 pl-8 text-xs text-ink-muted">
				<a
					href="https://meteoalarm.org"
					rel="noopener"
					class="inline-block py-1 underline underline-offset-2 hover:text-ink"
				>
					{m.warning_source({ sender: warning.sender || 'MeteoAlarm' })}
				</a>
			</p>
		</div>
	{/each}
</section>
