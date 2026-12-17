<script module lang="ts">
  /**
   * THE DECISIONS DRAWER (ADR-080 §4) — one row per call to make, opened by
   * `3 to decide · 1 urgent` in the Planner's meta line.
   *
   * It used to be a BAND with a head of its own and a stacked «A ─ or ─ B»
   * card per decision: a second header above the page's header, and a
   * screenful of card for three facts. Marco's prototype reads it as a LIST —
   * the day, the sentence, the deadline, and the two options as chips
   * underneath — so that is what this draws now. The toggle is not in here at
   * all: it lives in the meta line, where the count already is.
   *
   * The quiet tier keeps its own heading (`also busy · nothing to decide`).
   * A concurrence is SEEN and never counted (§3), so it cannot sit in the same
   * list as the calls — but it has no cell mark either, so this is its only
   * surface in the whole app.
   *
   * Pure presentation: the page owns the feeds, the engine ($lib/planner
   * decisionsFor), the scope filtering and the write mutations.
   */

  /** One side of a decision, display-ready. */
  export type DecisionOptionVM = {
    /** Performance id — the PATCH target. */
    id: string;
    project: string;
    /** CSS color value (accent var) for the project monogram. */
    accent: string;
    initials: string | null;
    icon?: string | null;
    markMode?: string | null;
    markUrl?: string | null;
    markStyle?: string | null;
    slug?: string | null;
    venue: string;
    city: string | null;
    time: string | null;
    statusLabel: string;
    hold: boolean;
    confirmed: boolean;
  };

  export type DecisionVM = {
    id: string;
    /** YYYY-MM-DD. */
    day: string;
    level: 'people' | 'double';
    kind: 'choose' | 'release';
    urgent: boolean;
    /** YYYY-MM-DD or null (no notice anywhere — never urgent). */
    decideBy: string | null;
    /** Resolved person names ('people' level). */
    people: string[];
    /** The space of its project: a 'double' names the project in that
        space's trade (tarea 142). */
    workspaceId: string | null;
    a: DecisionOptionVM;
    b: DecisionOptionVM;
  };

  /** A quiet same-day pair (ADR-080 §3) — seen, never counted. */
  export type ConcurrenceVM = {
    id: string;
    day: string;
    /** The spaces of the two sides: one trade when they share it (tarea 142). */
    workspaceIds: [string | null, string | null];
    a: Pick<DecisionOptionVM, 'venue' | 'project' | 'accent' | 'initials' | 'icon' | 'markMode' | 'markUrl' | 'markStyle' | 'slug'>;
    b: Pick<DecisionOptionVM, 'venue' | 'project' | 'accent' | 'initials' | 'icon' | 'markMode' | 'markUrl' | 'markStyle' | 'slug'>;
  };
  import { t, tradeFor, type Locale } from '$lib/i18n';

  /**
   * The sentence, split around the ONE bold term.
   *
   * The bold word is the whole point of the row: the person who is in both,
   * Interpolating it into a
   * translated string and then bolding it afterwards would mean either HTML
   * in the dictionary or a regex over a sentence that reads differently in
   * three languages. Instead the key is asked for its own shape with a
   * sentinel and the caller splits on it — so a translator can put the name
   * wherever their grammar wants it.
   */
  const CUT = '\u0000';
  export function decisionSentence(
    d: DecisionVM,
    locale: Locale,
  ): { pre: string; bold: string | null; post: string } {
    if (d.level === 'people' && d.people.length > 0) {
      const parts = t('planner.dec_row_people', locale, { people: CUT }).split(CUT);
      return { pre: parts[0] ?? '', bold: d.people.join(', '), post: parts[1] ?? '' };
    }
    return { pre: t('planner.dec_double_reason', locale, undefined, tradeFor(d.workspaceId)), bold: null, post: '' };
  }

  /** The same sentence as one string — for a surface with no bold (the
      agenda's decision header). One writer, so the two cannot drift. */
  export function decisionText(d: DecisionVM, locale: Locale): string {
    const s = decisionSentence(d, locale);
    return `${s.pre}${s.bold ?? ''}${s.post}`;
  }
</script>

<script lang="ts">
  import { localeDayMonth, viewerTimeZone } from '$lib/datetime';
  import { dayKeyInTz } from '$lib/planner';
  import { holdDeadlineLabel } from '$lib/performance';
  import IdentityMark from '$lib/components/IdentityMark.svelte';

  interface Props {
    decisions: DecisionVM[];
    concurrences: ConcurrenceVM[];
    /** The meta line's toggle owns this. */
    open: boolean;
    /** Confirm this performance (PATCH status → confirmed). */
    onConfirm: (perfId: string) => void;
    /** Performance id with a write in flight (disables its buttons). */
    pendingId: string | null;
    locale: Locale;
    /** BCP-47 tag for date formatting (en-GB / es-ES / ca-ES). */
    localeTag: string;
    /** DOM id — the meta toggle's `aria-controls` target. */
    id?: string;
    /** Take me to that day. The `›` on every row. */
    onJump?: (iso: string) => void;
  }

  let {
    decisions,
    concurrences,
    open,
    onConfirm,
    pendingId,
    locale,
    localeTag,
    id = 'cal-decisions',
    onJump,
  }: Props = $props();

  const todayIso = dayKeyInTz(new Date().toISOString(), viewerTimeZone());
  /** The deadline, or the honest absence of one. Never invented. A weekday
      only inside the coming week; past it, the date; gone, how long ago. */
  /** Both sides in one trade speak it; two trades keep the screen's voice. */
  function pairVoice(c: ConcurrenceVM) {
    const [a, b] = c.workspaceIds.map(tradeFor);
    return a === b ? a : undefined;
  }
  function when(d: DecisionVM): string {
    return d.decideBy
      ? holdDeadlineLabel(d.decideBy, todayIso, locale, localeTag)
      : t('planner.dec_row_no_deadline', locale);
  }
</script>

{#if open && (decisions.length > 0 || concurrences.length > 0)}
  <div class="dec" {id}>
    {#each decisions as d (d.id)}
      {@const s = decisionSentence(d, locale)}
      <div class="dec__row" class:dec__row--urgent={d.urgent}>
        <button type="button" class="dec__day hit" onclick={() => onJump?.(d.day)}
          >{localeDayMonth(d.day, localeTag)} <i aria-hidden="true">›</i></button
        >
        <p class="dec__say">
          {s.pre}{#if s.bold}<b>{s.bold}</b>{/if}{s.post}
        </p>
        <span class="dec__when">{when(d)}</span>
        <div class="dec__opts">
          {#each [d.a, d.b] as o (o.id)}
            <span class="dec__opt">
              <IdentityMark mini accent={o.accent} name={o.project} initials={o.initials} icon={o.icon} markMode={o.markMode} markUrl={o.markUrl} markStyle={o.markStyle} slug={o.slug} />
              <span class="dec__venue">{o.venue}</span>
              {#if o.time}<span class="dec__time">{o.time}</span>{/if}
              <button
                type="button"
                class="dec__do hit"
                disabled={pendingId === o.id}
                onclick={() => onConfirm(o.id)}>{t('planner.dec_confirm_short', locale)}</button
              >
            </span>
          {/each}
        </div>
      </div>
    {/each}

    {#if concurrences.length > 0}
      <p class="dec__quiet">{t('planner.dec_also_busy', locale)}</p>
      {#each concurrences as c (c.id)}
        <div class="dec__row dec__row--quiet">
          <button type="button" class="dec__day hit" onclick={() => onJump?.(c.day)}
            >{localeDayMonth(c.day, localeTag)} <i aria-hidden="true">›</i></button
          >
          <div class="dec__opts dec__opts--inline">
            {#each [c.a, c.b] as o, oi (oi)}
              <span class="dec__opt">
                <IdentityMark mini accent={o.accent} name={o.project} initials={o.initials} icon={o.icon} markMode={o.markMode} markUrl={o.markUrl} markStyle={o.markStyle} slug={o.slug} />
                <span class="dec__venue">{o.venue}</span>
              </span>
            {/each}
          </div>
          <span class="dec__when">{t('planner.dec_no_one_in_both', locale, undefined, pairVoice(c))}</span>
        </div>
      {/each}
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .dec {
      container-type: inline-size;
      margin-block: var(--space-xs) var(--space-s);
    }
    /* IN A NARROW COLUMN (the season's side, a phone) the deadline drops
       under the sentence instead of squeezing it into a ribbon, and the day
       keeps only the width it needs. Measured on the element (ADR-095 §8). */
    @container (max-width: 30rem) {
      .dec .dec__row {
        grid-template-columns: 4.5rem minmax(0, 1fr);
      }
      .dec .dec__opts {
        grid-column: 1 / -1;
      }
      .dec .dec__opts--inline {
        grid-column: 2;
      }
      .dec .dec__when {
        grid-column: 2;
        justify-self: start;
        max-inline-size: none;
        text-align: start;
      }
    }
    /* THE ROW IS A SENTENCE ACROSS THE PAGE: when, what, by when — with the
       two options on their own line under it, because they are the EVIDENCE
       and not the claim. A grid, so the three fields line up down the list
       however long any one of them runs. */
    /* Each decision in the soft box of «Te espera» (Marco, 23-11-2026). */
    .dec__row {
      display: grid;
      grid-template-columns: 5.5rem minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      padding: var(--space-s);
      border-radius: var(--radius-m);
      background: var(--bg-box);
    }
    .dec__row + .dec__row {
      margin-block-start: var(--space-xs);
    }
    /* The day is a door, and it says so with the one glyph this app uses for
       «through here». */
    .dec__day {
      padding: 0;
      border: 0;
      background: none;
      text-align: start;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
    }
    .dec__day i {
      font-style: normal;
      margin-inline-start: var(--space-2xs);
    }
    @media (hover: hover) {
      .dec__day:hover {
        color: var(--text-color);
      }
    }
    .dec__row--urgent .dec__day {
      color: var(--signal-urgent-strong);
    }
    .dec__say {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.35;
      color: var(--text-color);
    }
    .dec__say b {
      font-weight: 600;
    }
    .dec__when {
      justify-self: end;
      font-size: var(--text-xs);
      color: var(--text-muted);
      /* «venció hace 18 días» is three words: in a narrow column it turns a
         line instead of squeezing the sentence beside it into a ribbon. */
      max-inline-size: 8rem;
      text-align: end;
    }
    /* A running clock is the one thing on this row that is not a maybe. */
    .dec__row--urgent .dec__when {
      color: var(--signal-urgent-strong);
    }
    /* Two options, one width (diseño B9): a ragged right edge made the pair
       read as two different kinds of thing. */
    .dec__opts {
      grid-column: 2 / -1;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
      gap: var(--space-xs);
      margin-block-start: var(--space-2xs);
    }
    .dec__opts--inline {
      grid-column: 2;
      margin-block-start: 0;
    }
    .dec__opt {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      min-inline-size: 0;
    }
    /* The pack never yields (identity norm): at 1280 the flex row squeezed
       the monogram into the name («ZECTeatro Pradillo», diseño M10). */
    .dec__opt > :global(.mark) {
      flex: none;
    }
    .dec__venue {
      font-size: var(--text-s);
      color: var(--text-color);
      flex: 1 1 5rem;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .dec__time {
      font-size: var(--text-xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .dec__do {
      padding: 0;
      border: 0;
      background: none;
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
      font-weight: 500;
      margin-inline-start: auto;
      min-block-size: var(--control-size-xs);
    }
    @media (hover: hover) {
      .dec__do:hover {
        color: var(--text-color);
      }
    }
    .dec__do:disabled {
      cursor: default;
      opacity: 0.5;
    }
    /* SEEN, NEVER COUNTED (ADR-080 §3). Its own heading, so it can never be
       read as a fourth call to make. */
    .dec__quiet {
      margin: var(--space-s) 0 0;
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    /* Seen, never counted: it asks nothing, so it has no box. */
    .dec__row--quiet {
      padding-inline: 0;
      background: none;
    }
  }
</style>
