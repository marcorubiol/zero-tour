<script lang="ts">
  /**
   * EL DÍA ABIERTO (ADR-342): la ficha de papel de un día, la misma en el Mes,
   * la Agenda abierta, la Ruta y el Tablero. Arriba, el número grande con el día
   * y el mes al lado (regla 8) y la flecha que lo cierra; debajo, lo del día en
   * orden de hora en una columna de horas, sin eje ni puntos; el choque una vez,
   * antes de las filas y con sus enlaces de resolución; las ausencias
   * que la vista enseña; las puertas en filas de 44 px con «›»; y al pie, la
   * nota del día (`foot`). Sin «+»: el del marco crea en el día abierto.
   *
   * Qué filas y en qué orden lo decide `$lib/day-open`; aquí solo se dibuja.
   */
  import { appLocale, t } from '$lib/i18n';
  import TransportIcon from '$lib/components/TransportIcon.svelte';
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { DayAbsenceIn, DayOpenVM, DayOpenRow } from '$lib/day-open';
  import { formatMonth, localeWeekdayLong } from '$lib/datetime';
  import { accentVarFor } from '$lib/utils/accent';
  import PhraseView from '$lib/components/Phrase.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    iso: string;
    vm: DayOpenVM;
    /** BCP-47, for the weekday and the month. */
    locale: string;
    /** Marks only when they inform (ADR-286). */
    marks: boolean;
    /** «Quién falta» is on (or the Agenda): the clash says who with the calm face. */
    faces: boolean;
    /** The absence of a person that covers the day, to open from the clash's face. */
    absenceOf: (personId: string) => DayAbsenceIn | null;
    emptyWord: string;
    closeLabel: string;
    onClose: () => void;
    onAway: (a: DayAbsenceIn) => void;
    showCard?: Snippet<[DayOpenRow]>;
    foot?: Snippet;
  }

  let { iso, vm, locale, marks, faces, absenceOf, emptyWord, closeLabel, onClose, onAway, showCard, foot }: Props = $props();

  const FADE = { duration: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 };
  let clashes = $derived(vm.rows.flatMap((r) => r.clash ? [r.clash] : []));
  let empty = $derived(vm.rows.length === 0 && vm.aways.length === 0);
  /* Nothing to say in the hour column (a day off alone): the column goes, the row does not hang to the right. */
  let bare = $derived(vm.rows.every((r) => !r.at && !r.atWord));
</script>

<!-- Another day changes in the same card: its content fades in, so the change is seen. -->
<!-- An absence in the voice of content (revisión 234, C1): who, then until when; an option leans. -->
{#snippet away(a: DayAbsenceIn)}
  <span class="do__door-w" class:guess={a.tentative}>{a.who} <span class="do__door-sub">{a.rest}</span></span>
{/snippet}

{#key iso}
  <article class="do" class:do--bare={bare} data-testid="day-open" data-day={iso} in:fade={FADE}>
    <header class="do__head">
      <span class="do__n">{Number(iso.slice(8, 10))}</span>
      <span class="do__dm"
        ><span class="do__wd">{localeWeekdayLong(iso, locale)}</span><span class="do__mo">{formatMonth(iso, locale)}</span></span
      >
      <button type="button" class="do__close hit" aria-label={closeLabel} aria-expanded="true" data-testid="day-open-close" onclick={onClose}
        ><svg class="do__icon-fold" viewBox="0 0 20 20" aria-hidden="true" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <g transform="translate(0 20) scale(1 -1)"><path d="m5 7.5 5 5 5-5" /></g>
        </svg><svg class="do__icon-close" viewBox="0 0 20 20" aria-hidden="true" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5.5 5.5 14.5 14.5M14.5 5.5 5.5 14.5" />
        </svg></button
      >
    </header>

    {#if clashes.length}
      <div class="do__clash" data-testid="day-open-clash">
        <TransportIcon mode="clash" />
        {#each clashes as c (c.key)}
          {@const who = faces && c.personIds.length === 1 ? absenceOf(c.personIds[0]) : null}
          {#if who?.blackoutId}
            <button type="button" class="do__clash-who hit" onclick={() => onAway(who)}>
              <Avatar size="xs" name={who.subject} home decorative />{c.text}
            </button>
          {:else}
            <span>{c.text}</span>
          {/if}
          {#each c.fixes as f (f.href)}
            <span aria-hidden="true">·</span><a class="do__clash-fix hit" href={f.href}>{f.label} ›</a>
          {/each}
        {/each}
      </div>
    {/if}

    {#each vm.rows as r (r.key)}
      {#snippet identity()}
        {#if marks && r.project && !r.step}
          <IdentityMark mini accent={accentVarFor(r.project)} name={r.project.name} initials={r.project.initials} icon={r.project.icon} markMode={r.project.mark_mode} markUrl={r.project.mark_url} markStyle={r.project.mark_style} slug={r.project.slug} />
        {/if}
      {/snippet}
      {#if showCard && !r.step && !r.href}
        <div data-testid="day-open-row">{@render showCard(r)}</div>
      {:else}
        <div class="do__row" class:do__row--step={r.step} data-testid="day-open-row">
          {#if !bare}<span class="do__at" class:guess={r.leans} class:do__at--word={!r.at}>{r.at ?? r.atWord ?? ''}</span>{/if}
          <span class="do__main">
            {#if r.href}
              <a class="do__what do__what--door hit" href={r.href}>
                {@render identity()}<PhraseView phrase={r.phrase} /><span class="do__go" aria-hidden="true">›</span>
              </a>
            {:else}
              <span class="do__what">
                {@render identity()}{#if r.step}{r.phrase.kind}{:else}<PhraseView phrase={r.phrase} />{/if}
              </span>
            {/if}
            {#if r.sub}<span class="do__sub" class:guess={r.leans}>{r.sub}</span>{/if}
            {#if r.leans && !r.step && (r.href || !r.sub)}<em class="do__sub">{t('planner.hold_plain', appLocale())}</em>{/if}
          </span>
        </div>
      {/if}
    {/each}

    {#each vm.aways as a (a.key)}
      {#if a.blackoutId}
        <button
          type="button"
          class="do__door do__away hit"
          data-testid="day-away-edit"
          onclick={() => onAway(a)}
          >{@render away(a)}<span class="do__go" aria-hidden="true">›</span></button
        >
      {:else}
        <p class="do__door do__away">{@render away(a)}</p>
      {/if}
    {/each}

    {#if empty}<p class="do__empty" data-testid="day-open-empty">{emptyWord}</p>{/if}

    {#each vm.doors as d (d.key)}
      <a class="do__door hit" href={d.href} data-testid="day-open-door"
        ><span class="do__door-w">{d.label}{#if d.sub}<span class="do__door-sub">{' · '}{d.sub}</span>{/if}</span><span class="do__go" aria-hidden="true">›</span></a
      >
    {/each}

    {#if foot}<div class="do__foot">{@render foot()}</div>{/if}
  </article>
{/key}

<style>
  @layer components {
    /* A ficha (rule 2): paper, the soft edge; never a second filled surface. */
    .do {
      --do-pad: var(--day-panel-pad, var(--space-m));
      display: grid;
      padding: var(--space-xs) var(--do-pad) var(--space-s);
      border: var(--day-panel-rule, var(--line-hairline)) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--day-panel-paper, var(--bg-ultra-light));
      color: var(--text-color);
      min-inline-size: 0;
      /* The face's ring is cut from this paper, not the page's (rule 7). */
      --avatar-paper: var(--day-panel-paper, var(--bg-ultra-light));
    }
    /* Rule 8: the big number, the day and the month beside it. */
    .do__head {
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      padding-block-end: var(--space-s);
      margin-block-end: var(--space-xs);
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--day-open-row);
    }
    .do__n {
      font-family: var(--font-display);
      font-size: var(--display-tile);
      line-height: 1;
      color: var(--heading-color);
      font-variant-numeric: tabular-nums;
    }
    .do__dm {
      display: grid;
      line-height: 1.25;
    }
    .do__wd {
      font-weight: 600;
      font-family: var(--font-display);
      font-size: var(--text-m);
      color: var(--heading-color);
    }
    .do__mo {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .do__close {
      display: grid;
      place-items: center;
      inline-size: var(--day-open-row);
      block-size: var(--day-open-row);
      margin-inline: auto calc(-1 * var(--space-s));
      padding: 0;
      border: 0;
      border-radius: var(--btn-border-radius);
      background: none;
      color: var(--text-muted);
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .do__close:hover {
        background: var(--bg-hover);
        color: var(--heading-color);
      }
    }
    .do__close svg {
      inline-size: var(--icon-size);
      block-size: var(--icon-size);
      fill: none;
      stroke: currentColor;
    }
    .do__icon-close {
      display: none;
    }
    :global(.cal__side) .do__icon-fold {
      display: none;
    }
    :global(.cal__side) .do__icon-close {
      display: block;
    }

    /* THE DAY IN HOURS (§ 3): the hour in its column says the order. */
    .do__row {
      position: relative;
      display: grid;
      grid-template-columns: var(--step-hour) minmax(0, 1fr);
      column-gap: var(--space-s);
      align-items: baseline;
      min-block-size: var(--day-open-row);
      padding-block: var(--space-xs);
    }
    .do--bare .do__row {
      grid-template-columns: minmax(0, 1fr);
    }
    .do__at {
      font-variant-numeric: tabular-nums;
      font-size: var(--text-s);
      font-weight: var(--lead-weight);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .do__at--word,
    .do__row--step .do__at {
      font-weight: 400;
      color: var(--text-muted);
    }
    .do__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    /* The mark, the phrase (it wraps inside itself) and, on a door, its «›» at the end. */
    .do__what {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-m);
      overflow-wrap: anywhere;
    }
    .do__what > :global(.phrase) {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .do__row--step .do__what {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__what--door {
      color: inherit;
      text-decoration: none;
    }
    @media (hover: hover) {
      .do__what--door:hover,
      .do__what--door:hover .do__go {
        color: var(--heading-color);
      }
    }
    .do__sub {
      font-size: var(--text-s);
      color: var(--text-muted);
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .do__clash {
      padding-block: var(--space-xs);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
      font-size: var(--text-s);
      font-weight: var(--signal-urgent-weight);
      color: var(--signal-clash);
    }
    .do__clash-who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .do__clash-fix {
      color: inherit;
      text-decoration: none;
    }
    /* On a finger, each act of the clash is a real 44 px box (revisión 234, B2):
       its reach never reaches into «Hoja de ruta» below, nor its neighbour. */
    @media (pointer: coarse) {
      .do__clash {
        row-gap: 0;
      }
      .do__clash-who,
      .do__clash-fix {
        display: inline-flex;
        align-items: center;
        min-block-size: var(--touch-target);
      }
    }
    @media (hover: hover) {
      .do__clash-fix:hover,
      .do__clash-who:hover {
        color: var(--signal-clash-strong);
      }
    }

    /* The doors (§ 4): a row of 44 px with «›», in the voice of content. */
    .do__door {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--day-open-row);
      margin: 0;
      padding: var(--space-s) 0;
      border: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: none;
      font: inherit;
      font-size: var(--text-m);
      text-align: start;
      color: inherit;
      text-decoration: none;
      overflow-wrap: anywhere;
    }
    .do__door-w {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    @media (hover: hover) {
      a.do__door:hover,
      a.do__door:hover .do__go,
      button.do__door:hover .do__door-w,
      button.do__door:hover .do__go {
        color: var(--heading-color);
      }
    }
    button.do__door {
      cursor: pointer;
    }
    .do__door-sub {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__go {
      color: var(--text-muted);
    }
    .do__empty {
      margin: 0;
      padding-block: var(--space-xs) var(--space-s);
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__foot {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
  }
</style>
