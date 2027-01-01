<script lang="ts">
	import { Umbrella } from '@lucide/svelte';
	import { rainAheadText } from '#lib/components/labels.js';
	import { when } from '#lib/components/summary-text.js';
	import type { Formatter } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { rainTurn, type NowcastStep } from '#lib/nowcast.js';
	import { hourKey, mayRain, nextRain, RAIN_LIKELY, rainSpells, type Hour } from '#lib/weather.js';

	let {
		hours,
		f,
		fromNow = true,
		nowcast,
		now
	}: {
		hours: Hour[];
		f: Formatter;
		/** False for a later day: no "Now" label, no "until". */ fromNow?: boolean;
		/** Quarter hours ahead (M-02) and the current time, where a model has them. */
		nowcast?: NowcastStep[];
		now?: string;
	} = $props();

	const rain = $derived(nextRain(hours));
	const day = $derived(hours.slice(0, 24));
	// Whole sentences per kind, so every language can phrase "snow instead of rain" its own way.
	const sentences = {
		rain: {
			fromTo: m.umbrella_from,
			until: m.umbrella_until,
			fromOn: m.umbrella_from_on,
			allDay: m.umbrella_all_day
		},
		snow: {
			fromTo: m.umbrella_snow_from,
			until: m.umbrella_snow_until,
			fromOn: m.umbrella_snow_from_on,
			allDay: m.umbrella_snow_all_day
		},
		mixed: {
			fromTo: m.umbrella_mixed_from,
			until: m.umbrella_mixed_until,
			fromOn: m.umbrella_mixed_from_on,
			allDay: m.umbrella_mixed_all_day
		},
		thunder: {
			fromTo: m.umbrella_thunder_from,
			until: m.umbrella_thunder_until,
			fromOn: m.umbrella_thunder_from_on,
			allDay: m.umbrella_thunder_all_day
		}
	} as const;

	const answer = $derived.by(() => {
		if (!rain) return rainSpells(hours).length ? m.umbrella_maybe() : m.umbrella_no();
		const say = sentences[rain.kind];
		const isToday = (time: string) => time.slice(0, 10) === hours[0].time.slice(0, 10);
		const from = when(rain.from, isToday(rain.from), f);
		// "from Mon 10:00 to 12:00": the day once is enough.
		const until = when(rain.until, isToday(rain.until) || !isToday(rain.from) || !fromNow, f);
		if (rain.startsNow && rain.openEnded) return say.allDay();
		if (rain.openEnded) return say.fromOn({ from });
		if (rain.startsNow && fromNow) return say.until({ until });
		return say.fromTo({ from, until });
	});
	// How many ensemble runs agree on the wet hour the answer names (C-02).
	const agreement = $derived.by(() => {
		if (!rain) return null;
		const at = rain.startsNow ? hours[0] : hours.find((h) => h.time === rain.from);
		if (!at?.spread) return null;
		const percent = f.percent(at.spread.rain);
		return rain.startsNow && fromNow
			? m.agreement_now({ percent })
			: m.agreement_at({ percent, time: f.time(at.time) });
	});
	// When the rain starts or stops in the next two hours, to the quarter hour where that is native.
	const turn = $derived.by(() => {
		const wetHour = hours.length > 0 && mayRain(hours[0]);
		const found = nowcast && now ? rainTurn(nowcast, now, wetHour) : null;
		if (!found) return null;
		const snow = hours.find((h) => h.time === `${found.at.slice(0, 13)}:00`)?.condition === 'snow';
		return rainAheadText({ ...found, quarter: true }, snow, f);
	});
</script>

<p class="question"><Umbrella size={18} aria-hidden="true" /> {m.umbrella_question()}</p>
<p class="mt-2 answer">{answer}</p>
{#if agreement}<p class="mt-1 text-sm text-ink-muted">{agreement}</p>{/if}
{#if turn}<p class="mt-1 text-sm font-semibold">{turn}</p>{/if}
<!-- The bars grow with the tile: beside a taller tile they fill its height instead of leaving a gap. -->
<div class="mt-4 flex max-h-48 min-h-16 flex-1 gap-0.5" aria-hidden="true">
	{#each day as hour, i (hourKey(hour))}
		<div class="flex flex-1 flex-col items-center gap-1">
			<div class="flex w-full flex-1 items-end">
				<div
					class="w-full rounded-sm forced-color-adjust-none forced-colors:bg-[CanvasText] {hour.condition ===
					'snow'
						? 'bg-ink'
						: 'bg-rain'}"
					style:height="{Math.max(5, hour.rainChance)}%"
					style:opacity={hour.rainChance >= RAIN_LIKELY ? 1 : 0.35}
				></div>
			</div>
			<span class="h-4 text-[11px] font-semibold text-ink-muted">
				{i % 6 === 0 ? (i === 0 && fromNow ? m.now() : f.hour(hour.time)) : ''}
			</span>
		</div>
	{/each}
</div>
