<script lang="ts">
  /**
   * The rail: the clock (the way home), calm and the pulse. You left its foot
   * for the end of the search field (tarea 227), and nothing took your place.
   * Since tarea 132 it holds nothing else: the
   * search and the scope live in the frame's one field (ADR-202 § 12), whose
   * palette lists the saved scopes and the recents. Narrower for it
   * (`--rail-width`).
   *
   * Only beside the page, from 48 rem. On a phone there is no rail since
   * ADR-202 § 10: the clock and calm went to the top bar, the pulse is Hoy's
   * piece, and the sheet that hung from the clock is gone.
   */
  import { localeWeekdayLong, localeMonthShort, localDayISO } from '$lib/datetime';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import CalmMark from './CalmMark.svelte';
  import HearMark from './HearMark.svelte';
  import ClockFigures from './ClockFigures.svelte';
  import RailPulse from './RailPulse.svelte';
  import ConceptHint from '$lib/components/ConceptHint.svelte';

  interface Props {
    /** THE SHELL'S ONE CLOCK, ticking in the layout: on a phone the same
        time is drawn in the top bar, and two timers could disagree about
        the minute. `clockTime` is its HH:MM, formatted once for both. */
    clockNow: Date;
    clockTime: string;
    /** In Settings the pulse (Ahora / Siguiente) says nothing about what is
        on screen: you came to change one thing, not to plan. */
    inSettings?: boolean;
  }

  let { clockNow, clockTime, inSettings = false }: Props = $props();

  // Session locale — feeds both Intl (rail clock) and the dictionary (lens
  // labels). /app is client-only (ssr = false), so navigator is safe at init.
  const locale = appLocale();

  // Rule 5 (ADR-303), as the phone's bar: the weekday in the clock's own
  // face, upright, and the day and month under it in the margin's voice.
  let clockWeekday = $derived(localeWeekdayLong(localDayISO(clockNow), LOCALE_TAG[locale]));
  let clockDay = $derived(`${clockNow.getDate()} ${localeMonthShort(localDayISO(clockNow), LOCALE_TAG[locale])}`);
</script>

<aside id="shell-rail" class="shell__side" aria-label={t('shell.rail_aria', locale)}>
  <div class="side-clock">
    <!-- THE CLOCK IS THE WAY HOME. It took the door the wordmark used to
         hold: «here, now» is already what it says, and a clock you can press
         to get back to the top of the app is a smaller promise than a logo
         that navigates. -->
    <a class="side-clock__now" href="/app/today" aria-label={t('lens.desk', locale)}>
      <time class="side-clock__time" datetime={clockTime}><ClockFigures time={clockTime} /></time>
      <p class="side-clock__date"><b>{clockWeekday}</b><span>{clockDay}</span></p>
    </a>
    <!-- «Oír el día» (tarea 215), only while Hoy has a day to say: under
         Calm, at the end of the date it says. The row has no room beside
         Calm, and a row of its own would move the rail between lenses. -->
    <span class="side-hear"><HearMark /></span>
    <!-- Calm and its «i» are one thing at the clock's other end. -->
    <span class="side-calm-row">
      <!-- The mark, the same as the phone's top bar (ADR-202 § 11). -->
      <CalmMark />
      <ConceptHint concept="calm" />
    </span>
  </div>
  <!-- THE PULSE reads the clock's own tick: one timer in the rail, and the
       two can never disagree about what minute it is. Stays on every lens
       (Hoy included) so the rail keeps consistent furniture across the app. -->
  {#if !inSettings}
    <RailPulse now={clockNow} {locale} />
  {/if}
</aside>

<style>
  /* ── the rail: clock, calm, pulse (tarea 132, 227). The scopes it listed
     since Scope v2 live in the frame's field and its palette now. */
  .shell__side {
    inline-size: var(--rail-width);
    display: flex;
    flex-direction: column;
    gap: var(--space-l);
    /* No top padding: the clock block owns the top offset so it can match
       the header's wordmark exactly (see .side-clock). */
    padding-block: 0 var(--space-l);
    padding-inline: var(--space-m);
  }
  /* Only where there is room for it: on a phone there is no rail. */
  @media (max-width: 47.999rem) {
    .shell__side {
      display: none;
    }
  }
  @media (min-width: 48rem) {
    .shell__side {
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      grid-column: 1;
      grid-row: 1 / -1;
      position: sticky;
      inset-block-start: 0;
      align-self: start;
      z-index: var(--z-sticky);
      min-block-size: 100vh;
    }
  }
  /* The clock in its column and calm in its own beside it: nothing laid
     over the time or the date. The day reads under the time in two lines
     (rule 5), so it needs no width calm would take. */
  .side-clock {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    column-gap: var(--space-xs);
    padding-inline: var(--space-xs);
    padding-block-start: var(--space-s);
  }
  .side-clock__now {
    grid-area: 1 / 1;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    text-decoration: none;
    color: inherit;
  }
  @media (hover: hover) {
    .side-clock__now:hover .side-clock__time {
      color: var(--text-color);
    }
  }
  .side-calm-row {
    grid-area: 1 / 2;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
    /* The «i» reaches the row's whole height, Calma's: no dead band above
       or below the ring (29-11). */
    --hint-reach: var(--control-size-s);
  }
  .side-hear {
    grid-area: 1 / 2;
    align-self: end;
    justify-self: end;
    display: inline-flex;
  }
  .side-hear:empty {
    display: none;
  }
  /* Rule 5 (design-system.md): the clock is the largest display figure
     outside the filled piece, matching the mobile top bar in Newsreader. */
  .side-clock__time {
    font-family: var(--font-display);
    font-size: var(--display-tile);
    font-weight: var(--heading-font-weight);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    letter-spacing: var(--heading-letter-spacing);
    color: var(--heading-color);
  }
  /* The weekday over the date, one line each: a long weekday («miércoles»)
     is cut at the column, never folded. */
  .side-clock__date {
    display: grid;
    gap: var(--space-2xs);
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    line-height: var(--display-line-height);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .side-clock__date > * {
    min-inline-size: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  /* THE DAY HAS A VOICE (ADR-303): the weekday in the clock's face, upright
     (a slant is a doubt, rule 18). */
  .side-clock__date b {
    font-family: var(--font-display);
    font-size: var(--text-l);
    font-weight: 400;
    letter-spacing: normal;
    line-height: 1;
    text-transform: none;
    color: var(--heading-color);
  }
</style>
