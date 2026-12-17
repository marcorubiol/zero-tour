<script lang="ts">
  /**
   * «COMING UP», Hoy's second block (ADR-202 § 6, replaces «Después»): a
   * strip of day tiles. The big number, the weekday and the month beside it,
   * one tile per day with something, two things a tile and «+N»; two weeks
   * or ten tiles at most (`$lib/hoy` comingLimit). THE PHONE (ADR-298): a
   * strip that slides sideways, snapping, cards at 42 % so the third shows
   * enough to invite the thumb, a soft fade at the right edge while there is
   * more. Only days occupy the strip and the desktop grid. The Planner
   * link stays in the heading at every width (ADR-349).
   *
   * THE PLACE LEADS (ADR-227): each thing is titled by where it happens
   * («Donostia», «a Donostia» on a trip); the kind and the hour go under it,
   * small, and «sin hora» in grey when it has none.
   *
   * ONE AMBER A SCREEN (ADR-227, amends ADR-211 § 3 and ADR-221 § 8): only
   * the tile with the thing that falls due first carries amber (its border
   * and «Hoja sin enviar»). Under the strip, one amber line says when, where,
   * what and its verb, which opens the pase; one grey line counts the other
   * performances with something open and opens the Agenda. Nothing open, no
   * line. Off in calm (ADR-203 § 5).
   *
   * THE DOOR IS THE TILE (§ 8, design-system rule 10): on a phone a tile
   * with one thing opens that thing's pase, with several its day in the
   * Planner (ADR-223); on a desktop the number opens the day, each row its pase. An option to
   * decide keeps its tile with its «?» even when «Te espera» asks it too
   * (ADR-203 § 10). With nothing in two weeks, the sentence of always.
   */
  import { marksInform } from '$lib/utils/identity';
  import { urgentClaim } from '$lib/signal.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { dualTime, hourMark, localeDayMonthNear, localeMonthShort, localeWeekdayShort } from '$lib/datetime';
  import { t, tradeFor, type Locale, type Voice } from '$lib/i18n';
  import { lensOn } from '$lib/lenses.svelte';
  import { perfWorkspaceId, type PerformanceEvent, type SlipContext, type SlipKind } from '$lib/month-events';
  import { plannerDayHref } from '$lib/planner';
  import { pulseSlip } from '$lib/pulse-feeds.svelte';
  import type { PulseNext } from '$lib/pulse';
  import { DRAWN_WHOLE, comingPlace, yourStop, type ComingOpen, type ComingTile, type TileUrgent } from '$lib/hoy';
  import { accentVarFor } from '$lib/utils/accent';

  interface Props {
    tiles: ComingTile[];
    /** What is open in the two weeks (`comingOpen`): the one amber and the grey figure. */
    open?: ComingOpen;
    /** The next thing when it is more than two weeks away, or null. */
    far?: PulseNext | null;
    settled: boolean;
    errored: boolean;
    /** «Reintentar»: read again what failed (the one voice of a failure). */
    onretry?: () => void;
    today: string;
    viewerTz: string;
    slipCtx: SlipContext;
    /** The viewer's person (`/api/me`): «estás a las» on the tiles (ADR-234). */
    me?: string | null;
    locale: Locale;
    /** What is open, amber or grey (ADR-227); off in calm (ADR-203 § 5). */
    dots?: boolean;
    /** From 64rem (the Desk's two columns): a 3×2 calendar grid of day cards. */
    wide?: boolean;
    /** The hollow piece already says the urgent line (tarea 208): not twice. */
    urgentSaid?: boolean;
  }

  let {
    tiles,
    open = { urgent: null, urgentDay: null, rest: 0 },
    far = null,
    settled,
    errored,
    onretry,
    today,
    viewerTz,
    slipCtx,
    me = null,
    locale,
    dots = true,
    wide = false,
    urgentSaid = false,
  }: Props = $props();

  const kindLabel = (kind: SlipKind, voice?: Voice) => t(`planner.kind_${kind}`, locale, undefined, voice);
  const hour = (iso: string, tz: string | null) => hourMark(dualTime(iso, tz, viewerTz).primary);
  /** «estás a las 14h» when the list names you (ADR-234): the day's first stop. */
  const stopOf = (item: PulseNext) => (item.ref.of === 'performance' ? yourStop(item.ref.row as PerformanceEvent, me) : null);
  const dayDiff = (day: string) =>
    Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  /** Where a thing happens: its city, else its name; a trip, «to Donostia» without «to Viatge». */
  function placeOf(item: PulseNext, day: string): string {
    return comingPlace(pulseSlip(item.ref, day, slipCtx), t('planner.slip_to', locale));
  }
  /** The tile's own amber words: what, short («Hoja sin enviar»). */
  function urgentShort(u: TileUrgent): string {
    if (u.what === 'hand') return u.name ?? '';
    return t(`desk.urgent_short_${u.what}`, locale);
  }
  /** «Pasado mañana, Donostia: compartir la hoja» — when counts to its own
      day: a hold's deadline, else the performance's. */
  function urgentLine(u: TileUrgent): string {
    const n = dayDiff(u.day);
    const when =
      n < 0 && u.what === 'hold'
        ? t('desk.when_overdue', locale)
        : n <= 0
          ? t('desk.when_today', locale)
          : n === 1
            ? t('desk.when_tomorrow', locale)
            : n === 2
              ? t('desk.when_after_tomorrow', locale)
              : t('desk.when_days', locale, { n });
    const what =
      u.what === 'hand'
        ? (u.name ?? '')
        : t(
            { roadsheet: 'desk.urgent_roadsheet', hold: 'desk.urgent_hold', hours: 'desk.urgent_hours', team: 'desk.urgent_team' }[u.what],
            locale,
          );
    const where = u.item ? placeOf(u.item, u.item.day) : '';
    return where ? t('desk.urgent_line', locale, { when, where, what }) : t('desk.tile_urgent', locale, { when, what });
  }
  /** The amber line's verb, the pase's own («Compartir», «Decidir»). */
  const urgentVerb = (u: TileUrgent) => t(`desk.urgent_verb_${u.what}`, locale);
  let urgentHref = $derived.by(() => {
    const it = open.urgent?.item;
    return it ? (pulseSlip(it.ref, it.day, slipCtx).href ?? undefined) : undefined;
  });
  let restWords = $derived(
    t(
      `desk.open_${open.urgent ? 'more' : 'all'}${open.rest === 1 ? '_one' : ''}`,
      locale,
      { n: open.rest },
    ),
  );
  // Never an empty box: when the piece says the urgent line, only the rest counts.
  let showOpen = $derived(dots && settled && tiles.length > 0 && ((open.urgent !== null && !urgentSaid) || open.rest > 0));
  let planner = $derived(lensOn('planner'));
  /** A tile's day in the Planner, else its first thing's record. On the phone
      too, with one thing or five: the tile is a date, so it opens the day
      («tocas una fecha, se abre el día», ADR-248, which ends ADR-223's
      one-thing exception: it opened that thing's vistazo and the Day was
      never seen). Inside the day, each box opens its pase. */
  function dayHref(tile: ComingTile): string | undefined {
    if (planner) return plannerDayHref('day', tile.day);
    return pulseSlip(tile.items[0].ref, tile.day, slipCtx).href ?? undefined;
  }
  /** «15 funciones · 9 ciudades» for a day of more than three things (ADR-237), else null. */
  function manyOf(tile: ComingTile): string | null {
    if (tile.all.length <= DRAWN_WHOLE) return null;
    const perfs = tile.all.filter((x) => x.ref.of === 'performance');
    const voices = new Set(perfs.map((x) => tradeFor(perfWorkspaceId(x.ref.row))));
    const voice: Voice = voices.size === 1 ? [...voices][0] : 'mixed';
    const cities = new Set(tile.all.map((x) => pulseSlip(x.ref, tile.day, slipCtx).city).filter(Boolean));
    const others = tile.all.length - perfs.length;
    return [
      perfs.length > 0 ? t('desk.shows_n', locale, { n: perfs.length }, voice) : null,
      others > 0 ? t('desk.coming_more', locale, { n: others }) : null,
      cities.size > 1 ? t('desk.cities_n', locale, { n: cities.size }) : [...cities][0],
    ]
      .filter(Boolean)
      .join(' · ');
  }
  /** S7 (ADR-286): the tiles say whose only when what comes mixes projects. */
  let tileMarks = $derived(marksInform(tiles.flatMap((x) => x.items.map((i) => i.ref.row.project?.id))));
  /** Does this tile say what is missing? */
  const amberOn = (tile: ComingTile) => dots && open.urgentDay === tile.day && tile.urgent !== null;
  /* ONE AMBER PER SCREEN (S1, ADR-284), AND SAID ONCE: the line under the
     tiles («Mañana, Zaragoza: compartir la hoja · Compartir») carries it, if
     nothing more urgent on screen does; the tile says its word in ink. */
  // The hollow piece says it (`urgentSaid`): the claim is the piece's, not this block's.
  const urgent = urgentClaim(() => (dots && open.urgent && !urgentSaid ? dayDiff(open.urgent.day) : null));
  const tileAmber = (tile: ComingTile) => amberOn(tile) && !showOpen && urgent.holds;
  let farHref = $derived.by(() => {
    if (!far) return undefined;
    return pulseSlip(far.ref, far.day, slipCtx).href ?? (planner ? plannerDayHref('day', far.day) : undefined);
  });
</script>

<!-- One thing: its place on top; under it, small, the monogram, the kind and
     the hour (omitted when none, avoiding ten repeated «no hour» lines). -->
{#snippet body(item: PulseNext, day: string)}
  {@const sl = pulseSlip(item.ref, day, slipCtx)}
  {@const held = sl.cert === 'hold' || sl.cert === 'proposed'}
  {@const stop = stopOf(item)}
  <span class="tile__place">{placeOf(item, day)}</span>
  <small class="tile__meta"
    >{#if item.ref.row.project && tileMarks}<IdentityMark
        mini
        accent={accentVarFor(item.ref.row.project)}
        name={item.ref.row.project.name}
        initials={item.ref.row.project.initials}
        icon={item.ref.row.project.icon}
        markMode={item.ref.row.project.mark_mode}
        markUrl={item.ref.row.project.mark_url}
        markStyle={item.ref.row.project.mark_style}
        slug={item.ref.row.project.slug}
      />{/if}<span class="tile__words"
      ><span class="tile__kind" class:guess={held}>{kindLabel(sl.kind, tradeFor(perfWorkspaceId(item.ref.row)))}{held ? '?' : ''}</span
      >{#if stop}<span class="tile__when">{t('desk.you_at', locale, { time: hour(stop.at, item.ref.tz) })}</span>{:else if item.at}<span
          class="tile__when">{hour(item.at, item.ref.tz)}</span
        >{/if}</span
    ></small
  >
{/snippet}

{#snippet many(tile: ComingTile)}
  <!-- More than three (ADR-237): counted, not listed; the tile opens the day. -->
  <p class="tile__many" data-testid="desk-tile-many">{manyOf(tile)}</p>
{/snippet}

{#snippet amber(tile: ComingTile)}
  {#if amberOn(tile) && tile.urgent}<p class="tile__falta" data-testid="desk-tile-missing">
      <span class="missing-dot missing-dot--s" class:missing-dot--urgent={tileAmber(tile)} aria-hidden="true"></span>{urgentShort(tile.urgent)}
    </p>{/if}
{/snippet}

<section class="dband coming" aria-labelledby="desk-coming-h" data-help-step="desk-coming">
  <div class="coming__head">
    <BlockHead title={t('desk.band_coming', locale)} titleId="desk-coming-h">
      {#if planner && settled && !errored}
        <a class="block-head__act coming__head-door" href="/app/planner" data-testid="desk-tile-planner">
          <span data-testid="desk-coming-head-planner">{t('lens.planner', locale)} <span aria-hidden="true">→</span></span>
        </a>
      {/if}
    </BlockHead>
  </div>
  {#if errored && tiles.length === 0}
    <p class="load-fail" role="alert">
      <span>{t('desk.next_error', locale)}</span>
      {#if onretry}<Button size="xs" variant="secondary" onclick={onretry}>{t('ui.retry', locale)}</Button>{/if}
    </p>
  {:else if !settled}
      <ol class="coming__strip" class:coming__strip--grid={wide} aria-hidden="true">
        {#each [0, 1, 2] as i (i)}<li class="tile tile--wait"><span class="ghost-line">&nbsp;</span></li>{/each}
      </ol>
    {:else if tiles.length > 0}
      <ol class="coming__strip" class:coming__strip--grid={wide} data-testid="desk-coming">
        {#each tiles as tile (tile.day)}
          {#if wide}
          {@const manyText = planner ? manyOf(tile) : null}
          {@const single = !manyText && tile.items.length === 1 && tile.more === 0}
          {@const href = dayHref(tile)}
          <li class="coming__cell">
            <div
              class="tile tile--card"
              class:tile--single={single || Boolean(manyText)}
              class:tile--urgent={tileAmber(tile)}
              data-testid="desk-tile"
              data-day={tile.day}
            >
              <svelte:element this={href ? 'a' : 'span'} {href} class="tile__date">
                <span class="tile__n">{Number(tile.day.slice(8, 10))}</span>
                <span class="tile__wd">{localeWeekdayShort(tile.day, locale)}</span>
                <span class="tile__mo">{localeMonthShort(tile.day, locale)}</span>
              </svelte:element>
              {#if manyText}
                <svelte:element this={href ? 'a' : 'div'} {href} class="tile__rowlink tile__rowlink--many">
                  {@render many(tile)}
                </svelte:element>
              {:else}
                <ul class="tile__things tile__things--rows">
                  {#each tile.items as item (item.ref.of + item.ref.id)}
                    {@const door = pulseSlip(item.ref, tile.day, slipCtx).href ?? href}
                    <li class="tile__row">
                      <svelte:element this={door ? 'a' : 'span'} href={door} class="tile__rowlink" data-testid="desk-tile-row">
                        {@render body(item, tile.day)}
                      </svelte:element>
                    </li>
                  {/each}
                </ul>
                {#if tile.more > 0}
                  {#if href}
                    <a class="tile__more tile__more--link" {href}>{t('desk.coming_more', locale, { n: tile.more })}</a>
                  {:else}
                    <span class="tile__more">{t('desk.coming_more', locale, { n: tile.more })}</span>
                  {/if}
                {/if}
              {/if}
              {@render amber(tile)}
            </div>
          </li>
          {:else}
          {@const href = dayHref(tile)}
          <!-- On the phone too, the date opens the day and each thing its own
               pase (Marco, 04-12: the show could not be picked from Hoy, every
               touch went to the day). The tile is no longer one link. -->
          <li class="coming__cell">
            <div class="tile tile--strip" class:tile--urgent={tileAmber(tile)} data-testid="desk-tile" data-day={tile.day}>
              <svelte:element this={href ? 'a' : 'span'} {href} class="tile__date" data-testid="desk-tile-day">
                <span class="tile__n">{Number(tile.day.slice(8, 10))}</span>
                <span class="tile__wd">{localeWeekdayShort(tile.day, locale)}</span>
                <span class="tile__mo">{localeMonthShort(tile.day, locale)}</span>
              </svelte:element>
              {#if planner && manyOf(tile)}
                <svelte:element this={href ? 'a' : 'div'} {href} class="tile__rowlink">{@render many(tile)}</svelte:element>
              {:else}
              <ul class="tile__things">
                {#each tile.items as item (item.ref.of + item.ref.id)}
                  {@const door = pulseSlip(item.ref, tile.day, slipCtx).href ?? href}
                  <li class="tile__thing">
                    <svelte:element this={door ? 'a' : 'span'} href={door} class="tile__rowlink" data-testid="desk-tile-row">
                      {@render body(item, tile.day)}
                    </svelte:element>
                  </li>
                {/each}
              </ul>
              {#if tile.more > 0}
                {#if href}<a class="tile__more tile__more--link" {href}>{t('desk.coming_more', locale, { n: tile.more })}</a
                  >{:else}<span class="tile__more">{t('desk.coming_more', locale, { n: tile.more })}</span>{/if}
              {/if}
              {/if}
              {@render amber(tile)}
            </div>
          </li>
          {/if}
        {/each}
      </ol>
      {#if showOpen}
        <div class="coming__open">
          {#if open.urgent && !urgentSaid}
            <p class="coming__line" class:coming__line--urgent={urgent.holds} class:coming__line--door={Boolean(urgentHref)} data-testid="desk-coming-urgent">
              {#if urgentHref}
                <a class="coming__door" class:coming__door--urgent={urgent.holds} href={urgentHref}>
                  <span class="missing-dot missing-dot--s" class:missing-dot--urgent={urgent.holds} aria-hidden="true"></span>
                  <span class="coming__door-text">{urgentLine(open.urgent)}</span>
                  <span class="coming__door-go">{urgentVerb(open.urgent)} →</span>
                </a>
              {:else}
                <span class="missing-dot missing-dot--s" class:missing-dot--urgent={urgent.holds} aria-hidden="true"></span><span>{urgentLine(open.urgent)}</span>
              {/if}
            </p>
          {/if}
          {#if open.rest > 0}
            <p class="coming__line coming__line--door" data-testid="desk-coming-open">
              {#if planner}
                <a class="coming__door" href="/app/planner?view=agenda&todo=1">
                  <span class="missing-dot missing-dot--s" aria-hidden="true"></span>
                  <span class="coming__door-text">{restWords}</span>
                  <span class="coming__door-go">{t('desk.open_see', locale)}</span>
                </a>
              {:else}
                <span class="missing-dot missing-dot--s" aria-hidden="true"></span><span>{restWords}</span>
              {/if}
            </p>
          {/if}
        </div>
      {/if}
    {:else if far}
      <!-- Far away is still «the next thing»: one sentence (ADR-149). -->
      {@const sl = pulseSlip(far.ref, far.day, slipCtx)}
      {@const farText = t('desk.next_far', locale, { day: localeDayMonthNear(far.day, today, locale), place: comingPlace(sl, t('planner.slip_to', locale)) })}
      <p class="empty-line">
        {#if farHref}<a class="empty-line__text coming__far" href={farHref}>{farText} →</a>{:else}<span class="empty-line__text">{farText}</span>{/if}
      </p>
    {:else}
      <EmptyLine text={t('desk.next_empty', locale)} />
    {/if}
</section>

<style>
  @layer components {
  .coming {
    container: coming / inline-size;
  }
  .coming__head {
    margin-block-end: var(--space-s);
  }
  /* DESKTOP: a 3×2 calendar grid of day cards so the urgent line and
     «Te espera» stay above the fold; steps down cleanly by container width. */
  .coming__strip {
    display: grid;
    gap: var(--space-s);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .coming__strip--grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  @container coming (max-width: 34rem) {
    .coming__strip--grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container coming (max-width: 20rem) {
    .coming__strip--grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .coming__cell {
    display: grid;
    min-inline-size: 0;
  }
  /* THE TILE (design-system rule 2, the middle height): raised paper, a
     fine line, a large radius. */
  .tile {
    position: relative;
    display: grid;
    grid-template-columns: 6rem minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--space-s);
    padding: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-subtle);
    border-radius: var(--radius-l);
    background: var(--bg-ultra-light);
    box-shadow: var(--shadow-card-subtle);
    color: var(--text-color);
    text-decoration: none;
    min-inline-size: 0;
    transition:
      background var(--transition),
      border-color var(--transition),
      box-shadow var(--duration-fast) var(--ease-snappy);
  }
  /* The screen's one amber (ADR-227): the tile of what falls due first. */
  .tile--urgent {
    border-color: var(--missing-ink);
  }
  .tile__more {
    align-self: end;
  }
  .tile--wait {
    min-block-size: var(--control-size-m);
  }
  /* The tile's date: the big number, weekday and month beside it (rule 8). */
  .tile__date {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: var(--space-xs);
    align-items: center;
  }
  .tile__n {
    grid-row: span 2;
    font-family: var(--font-sans);
    font-size: var(--text-xl);
    font-weight: 700;
    line-height: 1;
    color: var(--heading-color);
    font-variant-numeric: tabular-nums;
  }
  .tile__wd,
  .tile__mo,
  .tile__more {
    font-family: var(--font-sans);
    font-size: var(--text-2xs);
    font-weight: 600;
    letter-spacing: var(--tracking-l);
    text-transform: uppercase;
    line-height: 1.25;
  }
  .tile__wd {
    color: var(--heading-color);
  }
  .tile__mo,
  .tile__more {
    color: var(--text-faint);
  }
  .tile__things {
    display: grid;
    gap: var(--space-xs);
    margin: 0;
    padding: 0;
    list-style: none;
    min-inline-size: 0;
  }
  .tile__thing {
    display: grid;
    gap: var(--space-2xs);
    min-inline-size: 0;
    font-size: var(--text-s);
    overflow-wrap: anywhere;
  }
  /* The place leads (ADR-227): whole, in two lines before an ellipsis. */
  .tile__place {
    font-size: var(--text-s);
    font-weight: 600;
    color: var(--heading-color);
    overflow-wrap: anywhere;
  }
  .tile__meta {
    display: flex;
    flex-wrap: nowrap;
    align-items: flex-start;
    column-gap: var(--space-xs);
    font-size: var(--text-xs);
    line-height: 1.4;
    color: var(--text-muted);
  }
  .tile__meta :global(.mark) {
    margin-block-start: 0.1em;
  }
  /* The separator lives inside a clipped leading inset so when the time wraps
     onto its own line no orphan leading «·» ever appears. */
  .tile__words {
    --_sep: 0.875em;
    flex: 1;
    min-inline-size: 0;
    display: flex;
    flex-wrap: wrap;
    margin-inline-start: calc(-1 * var(--_sep));
    clip-path: inset(0 0 0 var(--_sep));
  }
  .tile__words > * {
    position: relative;
    padding-inline-start: var(--_sep);
  }
  .tile__when {
    white-space: nowrap;
  }
  .tile__when::before {
    content: '·';
    position: absolute;
    inset-inline-start: 0;
    inline-size: var(--_sep);
    text-align: center;
  }
  /* WIDE: compact, crisp bordered day cards that keep Coming up + The season visible together. */
  .tile--card {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto auto;
    grid-template-areas: 'date' 'things' 'more' 'falta';
    align-items: stretch;
    gap: var(--space-xs);
    padding: var(--space-s) var(--space-m);
  }
  @media (hover: hover) and (pointer: fine) {
    .tile--card:hover {
      border-color: var(--border-color-light);
      box-shadow: var(--box-shadow-1);
    }
  }
  .tile--card .tile__date {
    grid-area: date;
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-m);
    color: inherit;
    text-decoration: none;
    transition: background var(--transition);
  }
  @media (hover: hover) and (pointer: fine) {
    .tile--card a.tile__date:hover {
      background: color-mix(in oklch, var(--text-color) 5%, transparent);
      text-decoration: none;
    }
    .tile--card a.tile__date:active {
      background: color-mix(in oklch, var(--text-color) 8%, transparent);
    }
  }
  .tile--card .tile__things {
    grid-area: things;
  }
  /* A day of many (ADR-237): one line, the size of a place. */
  .tile__many {
    margin: 0;
    font-size: var(--text-m);
    color: var(--heading-color);
    overflow-wrap: anywhere;
  }
  .tile--card .tile__rowlink--many {
    grid-area: things;
    align-content: start;
  }
  .tile--card .tile__more {
    grid-area: more;
    align-self: start;
  }
  .tile__more--link {
    justify-self: start;
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-s);
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  @media (hover: hover) and (pointer: fine) {
    .tile__more--link:hover {
      background: color-mix(in oklch, var(--text-color) 5%, transparent);
      color: var(--text-color);
      text-decoration: none;
    }
  }
  .tile--card .tile__falta {
    grid-area: falta;
    grid-column: 1 / -1;
  }
  .tile__things--rows {
    gap: var(--space-xs);
    align-content: start;
  }
  .tile--single .tile__things--rows {
    align-content: stretch;
  }
  .tile--single .tile__row {
    display: grid;
  }
  .tile__rowlink {
    display: grid;
    align-content: start;
    gap: var(--space-2xs);
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-m);
    color: inherit;
    text-decoration: none;
    transition: background var(--transition);
  }
  @media (hover: hover) and (pointer: fine) {
    a.tile__rowlink:hover {
      background: color-mix(in oklch, var(--text-color) 5%, transparent);
      text-decoration: none;
    }
    a.tile__rowlink:active {
      background: color-mix(in oklch, var(--text-color) 8%, transparent);
    }
  }
  /* The strip's tile (phone and the one column): the date and each thing are
     their own doors, 44 px to a finger, the drawing unchanged. */
  .tile--strip a.tile__date {
    justify-self: start;
    min-block-size: var(--touch-target);
    color: inherit;
    text-decoration: none;
  }
  .tile--strip .tile__rowlink {
    min-block-size: var(--touch-target);
  }
  .tile--strip a.tile__rowlink:active,
  .tile--strip a.tile__date:active {
    background: color-mix(in oklch, var(--text-color) 8%, transparent);
  }
  .tile__falta {
    grid-column: 2 / -1;
    display: flex;
    align-items: center;
    margin: 0;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .tile--urgent .tile__falta {
    color: var(--missing-ink);
  }
  /* Under the strip: the one amber line with its verb, and the grey figure
     of the rest with the Agenda's door (ADR-227). */
  /* What a date asks for is a row in the soft box of «Te espera» (Marco,
     23-11-2026): tinted, no edge; the one that is due is the screen's one
     orange row. */
  .coming__open {
    display: grid;
    gap: var(--space-xs);
    margin-block-start: var(--space-s);
  }
  .coming__line {
    margin: 0;
    padding: var(--space-2xs) 0;
    border-radius: var(--radius-m);
    background: transparent;
    font-size: var(--text-s);
    color: var(--text-muted);
  }
  /* Inline, so a line that breaks in two keeps its dot on the first. */
  .coming__line .missing-dot {
    vertical-align: 0.05em;
    margin-inline-end: var(--space-xs);
  }
  .coming__line--door {
    padding: 0;
  }
  .coming__door {
    display: flex;
    align-items: first baseline;
    gap: var(--space-xs);
    min-block-size: var(--touch-target);
    margin: 0;
    padding: var(--space-xs) 0;
    border-radius: var(--radius-m);
    color: var(--text-muted);
    font-weight: 400;
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .coming__door .missing-dot {
    flex: none;
    margin-inline-end: 0;
  }
  .coming__door-text {
    flex: 1 1 auto;
    min-inline-size: 0;
    text-wrap: balance;
  }
  .coming__door-go {
    flex: none;
    margin-inline-start: auto;
    color: var(--text-color);
    font-weight: 500;
    white-space: nowrap;
  }
  .coming__line--urgent {
    padding: var(--space-xs) var(--space-s);
    color: var(--missing-ink);
    background: var(--signal-urgent-wash);
    font-weight: var(--signal-urgent-weight);
  }
  .coming__line--urgent.coming__line--door {
    padding: 0;
  }
  .coming__door--urgent {
    padding: var(--space-xs) var(--space-s);
  }
  .coming__door--urgent,
  .coming__door--urgent .coming__door-go {
    color: var(--missing-ink);
    font-weight: var(--signal-urgent-weight);
  }
  @media (hover: hover) {
    .coming__door:hover {
      background: color-mix(in oklch, currentColor 6%, transparent);
      color: var(--heading-color);
      text-decoration: none;
    }
    .coming__door--urgent:hover {
      color: var(--missing-ink);
    }
  }
  .coming__far {
    display: inline-block;
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-m);
    color: inherit;
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  @media (hover: hover) {
    .coming__far:hover {
      background: color-mix(in oklch, var(--text-color) 4%, transparent);
      color: var(--text-color);
      text-decoration: none;
    }
  }

  .coming__head-door {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
  }

  /* THE PHONE: full-bleed snap carousel with cards sized to read a full city
     and a second show cleanly (`min(14rem, 78%)`), showing 1.6 cards at 390px
     without a fade mask cutting text in half. */
  @media (max-width: 47.999rem) {
    .coming__strip {
      --coming-card: min(14rem, 78%);
      display: flex;
      gap: var(--space-s);
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scroll-padding-inline: var(--shell-gutter);
      scrollbar-width: none;
      touch-action: manipulation;
      padding-block: var(--space-2xs);
      padding-inline: var(--shell-gutter);
      margin-block: calc(-1 * var(--space-2xs));
      margin-inline: calc(-1 * var(--shell-gutter));
    }
    .coming__strip::-webkit-scrollbar {
      display: none;
    }
    @media (prefers-reduced-motion: no-preference) {
      .coming__strip {
        scroll-behavior: smooth;
      }
    }
    .coming__cell {
      flex: 0 0 var(--coming-card);
      scroll-snap-align: start;
    }
    .coming__cell:only-child {
      flex-basis: 100%;
    }
    .tile {
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m) var(--space-m);
    }
    .tile--strip {
      grid-template-rows: auto 1fr auto;
      border-color: var(--border-color-dark);
    }
    .tile--strip a.tile__date {
      position: relative;
      min-block-size: 0;
      padding-block: var(--space-xs);
    }
    .tile--strip a.tile__date::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
    }
    .tile__things {
      gap: 0;
      align-content: start;
    }
    .tile__thing + .tile__thing {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .tile--strip .tile__rowlink {
      align-content: center;
      gap: 0;
      padding-block: var(--space-xs);
      margin-block: 0;
    }
    .tile__place {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      overflow-wrap: break-word;
      line-height: 1.3;
      text-wrap: balance;
    }
    .tile__falta {
      grid-column: 1 / -1;
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .coming__open {
      margin-block-start: var(--space-s);
    }
  }
  }
</style>
