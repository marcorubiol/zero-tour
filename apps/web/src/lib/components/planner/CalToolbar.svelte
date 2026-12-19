<script lang="ts">
  /**
   * Planner toolbar — [views] · [lanes] · + · ⋯ (the window's ‹ › Now ride
   * with the title, CalNav, ADR-136); the Board's dial «por espectáculo ·
   * persona» behind its word. Pure presentation: the page
   * owns every piece of state (view/lanes, month window, dialog
   * flags) and the URL-sync semantics; this component only renders values
   * and reports gestures up through callbacks.
   */
  import { tourPreferences } from '$lib/tour-preferences.svelte';
  import TransportIcon from '$lib/components/TransportIcon.svelte';
  import type { Snippet } from 'svelte';
  import Menu from '$lib/components/Menu.svelte';
  import { t, type Locale } from '$lib/i18n';
  import type { LaneAxis } from '$lib/board-route';
  import type { PlannerView } from '$lib/planner';

  interface Props {
    view: PlannerView;
    travelDays?: boolean;
    onTravelDays?: () => void;
    /** The drawings' words (Agenda · Month · Board); calm hides them (S8). */
    views?: boolean;
    laneAxis: LaneAxis;
    /** Blackout entry points hide while availability/team feeds are absent. */
    canBlackout: boolean;
    locale: Locale;
    onSetView: (v: PlannerView) => void;
    onSetLaneAxis: (g: LaneAxis) => void;
    /** Absent: whoever looks cannot write the plan (`/api/performances/access`). */
    onCreate?: () => void;
    /** Absent: no space on screen publishes a calendar feed for them. */
    onFeed?: () => void;
    /** Candidate dates polls (Doodle/When2meet integrated). */
    onPolls?: () => void;
    /** «reading the marks» — the grammar key, one door for every view. */
    onReadMarks: () => void;
    onBlackout: () => void;
    /** Leave the Day for the drawing it was opened from (ADR-155). */
    onCloseDay: () => void;
    /** A drawing's own act after its words (the Agenda's «Plegar» / «Abrir», ADR-332 § 5)… */
    aside?: Snippet;
    /** …ending where the drawing's column ends on a desk (a CSS length), not at the page's edge. */
    asideEnd?: string;
  }

  /** The order the design fixes, and the order the keys follow: four
      drawings of the same rows (ADR-209 + Temporada). The Day is not a word
      of the row (ADR-155): it is the lens on one day, opened from a day of
      any drawing. */
  const VIEW_ORDER = ['agenda', 'month', 'board', 'season'] as const;

  let {
    view,
    views = true,
    travelDays = false,
    onTravelDays,
    laneAxis,
    canBlackout,
    locale,
    onSetView,
    onSetLaneAxis,
    onCreate,
    onFeed,
    onPolls,
    onReadMarks,
    onBlackout,
    onCloseDay,
    aside,
    asideEnd,
  }: Props = $props();

  let compactMobile = $derived(!aside && view !== 'board' && !(view === 'month' && Boolean(onTravelDays)));

</script>

<!-- THE ROW OF VIEWS (ADR-095 § «El encabezado: el título es la fecha»).

     THE ORDER NEVER CHANGES WITH THE STATE: Agenda · Month · Board, the
     same order as the keys 1 2 3 (ADR-209: three drawings, no portada). The
     Day is a lens, not a fourth word (ADR-155): while you are in it, it is
     the lit word at the end of the row, with the × that closes it.

     And the dial is METADATA and looks like it: mono, in this row, right
     behind the last view word, with ONE word of grammar — `Board by scope
     person`. `by` is a preposition, so the row reads as a SENTENCE instead
     of a form. It was a label («Group by») on a row of its own, which is
     what made nine states of the board look like nine views. Two values now,
     not three (ADR-094): workspace and project were both «a thing you
     booked», and the scope bar already owns how many of those you see. -->
{#snippet viewWords()}
  <div
    class="cal__views"
    class:cal__views--calm={!views}
    class:cal__views--lens={view === 'day'}
    role="group"
    aria-label={t('planner.view_label', locale)}
    data-help-step="planner-views"
  >
    {#each views ? VIEW_ORDER : [] as v (v)}
      <button
        type="button"
        class="cal__view viewtabs__tab hit"
        class:cal__view--on={view === v}
        aria-pressed={view === v}
        data-testid={v === 'season' ? 'planner-season-toggle' : undefined}
        title={v === 'season' && view === 'season' ? t('planner.season_close', locale) : undefined}
        onclick={() => (v === 'season' && view === 'season' ? onCloseDay() : onSetView(v))}
        >{t(`planner.view_${v}`, locale)}</button
      >
    {/each}
    {#if view === 'day'}
      <span class="cal__lens">
        <!-- On a phone the zoom's way out is «‹ Back», top left, as on every
             page (ADR-248); the × stays for a desktop's row of views. -->
        <button type="button" class="cal__lens-back" data-testid="day-back" onclick={onCloseDay}
          >{t('ui.back', locale)}</button
        >
        <span class="cal__lens-word" aria-current="page"
          >{t('planner.view_day', locale)}</span
        >
        <button
          type="button"
          class="cal__lens-close hit"
          aria-label={t('planner.day_close', locale)}
          title={t('planner.day_close', locale)}
          onclick={onCloseDay}>×</button
        >
      </span>
    {/if}
  </div>
{/snippet}

<div class="cal__toolbar" class:cal__toolbar--compact={compactMobile}>
  <!-- THE VIEW WORDS OPEN THE ROW, in all five drawings (ADR-136). The
       window's controls went up beside the title they move, so nothing here
       is reserved for a drawing that has no window: the Season's row starts
       where every other row starts. -->
  {#if aside}
    <!-- The drawing's own act keeps to its words and to its column (revisión 220, M7). -->
    <div class="cal__lead" style:--cal-lead={asideEnd}>
      {@render viewWords()}
      <span class="cal__aside">{@render aside()}</span>
    </div>
  {:else}
    {@render viewWords()}
  {/if}

  {#if view === 'board'}
    <span class="cal__dial">
      <span class="cal__dial-by">{t('planner.lanes_label', locale)}</span>
      {#each ['scope', 'person'] as const as g (g)}
        <button
          type="button"
          class="cal__dial-v hit"
          class:cal__dial-v--on={laneAxis === g}
          aria-pressed={laneAxis === g}
          onclick={() => onSetLaneAxis(g)}>{t(`planner.lanes_${g}`, locale)}</button
        >
      {/each}
    </span>
  {/if}

  <div class="cal__spacer"></div>
  {#if view === 'month' && onTravelDays}
    <button type="button" class="cal__add cal__travel hit" aria-pressed={travelDays}
      aria-label={t('planner.travel_days', locale)} title={t('planner.travel_days', locale)} onclick={onTravelDays}>
      <TransportIcon mode="other" /><span class="cal__add-word">{t('planner.travel_days', locale)}</span>
    </button>
  {/if}

  <Menu
    align="end"
    triggerClass="cal__kebab hit"
    label={t('planner.more', locale)}
    items={[
      ...(onCreate ? [{ label: t('palette.new_date', locale), onclick: onCreate }] : []),
      ...(onPolls ? [{ label: t('poll.menu_entry', locale), onclick: onPolls }] : []),
      { label: t('planner.read_marks', locale), onclick: onReadMarks },
      ...(tourPreferences.rules.length ? [{ label: t('planner.tour_restore', locale), onclick: () => tourPreferences.reset() }] : []),
      ...(onFeed ? [{ label: t('planner.feed', locale), onclick: onFeed }] : []),
      ...(canBlackout
        ? [
            {
              label: t('planner.blackout_menu', locale),
              onclick: onBlackout,
            },
          ]
        : []),
    ]}
  >
    {#snippet trigger()}⋯{/snippet}
  </Menu>
</div>

<style>
  @layer components {
    /* A finger's target on touch (móvil #5): 28px squares and 17px words
       were under half of it. The target reaches past them (`.hit`,
       base.css); the squares and the words keep the row's height. */
    .cal__views {
      display: flex;
      align-items: stretch;
      flex-wrap: wrap;
      padding: var(--space-2xs);
      border-radius: var(--radius-l);
      background: var(--bg-light);
    }
    .cal__views:empty {
      display: none;
    }
    .cal__views .cal__view {
      min-block-size: var(--control-size-m);
      margin: 0;
      padding: var(--space-xs) var(--space-m);
      border: var(--line-hairline) solid transparent;
      border-radius: var(--radius-m);
    }
    .cal__views .cal__view--on[aria-pressed='true'] {
      border-color: var(--border-color-light);
      background: var(--bg-ultra-light);
      box-shadow: var(--box-shadow-1);
      font-size: var(--text-m);
      font-weight: 600;
    }
    /* THE DAY IS THE LIT WORD while you are in it, in the lit word's own
       size and ink, and its × is the dial's quiet voice: a way out, not a
       sixth control. */
    .cal__lens {
      padding-inline: var(--space-s);
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
    }
    .cal__lens-word {
      padding-block: var(--space-xs);
      font-family: var(--font-sans);
      font-size: var(--text-m);
      font-style: normal;
      font-weight: 500;
      color: var(--heading-color);
    }
    .cal__lens-close {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
      font-size: var(--text-s);
      line-height: 1;
      color: var(--text-faint);
    }
    @media (hover: hover) {
      .cal__lens-close:hover {
        color: var(--text-color);
      }
    }
    .cal__lens-back {
      display: none;
    }
    @media (max-width: 47.999rem) {
      .cal__lens {
        align-items: center;
        gap: var(--space-m);
      }
      .cal__lens-back {
        display: inline-flex;
        align-items: center;
        min-block-size: var(--touch-target);
        padding: 0;
        border: 0;
        background: none;
        color: var(--text-color);
        font: inherit;
        font-size: var(--text-m);
        cursor: pointer;
      }
      .cal__lens-close {
        display: none;
      }
    }

    .cal__dial {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-s);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .cal__dial-v {
      font: inherit;
      color: inherit;
      background: none;
      padding: var(--space-xs) 0;
      border: 0;
      border-block-end: var(--line) solid transparent;
      cursor: pointer;
    }
    .cal__dial-v--on {
      color: var(--heading-color);
      border-color: currentColor;
    }
    @media (hover: hover) {
      .cal__dial-v:hover {
        color: var(--heading-color);
        border-color: currentColor;
      }
    }
    .cal__dial-v--on { font-weight: 600; }
    /* Toolbar: ‹ month › · today · [projection] · [lanes] · + · ⋯ */
    /* ── THE BAR DOES NOT LIVE IN THE DOCUMENT (2026-08-03) ──────────────
       On a diary of months, changing the drawing meant scrolling back to
       wherever this row had gone — and the head of the book used to load
       history as you approached it, so the journey grew while you made it.
       These controls are chrome, not content: they stick under the shell's
       top bar and are simply always there. Translucency + blur is the
       shell's own voice for a stuck band (.shell__top, .shell__address). */
    .cal__toolbar {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      flex-wrap: wrap;
      position: sticky;
      inset-block-start: var(--header-height);
      z-index: calc(var(--z-sticky) - 1);
      background: color-mix(in oklch, var(--bg) 88%, transparent);
      backdrop-filter: blur(8px);
      padding-block: var(--space-2xs);
    }
    .cal__toolbar:has(:global(.menu)) {
      z-index: var(--z-dropdown);
    }
    .cal__spacer {
      flex: 1;
    }
    /* The words and the drawing's own act, as wide as its column at most:
       the act ends where the column ends, the rest of the row is the spacer's. */
    .cal__lead {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-m);
      flex: 1000 1 auto;
      max-inline-size: var(--cal-lead, none);
      min-inline-size: 0;
    }
    .cal__aside {
      display: flex;
      margin-inline-start: auto;
    }

    .cal__add {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      block-size: var(--control-size-m);
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius);
      background: transparent;
      color: var(--text-color);
      font-size: var(--text-s);
      line-height: 1;
      cursor: pointer;
    }
    .cal__travel { color: var(--calendar-trip-ink); }
    .cal__travel[aria-pressed='true'] {
      background: var(--calendar-trip-ink);
      color: var(--bg);
    }
    .cal__add-word {
      font-weight: 600;
    }
    @media (hover: hover) {
      .cal__add:not([aria-pressed='true']):hover {
        background: var(--bg-hover);
      }
    }
    /* The kebab lives inside `Menu`, so it is reached through its
       `triggerClass` and scoped by this row rather than styled globally. */
    .cal__toolbar :global(.cal__kebab) {
      inline-size: var(--control-size-m);
      block-size: var(--control-size-m);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: var(--bg-ultra-light);
      color: var(--text-faint);
      font-size: var(--text-s);
      line-height: 1;
      cursor: pointer;
    }
    @media (hover: hover) {
      .cal__toolbar :global(.cal__kebab:hover) {
        color: var(--text-color);
        border-color: var(--text-faint);
      }
    }


    @media (max-width: 47.999rem) {
      /* On a 390px phone the 4 view tabs take the full width as one clean
         segmented bar (no wrapping «Temporada» onto a second row), and the
         context action + right-hand buttons sit cleanly on row 2 with real
         touch boxes so zero targets overlap. In Day view (lens mode) the
         compact back control shares one row with the actions. */
      .cal__toolbar {
        row-gap: var(--space-xs);
        column-gap: var(--space-xs);
      }
      .cal__toolbar--compact {
        flex-wrap: nowrap;
      }
      .cal__lead {
        display: contents;
      }
      .cal__views {
        flex: 1 1 100%;
        flex-wrap: nowrap;
        min-inline-size: 0;
        align-self: center;
      }
      .cal__toolbar--compact .cal__views,
      .cal__views--lens {
        flex: 1 1 auto;
      }
      .cal__toolbar--compact .cal__spacer {
        display: none;
      }
      .cal__views .cal__view {
        flex: 1 1 auto;
        min-inline-size: 0;
        min-block-size: var(--control-size-s);
        padding-inline: var(--space-xs);
        font-size: var(--text-xs);
        white-space: nowrap;
      }
      .cal__views .cal__view--on[aria-pressed='true'] {
        font-size: var(--text-xs);
      }
      .cal__travel .cal__add-word { display: none; }
      .cal__aside {
        margin-inline-start: 0;
        margin-inline-end: auto;
      }
      .cal__dial {
        margin-inline-end: auto;
      }
      .cal__add {
        inline-size: auto;
        block-size: var(--control-size-s);
        padding-inline: var(--space-s);
        white-space: nowrap;
        align-self: center;
      }
      /* Without its word it is an icon button: the kebab's box beside it,
         not a bare 16 px glyph. After `.cal__add`, which is the same element at the same weight; single
         class, so the pressed state still wins. */
      .cal__travel {
        inline-size: var(--control-size-s);
        padding: 0;
        justify-content: center;
        border: var(--line-hairline) solid var(--border-color-light);
        background: var(--bg-ultra-light);
      }
      .cal__toolbar :global(.cal__kebab) {
        inline-size: var(--control-size-s);
        block-size: var(--control-size-s);
        align-self: center;
      }
      .cal__spacer {
        flex: 1 1 auto;
      }
      /* IN THE DAY, THE WAY OUT IS THE ×, so on a phone the four drawings
         step aside (Marco, 2026-11-01, ADR-155): the row keeps «‹ Volver». */
      .cal__views--lens > .cal__view {
        display: none;
      }
    }
    @media (pointer: coarse) and (max-width: 47.999rem) {
      .cal__views .cal__view {
        min-block-size: var(--touch-target);
      }
      .cal__add {
        min-block-size: var(--touch-target);
      }
      .cal__toolbar :global(.cal__kebab) {
        inline-size: var(--touch-target);
        block-size: var(--touch-target);
      }
    }
  }
</style>
