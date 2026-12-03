<script lang="ts">
	import { Sprout } from '@lucide/svelte';
	import type { Formatter } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { drySpell, WET_OF, wetRun, type RecentDay } from '#lib/recent.js';

	// How dry it has been (H-04), from the recent days the climate tiles load.
	let { days, today, f }: { days: RecentDay[] | null; today: string; f: Formatter } = $props();

	const spell = $derived(days ? drySpell(days, today) : null);
	const wet = $derived(days ? wetRun(days, today) : null);
</script>

{#if spell}
	<section class="glass p-6">
		<p class="question"><Sprout size={18} aria-hidden="true" /> {m.dry_question()}</p>
		<p class="mt-2 answer">
			{!spell.last
				? m.dry_none({ days: spell.covered })
				: spell.dryDays === 0
					? m.dry_yesterday()
					: m.dry_days({ days: spell.dryDays })}
		</p>
		{#if spell.last}
			<p class="mt-2 text-sm text-ink-muted">
				{m.dry_last({ rain: f.rain(spell.last.rain), date: f.date(spell.last.date) })}
			</p>
		{/if}
		{#if wet}
			<p class="mt-1 text-sm text-ink-muted">{m.dry_wet_run({ wet, days: WET_OF })}</p>
		{/if}
		{#if spell.month}
			<p class="mt-1 text-sm text-ink-muted">{m.dry_month({ rain: f.rain(spell.month.rain) })}</p>
		{/if}
		<p class="mt-1 text-xs text-ink-muted">{m.dry_note()}</p>
	</section>
{/if}
