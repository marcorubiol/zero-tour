<script lang="ts" module>
  import type { StatusTone } from '$lib/performance';

  /** One box of the stub: a name and whether it is filled. */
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
    /** The one light act of the row (only «Hablar»). */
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
   * RecordPass — the «pase» of a performance's page (ADR-139 p2; brief
   * `ficha-pase`): the filled piece, with its stub inside.
   *
   * The hour or day leads, with the show and place alongside it.
   * A fine rule separates the holder or readiness list from the header.
   * Open items stay hollow, completed items fill, urgency has its own ink.
   *
   * It draws what it is given and derives nothing: boxes and lines come from
   * `performanceReadiness` / `performanceMissing` (`$lib/record-missing`).
   * Buttons wear `--radius`, never a pill.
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
    /** The state tag: a menu trigger for whoever can change it, else a plain tag. */
    tag: Snippet;
    /** The first (or only) day, ISO. The pass writes it itself, without the year. */
    dayIso: string;
    /** The last day of a span (a trip, a two-day press): «sáb 21 nov – lun 23 nov». */
    dayIsoEnd?: string | null;
    /** The hour in the venue's clock; null says «sin hora». */
    time: string | null;
    /** The end of a range, said under the figure («llega 11h40»): a range in
        the figure overflows the piece. */
    timeEnd?: string | null;
    /** The show (the project's name). */
    show: string | null;
    /** The room and the city, `·` between them: each is a line. */
    place: string;
    /** A linked venue: the place opens its record (ADR-164), and is changed in the details. */
    placeHref?: string | null;
    /** Set for whoever edits: the date and the place open the details. */
    onEditDate?: (() => void) | null;
    onEditPlace?: (() => void) | null;
    editDateLabel?: string;
    editPlaceLabel?: string;
    /** Drawn instead of the date while it is being changed in place (ADR-213). */
    dateEdit?: Snippet | null;
    /** Drawn under the lead while the place is being changed in place. */
    placeEdit?: Snippet | null;
    /** «Guardado», said for a moment after a change saved itself. */
    saved?: boolean;
    /** No hour is no news (a trip): the date rules without the amber «sin hora». */
    timeOptional?: boolean;
    /** The piece's name for assistive tech (a performance's by default). */
    label?: string | null;
    acts?: readonly PassAct[];
    boxes: readonly PassBox[];
    /** Open boxes with their verbs; only for whoever can settle them. */
    lines?: readonly PassLine[];
    /** What was closed by hand, said quietly under the list. */
    closed?: readonly PassClosed[];
    /** READ MODE (ADR-224): the pass of someone with no account. Nothing on the
        piece is tappable or asks for anything; the stub is `stubLine`, a single
        line that says whose sheet this is, instead of the boxes. */
    read?: boolean;
    stubLine?: string | null;
    stubTestid?: string;
    /** The «Mapa» link, so the page can open its chooser from «Cambiar». */
    mapLink?: ReturnType<typeof MapLink> | undefined;
    /** H8 (ADR-270): «prep» until the eve, the stub says what is missing;
        «gig» on the day, what is done folds and the acts grow for the thumb. */
    mode?: 'prep' | 'gig';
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
    placeHref = null,
    onEditDate = null,
    onEditPlace = null,
    editDateLabel,
    editPlaceLabel,
    dateEdit = null,
    placeEdit = null,
    saved = false,
    timeOptional = false,
    label = null,
    acts = [],
    boxes,
    lines = [],
    closed = [],
    read = false,
    stubLine = null,
    stubTestid,
    mapLink = $bindable(),
    mode = 'prep',
  }: Props = $props();

  /** The hand row whose «Hecho» / «Aquí no hace falta» is open (one at a time). */
  let expanded = $state<string | null>(null);
  /** On the gig's day what is done folds away (H8): only the open boxes. */
  let shownBoxes = $derived(mode === 'gig' ? boxes.filter((b) => !b.done) : boxes);
  let gigOpen = $state(false);

  let day = $derived(dayParts(dayIso, locale));
  let dayEnd = $derived(dayIsoEnd && dayIsoEnd !== dayIso ? dayParts(dayIsoEnd, locale) : null);
  /** «sáb 21 nov» (a span: «sáb 21 nov – lun 23 nov»), the line over the hour. */
  let dateLine = $derived(dayEnd ? `${day.short} – ${dayEnd.short}` : day.short);
  /** The room and the city, one line each. */
  let placeLines = $derived(place.split(' · ').filter(Boolean));
</script>

{#snippet actsNav()}
    {#if acts.length > 0}
  <nav class="pass__acts" class:pass__acts--gig={mode === 'gig'} aria-label={t('ahora.actions', locale)} data-testid="pass-acts">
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
{/snippet}

<section class="pass" class:pass--read={read} aria-label={label ?? t('pass.label', locale)} data-testid="record-pass">
  <div class="pass__piece" style={project ? `--pass-accent: ${accentVarFor(project)}` : undefined}>
    {#if project}
      <div class="pass__art" aria-hidden="true">
        <ShowBanner seed={project.slug} accent={accentVarFor(project)} variant="strip" />
      </div>
    {/if}
    <div class="pass__eyeline">
      <span class="pass__eye">
        {#if project}<span class="pass__mark"
            ><IdentityMark mini accent={accentVarFor(project)} name={project.name} icon={project.icon} slug={project.slug} /></span
          >{/if}{eyebrow}
      </span>
      <span class="pass__tag-slot"
        >{#if saved}<span class="pass__saved" role="status" data-testid="pass-saved">{t('pass.saved', locale)}</span
          >{/if}{@render tag()}</span
      >
    </div>

    <div class="pass__lead">
      <div class="pass__when">
        {#if dateEdit}
          <span class="pass__date">{@render dateEdit()}</span>
          <span class="pass__time" class:pass__time--date={!time} data-testid={time ? 'pass-time' : 'pass-no-time'}>{time ?? day.big}</span>
          {#if time && timeEnd}<span class="pass__until" data-testid="pass-time-end">{timeEnd}</span>{/if}
        {:else if time}
          <span class="pass__date">
            {#if onEditDate}<button type="button" class="pass__edit pass__edit--date" aria-label={editDateLabel} onclick={onEditDate}>{dateLine}<span class="pass__edit-caret" aria-hidden="true">▾</span></button
              >{:else}{dateLine}{/if}
          </span>
          <span class="pass__time" data-testid="pass-time">{time}</span>
          {#if timeEnd}<span class="pass__until" data-testid="pass-time-end">{timeEnd}</span>{/if}
        {:else}
          <span class="pass__date" class:pass__date--open={!timeOptional} data-testid={timeOptional ? undefined : 'pass-no-time'}
            >{day.month}{#if dayEnd} – {dayEnd.short}{/if}{#if !timeOptional} · {t('pass.no_time', locale)}{/if}</span
          >
          <span class="pass__time pass__time--date">
            {#if onEditDate}<button type="button" class="pass__edit" aria-label={editDateLabel} onclick={onEditDate}>{day.big}<span class="pass__edit-caret pass__edit-caret--big" aria-hidden="true">▾</span></button
              >{:else}{day.big}{/if}
          </span>
        {/if}
      </div>
      <div class="pass__where">
        {#if show}<span class="pass__show">{show}</span>{/if}
        {#if placeLines.length > 0 && !placeEdit}
          <span class="pass__place">
            {#if placeHref}<a class="pass__edit" href={placeHref} data-testid="pass-venue-link"
                ><span class="pass__place-line">{placeLines[0]}</span></a
              >{#if onEditPlace}<button type="button" class="pass__edit" aria-label={editPlaceLabel} onclick={onEditPlace}
                  >{#if placeLines.length > 1}{#each placeLines.slice(1) as l, i (i)}<span class="pass__place-line">{l}</span
                    >{/each}{:else}<span class="pass__place-line">{editPlaceLabel}</span>{/if}</button
                >{:else}{#each placeLines.slice(1) as l, i (i)}<span class="pass__place-line">{l}</span>{/each}{/if}{:else if onEditPlace}<button type="button" class="pass__edit" aria-label={editPlaceLabel} onclick={onEditPlace}
                >{#each placeLines as l, i (i)}<span class="pass__place-line">{l}</span>{/each}</button
              >{:else}{#each placeLines as l, i (i)}<span class="pass__place-line">{l}</span>{/each}{/if}
          </span>
        {:else if placeLines.length === 0 && !placeEdit && onEditPlace}
          <!-- No place yet: the same door, with a verb instead of a name. -->
          <span class="pass__place">
            <button type="button" class="pass__edit pass__edit--open" data-testid="pass-put-place" onclick={onEditPlace}
              >{t('pass.put_place', locale)}</button
            >
          </span>
        {/if}
      </div>
    </div>

    {#if placeEdit}
      <div class="pass__place-edit" data-testid="pass-place-edit">{@render placeEdit()}</div>
    {/if}

    {#if stubLine}
      <p class="pass__stubline" data-testid={stubTestid}>{stubLine}</p>
    {/if}

    {#if mode === 'gig'}
      <!-- THE DAY OF THE GIG (H8, review of 28-11): the four big acts first;
           what is still open folds into one line under them. -->
      {@render actsNav()}
      {#if lines.length > 0}
        <button type="button" class="pass__gig-open" aria-expanded={gigOpen} onclick={() => (gigOpen = !gigOpen)} data-testid="pass-gig-open"
          >{t(lines.length === 1 ? 'pass.gig_open_one' : 'pass.gig_open_n', locale, { n: lines.length })} {gigOpen ? '▴' : '▾'}</button
        >
      {/if}
    {/if}
    {#if mode !== 'gig' ? shownBoxes.length > 0 : gigOpen && lines.length > 0}
      <div class="stub" data-testid="pass-stub">
        <p class="stub__head">
          <!-- «Falta» only when something is: a stub with every box done says it is ready. -->
          <span class="stub__title">{t(boxes.every((b) => b.done) && lines.length === 0 ? 'pass.ready_done' : 'pass.ready', locale)}</span>
        </p>
        <ul class="stub__boxes" role="list">
          {#each shownBoxes as b (b.id)}
            <li class="stub__box" class:stub__box--done={b.done} class:stub__box--urgent={b.urgent} data-box={b.id} data-done={b.done}>
              <span class="stub__mark" aria-hidden="true"></span>
              <span class="stub__name" title={b.label}>{b.label}</span>
              <span class="visually-hidden">{t(b.done ? 'pass.box_done' : 'pass.box_open', locale)}</span>
            </li>
          {/each}
        </ul>
        {#if lines.length > 0}
          <ul class="stub__lines" role="list" data-testid="record-missing">
            {#each lines as line (line.id)}
              {#if line.hand}
                {@const hand = line.hand}
                <li class="stub__line stub__line--hand" class:stub__line--urgent={line.urgent} data-missing={line.id} data-hand="true">
                  <button
                    type="button"
                    class="stub__hand-text"
                    aria-expanded={expanded === line.id}
                    onclick={() => (expanded = expanded === line.id ? null : line.id)}>{line.text}</button
                  >
                  <button
                    type="button"
                    class="stub__check"
                    aria-label={t('pass.hand_done_aria', locale, { name: line.text })}
                    disabled={hand.busy}
                    data-testid="pass-hand-check"
                    onclick={hand.onDone}
                  ></button>
                  {#if line.reason}<span class="stub__reason stub__reason--hand">{line.reason}</span>{/if}
                  {#if expanded === line.id}
                    <span class="stub__hand-more">
                      <button type="button" class="missing__act stub__verb" disabled={hand.busy} onclick={hand.onDone}
                        >{t('pass.hand_done', locale)}</button
                      >
                      <button type="button" class="stub__verb stub__verb--quiet" disabled={hand.busy} onclick={hand.onNa}
                        >{t('pass.hand_na', locale)}</button
                      >
                    </span>
                  {/if}
                </li>
              {:else}
                <li class="stub__line" class:stub__line--urgent={line.urgent} data-missing={line.id}>
                  <span class="stub__text"
                    >{line.text}{#if line.meta}<span class="stub__meta">{line.meta}</span>{/if}{#if line.reason}<span class="stub__reason"
                        >{line.reason}</span
                      >{/if}</span
                  >
                  {#if line.verbs.length > 0}
                    <span class="stub__verbs">
                      {#each line.verbs as v, i (i)}
                        {#if v.href}
                          <a class="missing__act stub__verb" href={v.href} aria-label={v.ariaLabel}>{v.label}</a>
                        {:else}
                          <button type="button" class="missing__act stub__verb" disabled={v.disabled} aria-label={v.ariaLabel} data-testid={v.testid} onclick={v.onclick}
                            >{v.label}</button
                          >
                        {/if}
                      {/each}
                    </span>
                  {/if}
                </li>
              {/if}
            {/each}
          </ul>
        {/if}
      </div>
    {/if}

    {#if closed.length > 0 && mode !== 'gig'}
      <p class="stub__closed pass__closed" data-testid="pass-closed">
        <span class="stub__closed-head">{t('pass.closed', locale)}</span>
        {#each closed as c, i (c.id)}
          {#if i > 0}<span aria-hidden="true"> · </span>{/if}
          <button
            type="button"
            class="stub__reopen"
            disabled={c.busy}
            aria-label={t('pass.hand_reopen_aria', locale, { name: c.text })}
            onclick={c.onReopen}>{c.text}{#if c.meta}<span class="stub__closed-meta">{' '}({c.meta})</span>{/if}</button
          >
        {/each}
      </p>
    {/if}

    {#if mode !== 'gig'}{@render actsNav()}{/if}
  </div>
</section>

<style>
  @layer components {
    /* The pass is a phone's size and does not stretch: 380 px on any screen
       that has them, the whole width on one that has fewer. */
    .pass {
      inline-size: min(100%, var(--pass-width));
      container-type: inline-size;
    }

    /* Harmonised editorial pass piece (Fable spec): tinted paper derived from
       the show's accent + subtle ShowBanner strip, dark-mode automatic via
       theme tokens, and pure white in @media print below. */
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
      --surface-focus-ink: var(--heading-color);
      --surface-focus-muted: var(--text-muted);
      --surface-focus-faint: var(--text-color);
      --surface-focus-rule: var(--border-color-light);
      --surface-focus-act: var(--bg-ultra-light);
      --surface-focus-act-hover: var(--bg-box-hover);
      --surface-focus-scheme: normal;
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

    /* The state, as a tag: quiet on the piece, so the hour and the place
       weigh more than it (the brief's rule). The tone is a dot. */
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
    .pass__tag-slot :global(button.pass__tag) {
      cursor: pointer;
    }
    @media (hover: hover) {
      .pass__tag-slot :global(button.pass__tag:hover) {
        background: var(--surface-focus-act);
      }
    }
    .pass__tag-slot :global(.pass__tag::before) {
      content: '';
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: var(--radius-50);
      background: var(--pass-tone, var(--surface-focus-faint));
    }
    .pass__tag-slot :global(.pass__tag .status-caret) {
      color: var(--surface-focus-faint);
    }

    /* The hour (or the day, with no hour) is the figure; the show sits to
       its right at 30 px and the room and the city under it, a line each. */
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
    /* «Sin hora» is open, not alarming: the ink of the date, with no amber
       (amber is for what has hurry). */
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
    /* The end of a range, under the figure: the date's voice, in its ink. */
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
      line-height: 1.05;
      text-wrap: balance;
    }
    .pass__place {
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .pass__place-line {
      display: block;
    }
    .pass__edit {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: inherit;
      text-transform: inherit;
      letter-spacing: inherit;
      cursor: pointer;
    }
    /* A linked venue: its name opens its record, the city below stays the
       door to change the place; both underline on hover. */
    .pass__place:has(a) .pass__edit {
      display: block;
      text-decoration: none;
    }
    @media (hover: hover) {
      .pass__edit:hover {
        opacity: 0.75;
      }
    }
    /* THE DATE IS A BUTTON AND LOOKS LIKE ONE (P8, revisión 28-11): it was
       the small text «jue, 10 dic», found by accident. A filled chip with
       its caret, the piece's own act fill. */
    .pass__edit--date {
      display: inline-flex;
      min-block-size: var(--touch-target);
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--space-2xs) var(--space-xs);
      border-radius: var(--btn-border-radius);
      background: var(--surface-focus-act);
      color: var(--surface-focus-ink);
    }
    @media (hover: hover) {
      .pass__edit--date:hover {
        text-decoration: none;
        background: var(--surface-focus-act-hover);
      }
    }
    .pass__edit-caret {
      font-size: var(--text-2xs);
    }
    /* The date without an hour is a button too, and says so (Neon M8). */
    .pass__edit-caret--big {
      margin-inline-start: var(--space-xs);
      vertical-align: middle;
      color: var(--surface-focus-muted);
    }
    /* «Poner lugar»: a place still to write reads as one, underlined, in the
       piece's ink. */
    .pass__edit--open {
      color: var(--surface-focus-ink);
      text-decoration: none;
    }

    .pass__saved {
      margin-inline-end: var(--space-s);
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .pass__tag-slot {
      display: inline-flex;
      align-items: center;
    }
    /* Changing the place in place: bare fields on the piece's own ink. */
    .pass__place-edit {
      display: grid;
      gap: var(--space-s);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .pass__place-edit :global(.pass__in),
    .pass__date :global(.pass__in) {
      min-inline-size: 0;
      padding: 0 0 var(--line-hairline);
      border: 0;
      border-block-end: var(--line-hairline) solid var(--surface-focus-rule);
      background: none;
      color: inherit;
      font: inherit;
      color-scheme: var(--surface-focus-scheme);
    }
    .pass__place-edit :global(.pass__in:focus:not(:focus-visible)),
    .pass__date :global(.pass__in:focus:not(:focus-visible)) {
      outline: none;
    }
    .pass__place-edit :global(.pass__in:focus),
    .pass__date :global(.pass__in:focus) {
      border-block-end-color: var(--surface-focus-muted);
    }
    .pass__place-edit :global(.pass__in:focus-visible),
    .pass__date :global(.pass__in:focus-visible) {
      outline: var(--focus-width) solid var(--surface-focus-ink);
      outline-offset: var(--focus-offset);
      border-block-end-color: var(--surface-focus-ink);
    }
    .pass__place-edit :global(.pass__btn) {
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--btn-border-radius);
      background: var(--surface-focus-act);
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    @media (hover: hover) {
      .pass__place-edit :global(.pass__btn:hover) {
        background: var(--surface-focus-act-hover);
      }
    }

    .pass__stubline,
    .stub {
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .pass__stubline {
      margin: 0;
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    /* A read piece with a stub line has its acts right under it, no rule. */
    .pass__stubline + .pass__acts {
      padding-block-start: 0;
      border-block-start: 0;
    }

    .stub {
      display: grid;
      gap: var(--space-xs);
    }
    .stub__head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-s);
      margin: 0;
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    .stub__boxes {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .stub__box {
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .stub__mark {
      block-size: 0.375rem;
      border: var(--line-hairline) solid var(--surface-focus-faint);
      border-radius: var(--radius-xs);
    }
    .stub__box--urgent .stub__mark {
      border-color: var(--signal-urgent-on-focus);
    }
    .stub__box--done .stub__mark {
      border-color: var(--surface-focus-ink);
      background: var(--surface-focus-ink);
    }
    .stub__box--urgent {
      color: var(--signal-urgent-on-focus);
    }
    .stub__name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* Five boxes or more: a name takes two short lines, never «Reserv…»
       (Neon M7). */
    .stub__boxes:has(> :nth-child(5)) .stub__name {
      white-space: normal;
      overflow-wrap: break-word;
      hyphens: auto;
      line-height: 1.15;
    }
    .stub__lines {
      display: grid;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .stub__line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-xs);
      padding-inline-start: var(--space-s);
      border-radius: var(--radius);
      background: color-mix(in oklch, var(--surface-focus-ink) 8%, transparent);
      font-size: var(--text-s);
      color: var(--surface-focus-ink);
    }
    .stub__line--urgent {
      background: color-mix(in oklch, var(--signal-urgent-on-focus) 16%, transparent);
      color: var(--signal-urgent-on-focus);
    }
    .stub__line--hand {
      flex-wrap: wrap;
    }
    .stub__hand-text {
      appearance: none;
      flex: 1;
      min-inline-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    @media (hover: hover) {
      .stub__hand-text:hover {
        opacity: 0.75;
      }
    }
    /* The box: a square with a line, ticked by marking it. A target of 44 px
       around a 1.25 rem square. */
    .stub__check {
      appearance: none;
      flex: none;
      inline-size: 1.5rem;
      block-size: 1.5rem;
      margin: 0.25rem;
      border: var(--line-hairline) solid var(--surface-focus-muted);
      border-radius: var(--radius-xs);
      background: none;
      cursor: pointer;
    }
    .stub__check:hover {
      background: var(--surface-focus-act);
    }
    .stub__hand-more {
      display: flex;
      flex-basis: 100%;
      gap: var(--space-xs);
    }
    .stub__hand-more :global(.stub__verb) {
      flex: 1;
      justify-content: center;
    }
    /* «Aquí no hace falta» is the quiet one of the two: a line, no fill. */
    .stub__verbs :global(.stub__verb--quiet),
    .stub__hand-more :global(.stub__verb--quiet) {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: 2.25rem;
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--btn-border-radius);
      background: none;
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .stub__closed {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .stub__closed-head::after {
      content: ' ';
    }
    .stub__reopen {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .stub__reopen:hover {
        opacity: 0.75;
      }
    }
    .stub__reason--hand {
      flex-basis: 100%;
      order: 1;
    }
    .stub__hand-more {
      order: 2;
    }
    .stub__reason {
      display: block;
      font-size: var(--text-xs);
    }
    .stub__meta {
      margin-inline-start: var(--space-s);
      font-size: var(--text-xs);
      color: var(--surface-focus-faint);
    }
    .stub__verbs {
      display: inline-flex;
      flex: none;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    /* The verb is a light button on the dark piece, at the radius of buttons. */
    .stub__verbs :global(.stub__verb),
    .stub__hand-more :global(.stub__verb:not(.stub__verb--quiet)) {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: 2.25rem;
      padding: var(--space-2xs) var(--space-s);
      border: 0;
      border-radius: var(--btn-border-radius);
      background: var(--surface-focus-ink);
      color: var(--surface-focus);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
    }
    .stub__verbs :global(.stub__verb:disabled),
    .stub__hand-more :global(.stub__verb:disabled) {
      opacity: 0.5;
      cursor: default;
    }

    /* THE ACTS: four buttons that share the 380 px, each 44 px tall. */
    .pass__acts {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: var(--space-xs);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .pass__gig-open {
      justify-self: start;
      min-block-size: var(--touch-target);
      padding: var(--space-2xs) 0;
      border: 0;
      background: none;
      color: var(--surface-focus-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .pass__gig-open:hover {
      color: var(--surface-focus-ink);
    }
    /* THE DAY OF THE GIG (H8): two big acts a row, for the thumb. */
    .pass__acts--gig {
      grid-auto-flow: row;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .pass__acts--gig :global(.pass__act) {
      min-block-size: var(--pass-act-gig);
      white-space: normal;
      text-align: center;
    }
    /* Actions follow a short header directly. */
    .pass__lead + .pass__acts,
    .pass__place-edit + .pass__acts {
      padding-block-start: 0;
      border-block-start: 0;
    }
    /* `:global`: «Mapa» is a MapLink, whose <a> this file does not own. */
    /* Four acts in a 380px pase: a step smaller, so «Compartir» fits whole
       (Neon M7). */
    .pass__acts:has(> :nth-child(4)) :global(.pass__act) {
      font-size: var(--text-s);
    }
    .pass__acts :global(.pass__act) {
      display: flex;
      align-items: center;
      justify-content: center;
      min-inline-size: 0;
      min-block-size: 2.75rem;
      padding: var(--space-2xs) var(--space-xs);
      border-radius: var(--btn-border-radius);
      background: var(--surface-focus-act);
      color: inherit;
      font-size: var(--text-m);
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
      /* A button never spills (30-11): a long word ends in «…» inside it. */
      overflow: hidden;
    }
    .pass__acts :global(.pass__act-word) {
      min-inline-size: 0;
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
    .pass__acts :global(.pass__act) {
      border: var(--line-hairline) solid var(--border-color-dark);
    }
    .pass__acts .pass__act--lead,
    .pass__acts .pass__act--lead:hover {
      border-color: transparent;
      background: var(--fill-ink, var(--heading-color));
      color: var(--bg-ultra-light);
    }
    /* PRINT, read mode: the piece goes on white, in dark ink, with a thin
       outline; no buttons (a pinned sheet has nothing to tap). The piece's
       own tokens are redefined, so every line on it follows. */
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

    /* 44 PX ON A TOUCH SCREEN (review of 28-11): the box, the verbs, the date
       and the status keep their size and grow their target. `--touch-target`
       is 0 with a mouse, so nothing changes there. */
    .stub__check {
      position: relative;
    }
    .stub__check::after {
      content: '';
      position: absolute;
      /* From the padding box, which a 1 px border would shave (Neon B3). */
      inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
      inset-inline: min(0px, calc((100% - var(--touch-target)) / 2));
    }
    .stub__verbs :global(.stub__verb),
    .stub__hand-more :global(.stub__verb),
    .pass__edit--date,
    .pass__tag-slot :global(.pass__tag) {
      min-block-size: var(--touch-target);
    }
  }
</style>
