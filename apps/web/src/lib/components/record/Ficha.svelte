<script lang="ts">
  // One scrolling record. Peek owns the fixed actions, Ficha the heading.
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import type { Snippet } from 'svelte';
  import type { ProjectIdentity } from '$lib/utils/identity';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import MissingBand, { type MissingItem } from '$lib/components/MissingBand.svelte';
  import { fichaPieces } from '$lib/ficha';
  import type { Locale } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import Phrase from '$lib/components/Phrase.svelte';
  import type { Phrase as PhraseWords } from '$lib/phrase';
  import type { SavedMark } from '$lib/saved-mark.svelte';
  import { peekChrome } from '$lib/peek-chrome';

  interface Props {
    locale: Locale;
    /** Identidad del proyecto junto al estado. */
    project?: ProjectIdentity | null;
    /** Cuánto falta para la fecha («Hoy · en 55 min», «Mañana»). */
    eye?: string;
    /** «Ahora»: un paso de peso, nunca solo color. */
    eyeNow?: boolean;
    /** La prisa de la pantalla: ámbar y un paso de peso. */
    eyeUrgent?: boolean;
    /** El estado editable (menú): junto al monograma a la izquierda. */
    tag?: Snippet;
    /** Menú `···` opcional para la barra superior de la hoja. */
    more?: Snippet;
    /** Título accesible y de respaldo. */
    title: string;
    /** La frase v4 («Función en **Toulouse**»). */
    phrase?: PhraseWords | null;
    /** La hora grande a la derecha («21h»). */
    at?: string | null;
    /** Puerta para cambiar la hora (tocar «21h» edita la hora, nunca la fecha). */
    atDoor?: { label: string; onclick: () => void; testid?: string; popovertarget?: string; anchorName?: string } | null;
    /** Editor inline de hora (cuando la hora se edita en su sitio). Pasar `undefined` cuando no se edita. */
    timeEdit?: Snippet;
    /** Una opción se inclina y lleva `grain` + borde discontinuo (regla 18). */
    leans?: boolean;
    /** Subtítulo plano bajo el título. */
    sub?: string;
    /** Subtítulo interactivo (puertas de sala y fecha). */
    subline?: Snippet;
    /** «Guardado · Deshacer» en la cabeza. */
    saved?: SavedMark | null;
    /** Lo que toca ahora dentro de la tarjeta oscura (`TripDeparture`, `HoldDecide`). */
    now?: Snippet;
    /** Plan de trabajo de una fecha o un día de gira. */
    timeline?: Snippet;
    /** Acciones fijas al pie del vistazo. */
    acts?: Snippet;
    /** ADR-344 § 8: una fila fija sobre las acciones, en el móvil (las cuatro puertas). */
    dock?: Snippet;
    /** Nuevo orden en papel: Por preparar (pre-bolo), Gente y Hilos, Sala, Papeles, Dinero. */
    prep?: Snippet;
    people?: Snippet;
    venue?: Snippet;
    papers?: Snippet;
    money?: Snippet;
    /** Pestañas de la función en Vistazo. */
    dossier?: Snippet;
    /** Slots heredados (compatibilidad con BoloRecord). */
    where?: Snippet;
    who?: Snippet;
    detail?: Snippet;
    missing?: readonly MissingItem[];
    /** Nombre accesible de la ficha. */
    label?: string;
    testid?: string;
  }

  let {
    locale,
    project = null,
    eye = '',
    eyeNow = false,
    eyeUrgent = false,
    tag,
    more,
    title,
    phrase = null,
    at = null,
    atDoor = null,
    timeEdit,
    leans = false,
    sub = '',
    subline,
    saved = null,
    now,
    timeline,
    acts,
    dock,
    prep,
    people,
    venue,
    papers,
    money,
    dossier,
    where,
    who,
    detail,
    missing = [],
    label,
    testid = 'ficha',
  }: Props = $props();

  const pieces = fichaPieces('open');
  const chrome = peekChrome();

  let hasPaper = $derived(
    Boolean(
      dossier ||
        prep ||
        people ||
        venue ||
        papers ||
        money ||
        (pieces.has('where') && where) ||
        (pieces.has('who') && who) ||
        (pieces.has('detail') && detail) ||
        (pieces.has('missing') && missing.length > 0),
    ),
  );
  $effect(() => {
    if (!chrome) return;
    const foot = acts ?? null;
    const moreMenu = more ?? null;
    const dockRow = dock ?? null;
    chrome.foot = foot;
    chrome.dock = dockRow;
    chrome.stickyHead = true;
    chrome.more = moreMenu;
    return () => {
      if (chrome.foot === foot) chrome.foot = null;
      if (chrome.dock === dockRow) chrome.dock = null;
      if (chrome.more === moreMenu) chrome.more = null;
      chrome.stickyHead = false;
    };
  });
  $effect(() => {
    if (!chrome) return;
    chrome.focusOnly = !hasPaper;
    return () => {
      chrome.focusOnly = false;
    };
  });
</script>

{#snippet markOf()}
  {#if project}<span class="ficha__mark"
      ><IdentityMark
        variant="full"
        size="var(--scope-mark)"
        accent={accentVarFor(project)}
        name={project.name}
        initials={project.initials ?? null}
        icon={project.icon ?? null}
        slug={project.slug}
      /></span
    >{/if}
{/snippet}

{#snippet headOf()}
  {#if chrome || eye || tag || saved?.current || project}
    <div class="ficha__top" class:grain={leans} data-testid="ficha-head">
      <div class="ficha__eyeline">
        <span class="ficha__id">
          {@render markOf()}
          {#if tag}<span class="ficha__tag">{@render tag()}</span>{/if}
        </span>
        <span class="ficha__when-meta" data-testid="ficha-eye">
          {#if saved}<SavedLine {saved} {locale} testid="ficha-saved" />{/if}
          {#if eye}<span class="ficha__eye"
              ><span class="ficha__rel" class:ficha__rel--now={eyeNow} class:ficha__rel--urgent={eyeUrgent}>{eye}</span></span
            >{/if}
        </span>
      </div>
    </div>
  {/if}

  <header class="ficha__sticky" class:grain={leans} data-testid="peek-compact">
    <div class="ficha__lead">
      <h1 class="ficha__title" class:guess={leans && !phrase} data-testid="ficha-title" aria-label={phrase ? title : undefined}
        >{#if phrase}<Phrase {phrase} {leans} />{:else}{title}{/if}</h1
      >
      {#if timeEdit}
        <div class="ficha__time-edit">{@render timeEdit()}</div>
      {:else if at && atDoor}
        <button
          type="button"
          class="ficha__at ficha__at--door hit"
          aria-label={atDoor.label}
          data-testid={atDoor.testid ?? 'ficha-at'}
          popovertarget={atDoor.popovertarget}
          style:anchor-name={atDoor.anchorName}
          onclick={atDoor.onclick}>{at}</button
        >
      {:else if at}
        <span class="ficha__at" data-testid="ficha-at">{at}</span>
      {/if}
    </div>
  </header>
{/snippet}

{#snippet subOf()}
  {#if subline}
    <div class="ficha__sub">{@render subline()}</div>
  {:else if sub}
    <p class="ficha__sub" class:guess={leans}>{sub}</p>
  {/if}
{/snippet}

<article
  class="ficha"
  style:--ficha-accent={project ? accentVarFor(project) : undefined}
  class:ficha--in-peek={Boolean(chrome)}
  class:ficha--focus-only={!hasPaper}
  aria-label={label}
  data-testid={testid}
>
  <div
    class="ficha__card"
    class:grain={leans}
    class:ficha__card--hold={leans}
  >
    <div class="ficha__card-scroll">
      <div class="ficha__pin" class:grain={leans} data-testid="ficha-pin">
        {#if project}
          <div class="ficha__art"><ShowBanner seed={project.slug} accent={accentVarFor(project)} variant="strip" /></div>
        {/if}
        {@render headOf()}
        {@render subOf()}
      </div>

      <div class="ficha__card-body" class:grain={leans} class:ficha__card-body--hold={leans}>
        {#if pieces.has('now') && now}<div class="ficha__now" data-piece="now">{@render now()}</div>{/if}
        {#if timeline}
          <div class="ficha__timeline" data-piece="timeline">
            {@render timeline()}
          </div>
        {/if}
      </div>
    </div>

    {#if acts && !chrome}
      <div class="ficha__card-foot" data-piece="acts">
        {@render acts()}
      </div>
    {/if}
  </div>

  {#if hasPaper}
    <div class="ficha__paper" class:ficha__paper--dossier={Boolean(dossier)}>
      {#if dossier}
        <div class="ficha__dossier">{@render dossier()}</div>
      {:else}
        {#if prep}<div class="ficha__piece" data-piece="prep">{@render prep()}</div>{/if}
        {#if pieces.has('where') && where}<div class="ficha__piece" data-piece="where">{@render where()}</div>{/if}
        {#if people}<div class="ficha__piece" data-piece="people">{@render people()}</div>
        {:else if pieces.has('who') && who}<div class="ficha__piece" data-piece="who">{@render who()}</div>{/if}
        {#if venue}<div class="ficha__piece" data-piece="venue">{@render venue()}</div>{/if}
        {#if papers}<div class="ficha__piece" data-piece="papers">{@render papers()}</div>{/if}
        {#if pieces.has('detail') && detail}<div class="ficha__piece" data-piece="detail">{@render detail()}</div>{/if}
        {#if pieces.has('missing') && missing.length > 0}
          <div class="ficha__piece" data-piece="missing"><MissingBand items={[...missing]} {locale} /></div>
        {/if}
        {#if pieces.has('money') && money}<div class="ficha__piece ficha__money" data-piece="money">{@render money()}</div>{/if}
      {/if}
    </div>
  {/if}
</article>

<style>
  @layer components {
    .ficha {
      display: flex;
      flex-direction: column;
      gap: 0;
      min-inline-size: 0;
      /* Ficha sits on light/paper surfaces, so child blocks that still read
         --surface-focus-* (HoldDecide, TripDeparture, TravelStages, StayBlock,
         RunningOrder, FichaDossier) inherit legible paper inks automatically. */
      --surface-focus: var(--bg-light);
      --surface-focus-ink: var(--heading-color);
      --surface-focus-muted: var(--text-muted);
      --surface-focus-faint: var(--text-muted);
      --surface-focus-rule: var(--border-color-light);
      --surface-focus-act: var(--bg-ultra-light);
      --surface-focus-act-hover: var(--bg-box-hover);
      --surface-focus-row-hover: var(--bg-hover);
      --surface-focus-act-commit: var(--heading-color);
      --surface-focus-act-commit-ink: var(--bg-ultra-light);
      --surface-focus-scheme: normal;
    }

    .ficha__card {
      background: var(--bg-light);
      border-radius: var(--radius-xl);
    }
    .ficha__top {
      position: relative;
      padding: var(--space-m) var(--space-l) var(--space-s);
    }
    .ficha__sticky {
      position: relative;
      background: var(--bg-ultra-light);
      padding: var(--space-2xs) var(--ficha-head-pad-inline, var(--space-l)) var(--space-xs);
    }
    .ficha__card-body {
      display: grid;
      gap: var(--space-s);
      background: var(--bg-light);
      padding: 0 var(--ficha-head-pad-inline, var(--space-l)) var(--space-m);
    }
    .ficha__card-body--hold {
      border-block-end: var(--line-hairline) dashed var(--border-color-dark);
    }
    .ficha--focus-only .ficha__card-body--hold {
      border-block-end: 0;
    }

    /* Keep the same title sticky across the whole record. */
    .ficha--in-peek .ficha__card,
    .ficha--in-peek .ficha__card-scroll {
      display: contents;
    }
    .ficha--in-peek .ficha__card-body {
      margin-inline: calc(-1 * var(--ficha-bleed-inline, 0rem));
      background: transparent;
      padding-block: var(--space-m) 0;
    }
    .ficha__card-body:empty {
      display: none;
    }

    .ficha__pin {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      position: sticky;
      inset-block-start: 0;
      z-index: 4;
      isolation: isolate;
      margin-inline: calc(-1 * var(--ficha-bleed-inline, 0rem));
      background: color-mix(in oklch, var(--ficha-accent, var(--text-color)) 7%, var(--bg-ultra-light));
      border-block-end: var(--line-hairline) solid
        color-mix(in oklch, var(--ficha-accent, var(--text-color)) 22%, var(--border-color-light));
      padding-block: calc(var(--ficha-chrome-top, var(--space-m)) + var(--ficha-chrome-row, 0px)) var(--space-m);
    }
    .ficha__art {
      position: absolute;
      inset: 0;
      z-index: -1;
      opacity: 0.26;
      mask-image: linear-gradient(to right, transparent 30%, currentColor);
      pointer-events: none;
    }
    .ficha__art :global(.show-banner) {
      block-size: 100%;
      border: 0;
    }
    .ficha__pin .ficha__sub {
      padding-inline: var(--ficha-head-pad-inline, var(--space-l));
      padding-block-start: var(--space-2xs);
    }
    .ficha__pin > .ficha__top {
      padding-block: 0;
    }
    .ficha--in-peek .ficha__pin > .ficha__top {
      display: block;
      min-block-size: 0;
      margin-inline: 0;
      padding-block: 0;
      padding-inline: var(--ficha-head-pad-inline, var(--space-l)) var(--ficha-top-end, var(--sheet-close));
    }
    .ficha__pin .ficha__eyeline {
      row-gap: 0;
    }
    .ficha__pin .ficha__id {
      display: contents;
    }
    .ficha__pin .ficha__eyeline::before {
      content: '';
      inline-size: 0;
      block-size: var(--sheet-close);
      margin-inline-end: calc(-1 * var(--space-s));
    }
    .ficha__pin .ficha__when-meta {
      min-block-size: var(--control-size-xs);
    }
    .ficha--in-peek .ficha__pin > .ficha__sticky {
      position: static;
      background: transparent;
      margin-inline: 0;
    }
    .ficha__pin > .ficha__sticky {
      background: transparent;
    }
    .ficha__eyeline {
      display: flex;
      min-inline-size: 0;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }
    .ficha__id {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-s);
      min-inline-size: 0;
    }
    .ficha__when-meta {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      --saved-line-ink: var(--text-muted);
    }
    .ficha__eye {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .ficha__mark {
      --mark-name-gap: var(--space-xs);
      display: inline-flex;
      min-inline-size: 0;
      font-size: var(--text-s);
      font-weight: 600;
    }
    .ficha__tag {
      min-inline-size: 0;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      --surface-focus-faint: var(--text-color);
    }
    .ficha__tag :global(.menu-wrapper) {
      min-inline-size: 0;
    }
    .ficha__tag :global(.pass__tag) {
      overflow-wrap: anywhere;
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
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__tag :global(button.pass__tag:hover) {
        border-color: var(--border-color-dark);
        color: var(--heading-color);
        text-decoration: none;
      }
    }
    .ficha__tag :global(.pass__tag::before) {
      content: '';
      flex: none;
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: var(--radius-50);
      background: var(--pass-tone, var(--text-color));
    }
    .ficha__tag :global(.pass__tag .status-caret) {
      font-size: 0.72em;
      line-height: 1;
      margin-inline-start: calc(-1 * var(--space-2xs));
      color: var(--text-faint);
    }
    .ficha__rel--now {
      color: var(--heading-color);
      font-weight: var(--today-weight);
    }
    .ficha__rel--urgent {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }

    /* Lead row: crisp Inter 700 headline + tabular hour */
    .ficha__lead {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      font-family: var(--font-sans);
      font-size: var(--display-piece);
      font-weight: 700;
      letter-spacing: var(--tracking-display);
      color: var(--heading-color);
      line-height: 1.08;
    }
    .ficha__title {
      flex: 1 1 10rem;
      min-inline-size: 0;
      margin: 0;
      font: inherit;
      color: inherit;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
    .ficha__title:focus:not(:focus-visible) {
      outline: none;
    }
    .ficha__at {
      flex: 0 1 auto;
      max-inline-size: 100%;
      font-variant-numeric: tabular-nums;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .ficha__at--door {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__at--door:hover {
        opacity: 0.8;
      }
    }
    .ficha__time-edit {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-family: var(--font-sans);
      font-size: var(--text-m);
    }
    .ficha__sub {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .ficha__sub :global(.ficha__door) {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: inherit;
      cursor: pointer;
    }
    @media (pointer: coarse) {
      .ficha__sub {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: var(--space-xs);
        row-gap: var(--space-2xs);
      }
      .ficha__sub :global(.ficha__door) {
        display: inline-flex;
        align-items: center;
      }
    }
    @media (hover: hover) {
      .ficha__sub :global(.ficha__door:hover) {
        color: var(--heading-color);
      }
    }
    .ficha__now {
      display: grid;
      gap: var(--space-s);
    }
    .ficha__now:empty {
      display: none;
    }
    .ficha__card-foot {
      flex: none;
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--ficha-head-pad-inline, var(--space-l)) var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
    }
    .ficha__paper, .ficha__dossier {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-m);
      min-inline-size: 0;
    }
    .ficha__piece, .ficha__timeline {
      display: grid;
      gap: var(--space-s);
      padding: var(--space-m);
      min-inline-size: 0;
      border-radius: var(--radius-l);
      background: var(--bg-light);
    }
    .ficha__timeline :global(.hours) {
      margin-block-start: 0;
      gap: var(--space-s);
    }
    .ficha__timeline :global(.ro__bar) {
      margin-block-end: 0;
    }
    .ficha__timeline :global(.hours__list:not(:has(> li))) {
      display: none;
    }
    .ficha__piece:empty {
      display: none;
    }
    .ficha__paper:not(.ficha__paper--dossier) {
      margin-block-start: var(--space-m);
    }

    /* Shared section & editorial row grammar inside Ficha paper */
    .ficha :global(.ficha-section) {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: 0;
      min-inline-size: 0;
    }
    .ficha :global(.ficha-section__head) {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      margin: 0;
      padding: 0;
    }
    /* Quiet verbs at the end of a section's head («Cambiar de sala…», «+ Añadir»). */
    .ficha :global(.ficha-section__acts) {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: flex-end;
      gap: var(--space-2xs) var(--space-m);
      min-inline-size: 0;
      font-size: var(--text-s);
    }
    .ficha :global(.ficha-section__meta) {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      font-variant-numeric: tabular-nums;
      color: var(--text-faint);
      white-space: nowrap;
    }
    .ficha__piece :global(.block-title) {
      margin: 0;
      padding: 0;
    }
    .ficha :global(.ficha-row) {
      display: grid;
      grid-template-columns: var(--ficha-label-inline) minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
    }
    .ficha :global(.ficha-row:last-child) {
      border-block-end: 0;
      padding-block-end: 0;
    }
    .ficha :global(.ficha-row__act) {
      justify-self: end;
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-s);
      white-space: nowrap;
    }
    .ficha :global(.ficha-row__note) {
      display: block;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-row__label) {
      font-family: var(--font-sans);
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-row__label--hour) {
      font-variant-numeric: tabular-nums;
    }

    /* The editorial key-value line of the paper («Libro de gira»): the key
       muted at the start, the value in ink at the end, an optional quiet verb
       after it; a light hairline above each line. Used by Sala, Papeles and
       Gastos for facts and for the one quiet «+ …» line an empty part keeps. */
    .ficha :global(.ficha-kv) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-start: var(--divider-light);
      font-size: var(--text-s);
      line-height: 1.4;
    }
    .ficha :global(.ficha-kv:not(:has(> .ficha-kv__act:not(:empty)))) {
      grid-template-columns: auto minmax(0, 1fr);
    }
    /* A mono `.ficha-row` followed by a kv line (Dinero: the bolo, then
       Gastos) keeps one hairline between them, not two. */
    .ficha :global(.ficha-row:has(+ .ficha-kv, + * > .ficha-kv:first-child)) {
      border-block-end: 0;
    }
    .ficha :global(.ficha-kv__key) {
      color: var(--text-muted);
      white-space: nowrap;
    }
    .ficha :global(.ficha-kv__val) {
      min-inline-size: 0;
      text-align: end;
      font-weight: 500;
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .ficha :global(.ficha-kv__val--quiet) {
      font-weight: 400;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-kv__act) {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-s);
      white-space: nowrap;
    }
    .ficha :global(.ficha-kv__act:empty) {
      display: none;
    }

    /* Tactile people chips & contact rows */
    .ficha :global(.ficha-chips) {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      align-items: center;
    }
    .ficha :global(.ficha-person) {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-2xs) var(--space-s) var(--space-2xs) var(--space-2xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      /* The face's house ring cuts its slot out of the pill (ADR-324). */
      --avatar-paper: var(--bg-ultra-light);
      font-size: var(--text-s);
      line-height: 1.2;
    }
    .ficha :global(button.ficha-person) {
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha :global(button.ficha-person:hover) {
        border-color: var(--border-color-dark);
        background: var(--bg-box);
      }
    }
    .ficha :global(.ficha-person--out) {
      color: var(--text-faint);
      background: transparent;
    }
    .ficha :global(.ficha-person--out .ficha-person__name) {
      text-decoration: line-through;
    }
    .ficha :global(.ficha-person__role) {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .ficha :global(.ficha-person--open) {
      border-style: solid;
      border-color: var(--border-color-dark);
      background: transparent;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-contact) {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .ficha :global(.ficha-contact__who) {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .ficha :global(.ficha-contact__info) {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .ficha :global(.ficha-contact__name) {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .ficha :global(.ficha-contact__role) {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .ficha :global(.ficha-call) {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      flex: none;
    }
    @media (pointer: coarse) {
      .ficha :global(.ficha-call)::after {
        content: '';
        position: absolute;
        inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
        inset-inline: min(0px, calc((100% - var(--touch-target)) / 2));
      }
    }
    @media (hover: hover) {
      .ficha :global(.ficha-call:hover) {
        background: var(--bg-box-hover);
      }
    }

    /* Team-only private note enclosure: the ONE dashed box on paper (Rule 20) */
    .ficha :global(.ficha-note) {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) dashed var(--signal-team-edge);
      border-radius: var(--radius-m);
      transition: border-color var(--transition);
    }
    .ficha :global(.ficha-note:focus-within) {
      border-color: var(--border-color-dark);
    }
    .ficha :global(.ficha-note:has(.ynotes--remote)) {
      border-color: var(--text-color);
    }
    .ficha :global(.ficha-note__label) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }

    .ficha :global(.ficha-add) {
      appearance: none;
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .ficha :global(.ficha-add:hover) {
        background: var(--bg-box);
        color: var(--text-color);
      }
    }
    .ficha :global(.ficha-acts) {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(var(--ficha-act-min), 1fr));
      gap: var(--space-xs);
    }
    .ficha :global(.ficha-act) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-xs);
      min-block-size: var(--field-size);
      padding: 0 var(--space-s);
      border: 0;
      border-radius: var(--btn-border-radius);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-decoration: none;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha :global(.ficha-act:hover) {
        background: var(--bg-box-hover);
      }
    }
    .ficha__card :global(.pass__in) {
      min-inline-size: 0;
      padding: 0 0 var(--line-hairline);
      border: 0;
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
      background: none;
      color: var(--heading-color);
      font: inherit;
      font-size: max(var(--text-field-min), 1em);
    }
    .ficha__card :global(.pass__in:focus:not(:focus-visible)) {
      outline: none;
    }
    .ficha__card :global(.pass__in:focus) {
      border-block-end-color: var(--heading-color);
    }
    .ficha__card :global(.pass__in:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
      border-block-end-color: var(--heading-color);
    }
    .ficha__sub :global(.ficha__place-edit) {
      display: grid;
      gap: var(--space-s);
      margin-block-start: var(--space-s);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .ficha__card :global(.pass__btn) {
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: var(--bg-box);
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__card :global(.pass__btn:hover) {
        background: var(--bg-box-hover);
      }
    }
    .ficha__money {
      font-size: var(--text-s);
    }
  }
</style>
