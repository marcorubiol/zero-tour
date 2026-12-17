<script lang="ts" module>
  import type { StatusTone } from '$lib/performance';

  /** One box of the stub: a name and whether it is filled (shared with PerfReadyBand). */
  export interface PassBox {
    id: string;
    label: string;
    done: boolean;
    /** Open and with hurry: the only box drawn in amber. */
    urgent?: boolean;
  }

  /** One thing the stub still asks for, with the verb that settles it. */
  export interface PassLine {
    id: string;
    text: string;
    /** A quiet fact after the text: a day, since when. */
    meta?: string;
    /** Open and with hurry: amber row, with `reason` under the text. */
    urgent?: boolean;
    reason?: string;
    verbs: PassVerb[];
    /** A thing of the project's own (ADR-221): a box instead of a verb, and
        the text opens «Hecho» / «Aquí no hace falta». */
    hand?: { onDone: () => void; onNa: () => void; busy?: boolean };
  }

  /** A hand thing already closed here: its name, who and when (or «aquí no»), and the way back. */
  export interface PassClosed {
    id: string;
    text: string;
    meta?: string;
    onReopen: () => void;
    busy?: boolean;
  }

  export interface PassVerb {
    label: string;
    onclick?: () => void;
    href?: string;
    disabled?: boolean;
    ariaLabel?: string;
    testid?: string;
  }

  /** An action at the thumb: a place or a call, only when there is data behind it. */
  export interface PassAct {
    id: string;
    label: string;
    ariaLabel?: string;
    href?: string;
    /** «Mapa» is a link that picks the map app (`MapLink`). */
    map?: readonly (string | null | undefined)[];
    /** «Hablar»: a button that opens the board's sheet (ADR-214). */
    onclick?: () => void;
    /** Unread messages, said beside the word; 0 says nothing. */
    count?: number;
    /** The one lead act of the row. */
    lead?: boolean;
    testid?: string;
    /** «Mapa» only: where the chooser says the choice changes (default: Settings). */
    changeIn?: 'settings' | 'here';
  }

  /** The tone's dot on the tag, read off the status tone (never a hex). */
  export function passToneVar(tone: StatusTone): string {
    switch (tone) {
      case 'success':
        return 'var(--signal-done)';
      case 'warning':
        return 'var(--signal-urgent)';
      case 'danger':
        return 'var(--signal-clash)';
      // An «info» status is ink like the rest (S1): blue is only a proposal.
      default:
        return 'var(--surface-focus-faint)';
    }
  }
</script>

<script lang="ts">
  /**
   * RecordPass — the editorial roadsheet pass rendered by `PassSheet` (public
   * shared roadsheet, preview and print). Shares `.on-paper` + tinted
   * `ShowBanner` artwork with `Ficha`, and prints cleanly on plain white paper.
   */
  import type { Snippet } from 'svelte';
  import type { ProjectIdentity } from '$lib/utils/identity';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import { dayParts } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';

  interface Props {
    locale: Locale;
    project: ProjectIdentity | null;
    /** «Función · en 3 días». */
    eyebrow: string;
    /** The state tag. */
    tag: Snippet;
    /** The first (or only) day, ISO. */
    dayIso: string;
    /** The last day of a span, when different from `dayIso`. */
    dayIsoEnd?: string | null;
    /** The hour in the venue's clock; null says «sin hora». */
    time: string | null;
    /** The end of a range, said under the figure. */
    timeEnd?: string | null;
    /** The show (the project's name). */
    show: string | null;
    /** The room and the city, `·` between them: each is a line. */
    place: string;
    /** No hour is no news: omit «sin hora». */
    timeOptional?: boolean;
    /** The piece's name for assistive tech. */
    label?: string | null;
    acts?: readonly PassAct[];
    /** Kept for compatibility with callers passing empty boxes. */
    boxes?: readonly PassBox[];
    /** READ MODE (ADR-224): public shared pass styling and print contract. */
    read?: boolean;
    stubLine?: string | null;
    stubTestid?: string;
    /** The «Mapa» link, so the page can open its chooser from «Cambiar». */
    mapLink?: ReturnType<typeof MapLink> | undefined;
  }

  let {
    locale,
    project,
    eyebrow,
    tag,
    dayIso,
    dayIsoEnd = null,
    time,
    timeEnd = null,
    show,
    place,
    timeOptional = false,
    label = null,
    acts = [],
    read = false,
    stubLine = null,
    stubTestid,
    mapLink = $bindable(),
  }: Props = $props();

  let day = $derived(dayParts(dayIso, locale));
  let dayEnd = $derived(dayIsoEnd && dayIsoEnd !== dayIso ? dayParts(dayIsoEnd, locale) : null);
  let dateLine = $derived(dayEnd ? `${day.short} – ${dayEnd.short}` : day.short);
  let placeLines = $derived(place.split(' · ').filter(Boolean));
</script>

<section class="pass" class:pass--read={read} aria-label={label ?? t('pass.label', locale)} data-testid="record-pass">
  <div class="pass__piece on-paper" style={project ? `--pass-accent: ${accentVarFor(project)}` : undefined}>
    {#if project}
      <div class="pass__art" aria-hidden="true">
        <ShowBanner projectId={project.id} seed={project.slug} accent={accentVarFor(project)} variant="strip" />
      </div>
    {/if}

    <div class="pass__eyeline">
      <span class="pass__eye">
        {#if project}<span class="pass__mark"
            ><IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} icon={project.icon} markMode={project.mark_mode} markUrl={project.mark_url} markStyle={project.mark_style} slug={project.slug} /></span
          >{/if}{eyebrow}
      </span>
      <span class="pass__tag-slot">{@render tag()}</span>
    </div>

    <div class="pass__lead">
      <div class="pass__when">
        {#if time}
          <span class="pass__date">{dateLine}</span>
          <span class="pass__time" data-testid="pass-time">{time}</span>
          {#if timeEnd}<span class="pass__until" data-testid="pass-time-end">{timeEnd}</span>{/if}
        {:else}
          <span class="pass__date" class:pass__date--open={!timeOptional} data-testid={timeOptional ? undefined : 'pass-no-time'}
            >{day.month}{#if dayEnd} – {dayEnd.short}{/if}{#if !timeOptional}{' · '}{t('pass.no_time', locale)}{/if}</span
          >
          <span class="pass__time pass__time--date">{day.big}</span>
        {/if}
      </div>
      <div class="pass__where">
        {#if show}<span class="pass__show">{show}</span>{/if}
        {#if placeLines.length > 0}
          <span class="pass__place">
            {#each placeLines as l, i (i)}<span class="pass__place-line">{l}</span>{/each}
          </span>
        {/if}
      </div>
    </div>

    {#if stubLine}
      <p class="pass__stubline" data-testid={stubTestid}>{stubLine}</p>
    {/if}

    {#if acts.length > 0}
      <nav class="pass__acts" aria-label={t('ahora.actions', locale)} data-testid="pass-acts">
        {#each acts as a (a.id)}
          {#if a.map}
            <MapLink bind:this={mapLink} class="pass__act" parts={a.map} changeIn={a.changeIn ?? 'settings'} testid={a.testid} ariaLabel={a.ariaLabel}><span class="pass__act-word">{a.label}</span></MapLink>
          {:else if a.onclick}
            <button
              type="button"
              class="pass__act"
              class:pass__act--lead={a.lead}
              aria-label={a.ariaLabel}
              data-testid={a.testid}
              onclick={a.onclick}
              ><span class="pass__act-word">{a.label}</span>{#if a.count}<span class="pass__count" data-testid="pass-talk-count">{a.count}</span>{/if}</button
            >
          {:else}
            <a class="pass__act" class:pass__act--lead={a.lead} href={a.href} aria-label={a.ariaLabel} data-testid={a.testid}><span class="pass__act-word">{a.label}</span></a>
          {/if}
        {/each}
      </nav>
    {/if}
  </div>
</section>

<style>
  @layer components {
    .pass {
      inline-size: min(100%, var(--pass-width));
      container-type: inline-size;
    }

    /* Harmonised editorial pass piece: shares `.on-paper` inks with Ficha,
       adds show-tinted background + subtle ShowBanner strip, and prints pure
       white below. */
    .pass__piece {
      position: relative;
      isolation: isolate;
      overflow: clip;
      display: grid;
      gap: var(--space-s);
      padding: var(--space-m);
      border: var(--line-hairline) solid
        color-mix(in oklch, var(--pass-accent, var(--text-color)) 22%, var(--border-color-light));
      border-radius: var(--radius-xl);
      --surface-focus: color-mix(in oklch, var(--pass-accent, var(--text-color)) 7%, var(--bg-ultra-light));
      --surface-focus-faint: var(--text-color);
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
    }
    .pass__art {
      position: absolute;
      inset: 0;
      z-index: -1;
      opacity: 0.26;
      mask-image: linear-gradient(to right, transparent 30%, currentColor);
      pointer-events: none;
    }
    .pass__art :global(.show-banner) {
      block-size: 100%;
      border: 0;
    }

    .pass__eyeline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
    }
    .pass__eye {
      display: flex;
      align-items: center;
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    .pass__mark {
      display: inline-flex;
      flex: none;
      margin-inline-end: var(--space-xs);
    }

    .pass__tag-slot :global(.pass__tag) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
    }
    .pass__tag-slot :global(.pass__tag::before) {
      content: '';
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: var(--radius-50);
      background: var(--pass-tone, var(--surface-focus-faint));
    }

    .pass__lead {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: end;
      gap: var(--space-s) var(--space-m);
    }
    .pass__when {
      display: grid;
      gap: var(--space-2xs);
    }
    .pass__date {
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    .pass__date--open {
      color: var(--surface-focus-ink);
    }
    .pass__time {
      font-family: var(--heading-font-family);
      font-weight: var(--heading-font-weight);
      letter-spacing: var(--heading-letter-spacing);
      font-size: var(--display-pass-fit);
      line-height: 1;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pass__time--date {
      font-size: var(--display-pass-day) /* headline: the day in the hour's place, never both */;
    }
    .pass__until {
      font-size: var(--text-s);
      color: var(--surface-focus-ink);
    }
    .pass__where {
      display: grid;
      justify-items: end;
      gap: var(--space-2xs);
      text-align: end;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .pass__show {
      font-family: var(--heading-font-family);
      font-weight: var(--heading-font-weight);
      letter-spacing: var(--heading-letter-spacing);
      font-size: var(--display-pass-show) /* headline: the pass's show under its hour (brief ficha-pase) */;
      line-height: 1.1;
      text-wrap: balance;
    }
    .pass__place {
      display: grid;
      gap: var(--line);
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    .pass__place-line {
      display: block;
    }
    .pass__stubline {
      margin: 0;
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }

    .pass__acts {
      display: flex;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
    }
    .pass__acts :global(.pass__act) {
      flex: 1 1 0;
      min-inline-size: 0;
      min-block-size: max(2.75rem, var(--touch-target));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius);
      background: var(--surface-focus-act);
      color: var(--surface-focus-ink);
      font-size: var(--text-m);
      font-weight: 500;
      text-decoration: none;
      transition: background var(--transition);
    }
    .pass__act-word {
      min-inline-size: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @media (hover: hover) {
      .pass__acts :global(.pass__act:hover) {
        background: var(--surface-focus-act-hover);
      }
    }
    button.pass__act {
      gap: var(--space-xs);
      font: inherit;
      font-size: var(--text-m);
      font-weight: 500;
      cursor: pointer;
    }
    .pass__acts .pass__act--lead {
      border-color: transparent;
      background: var(--fill-ink, var(--heading-color));
      color: var(--bg-ultra-light);
    }
    @media (hover: hover) {
      .pass__acts .pass__act--lead:hover {
        border-color: transparent;
        background: var(--fill-ink, var(--heading-color));
        color: var(--bg-ultra-light);
      }
    }
    .pass__count {
      display: inline-grid;
      place-items: center;
      min-inline-size: 1.25rem;
      padding-inline: var(--space-2xs);
      border-radius: var(--radius-xs);
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
    }

    @media print {
      .pass--read {
        inline-size: 100%;
      }
      .pass--read .pass__piece {
        --surface-focus: Canvas;
        --surface-focus-ink: CanvasText;
        --surface-focus-muted: color-mix(in srgb, CanvasText 70%, Canvas);
        --surface-focus-faint: color-mix(in srgb, CanvasText 50%, Canvas);
        --surface-focus-rule: color-mix(in srgb, CanvasText 35%, Canvas);
        --identity-tint-base: Canvas;
        border: var(--line-hairline) solid CanvasText;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .pass--read .pass__acts,
      .pass__art {
        display: none;
      }
    }
  }
</style>
