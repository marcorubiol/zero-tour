<script lang="ts">
  /**
   * «Por proyecto» (ADR-349, bloque 6; K3 of ADR-259): what each show of the
   * company on screen has left in the season. Income (collected and to
   * collect, without VAT) − direct costs = margin, with its share of the
   * income, and a bar that says it at a glance: as long as the show is large
   * against the largest of its currency, in ink what is left, in grey what
   * was spent. Its tours hang under it, quieter.
   *
   * A row is a filter: pressing it cuts the book below to that show (the
   * page's). The arithmetic is `projectMargins` in `$lib/books-front`; this
   * only draws it. Never cash: every figure here is without VAT.
   */
  import type { MarginFigures, ProjectMargin } from '$lib/books-front';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { fmtAmount } from '$lib/money';
  import { appLocale, t } from '$lib/i18n';

  export interface MarginLine {
    id: string;
    name: string;
    href: string;
    figures: MarginFigures[];
  }
  export interface MarginRow extends ProjectMargin {
    /** The show's identity from the project index. */
    accent: string | null;
    initials: string | null;
    icon: string | null;
    markMode?: string | null;
    markUrl?: string | null;
    markStyle?: string | null;
    slug: string | null;
    /** The show's page; null when it cannot be told. */
    href: string | null;
    /** Its tours with money in the season. */
    lines: MarginLine[];
    /** The trade its space speaks, for «bolos». */
    voice?: Parameters<typeof t>[3];
  }

  interface Props {
    rows: MarginRow[];
    /** The show the book is cut to, if any. */
    selectedId: string | null;
    onpick: (projectId: string) => void;
    /** The season the figures are of, in words. */
    note: string;
  }

  let { rows, selectedId, onpick, note }: Props = $props();
  const locale = appLocale();

  function bolosWords(row: MarginRow): string {
    if (row.bolos === 0) return t('books.pm_bolos_none', locale, undefined, row.voice);
    return t(row.bolos === 1 ? 'books.pm_bolos_one' : 'books.pm_bolos_many', locale, { n: row.bolos }, row.voice);
  }
  /** «75 %», «−20 %»: whole points, with a true minus. */
  function pctWords(pct: number): string {
    const n = Math.round(pct);
    return t('books.pm_pct', locale, { pct: n < 0 ? `−${Math.abs(n)}` : String(n) });
  }
  function spentWords(f: MarginFigures): string {
    return f.spent > 0 ? `− ${fmtAmount(f.spent, f.currency)}` : fmtAmount(0, f.currency);
  }
  /** A press anywhere on the row cuts the book; its own button and links keep theirs. */
  function rowClick(event: MouseEvent, projectId: string) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    onpick(projectId);
  }
</script>

<!-- A figure's own word, for a hand and for a screen reader: «Ingresos · sin IVA» is the word and its
     note. In a hand the note goes under the word, so the «·» never hangs at a line end. -->
{#snippet word(key: 'books.pm_income' | 'books.pm_spent' | 'books.pm_margin')}
  {@const [main, note] = t(key, locale).split(' · ')}
  <span class="pm__lbl">{main}{#if note}<span class="pm__lbl-dot"> · </span><span class="pm__lbl-note">{note}</span>{/if}</span>
{/snippet}

{#snippet figures(f: MarginFigures)}
  <span class="pm__num" data-fig="income">{@render word('books.pm_income')}{fmtAmount(f.income, f.currency)}</span>
  <span class="pm__num" data-fig="spent">{@render word('books.pm_spent')}{spentWords(f)}</span>
  <span class="pm__num pm__margin" data-fig="margin">{@render word('books.pm_margin')}{fmtAmount(f.margin, f.currency)}{#if f.pct !== null}<span class="pm__pct" data-testid="books-margin-pct">{pctWords(f.pct)}</span>{/if}</span>
{/snippet}

<section class="pm" aria-label={t('books.by_project', locale)} data-testid="books-result">
  <BlockHead title={t('books.by_project', locale)}>
    {#snippet inline()}<span class="pm__tax fiscal-note" data-testid="books-tax-projects">{t('books.tax_result', locale)}</span>{/snippet}
    <span class="pm__season">{note}</span>
  </BlockHead>
  <div class="pm__head" aria-hidden="true">
    <span>{t('books.pm_project', locale)}</span>
    <span class="pm__num">{t('books.pm_income', locale)}</span>
    <span class="pm__num">{t('books.pm_spent', locale)}</span>
    <span class="pm__num">{t('books.pm_margin', locale)}</span>
  </div>
  <ul class="pm__list" role="list">
    {#each rows as p (p.projectId)}
      <li class="pm__item" class:is-on={selectedId === p.projectId} data-testid="books-project-row" data-project={p.projectId}>
        {#each p.figures as f, i (f.currency)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="pm__row" data-currency={f.currency} onclick={(e) => rowClick(e, p.projectId)}>
            <div class="pm__who">
              {#if i === 0}
                <button type="button" class="pm__pick hit" aria-pressed={selectedId === p.projectId} title={t('books.pm_filter', locale, { name: p.name })} onclick={() => onpick(p.projectId)}>
                  <IdentityMark variant="full" accent={p.accent ?? 'var(--text-faint)'} initials={p.initials} icon={p.icon} markMode={p.markMode} markUrl={p.markUrl} markStyle={p.markStyle} slug={p.slug} name={p.name} size="var(--scope-mark)" decorative /><span class="visually-hidden">{p.name}</span>
                </button>
                <span class="pm__count">{bolosWords(p)}</span>
                {#if p.href}<a class="pm__open hit" href={p.href}>{t('books.pm_open', locale)}</a>{/if}
              {/if}
            </div>
            {@render figures(f)}
            <span class="pm__bar" aria-hidden="true" style:--share={f.share} style:--kept={f.kept}>
              {#if f.share > 0}<span class="pm__fill"><span class="pm__kept"></span></span>{/if}
            </span>
          </div>
        {/each}
        {#each p.lines as l (l.id)}
          {#each l.figures as f, i (f.currency)}
            <div class="pm__row pm__row--line" data-line={l.id}>
              <div class="pm__who">{#if i === 0}<a class="pm__line hit" href={l.href}>{l.name}</a>{/if}</div>
              {@render figures(f)}
            </div>
          {/each}
        {/each}
      </li>
    {/each}
  </ul>
  <p class="pm__legend" aria-hidden="true">
    <span class="pm__key pm__key--kept"></span>{t('books.pm_legend_kept', locale)}
    <span class="pm__key pm__key--spent"></span>{t('books.pm_legend_spent', locale)}
  </p>
</section>

<style>
  @layer components {
    .pm { display: flex; flex-direction: column; gap: var(--space-xs); font-family: var(--font-sans); }
    .pm__season { font-size: var(--text-xs); color: var(--text-muted); margin-inline-start: auto; }
    .pm__tax { margin-inline-start: var(--space-s); white-space: nowrap; }

    /* One measure for the head and every row: the show, then three figures to the right. */
    .pm__head, .pm__row { display: grid; grid-template-columns: minmax(0, 2fr) repeat(2, minmax(6.5rem, 1fr)) minmax(9rem, 1.2fr); column-gap: var(--space-m); align-items: baseline; }
    .pm__head { padding-block: var(--space-xs); border-block-end: var(--line-hairline) solid var(--border-color-dark); font-size: var(--text-xs); font-weight: 500; color: var(--text-muted); }
    .pm__list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
    .pm__item { padding-block: var(--space-s); border-block-end: var(--line-hairline) solid var(--border-color-light); transition: background-color var(--duration-fast) var(--transition-timing); }
    .pm__item.is-on { background: var(--bg-box-hover); }
    .pm__row { row-gap: var(--space-xs); cursor: pointer; }
    .pm__row + .pm__row { margin-block-start: var(--space-xs); }
    .pm__who { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2xs) var(--space-s); min-inline-size: 0; }
    .pm__pick { appearance: none; display: inline-flex; min-inline-size: 0; max-inline-size: 100%; border: 0; background: none; padding: 0; font: inherit; font-size: var(--text-s); font-weight: 500; color: var(--text-color); text-align: start; cursor: pointer; }
    .pm__count, .pm__open { font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; }
    .pm__open, .pm__line { text-decoration: none; }
    .pm__open { font-weight: 500; color: var(--text-color); }
    .pm__num { text-align: end; font-size: var(--text-s); font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--text-muted); }
    /* The margin is the row's answer: in ink, a step of weight; its share of the income after it. */
    .pm__row .pm__margin { font-weight: 500; color: var(--heading-color); }
    .pm__pct { margin-inline-start: var(--space-xs); font-size: var(--text-xs); font-weight: 400; color: var(--text-muted); }

    /* The bar, in ink only (S1: no colour here means anything): its length is
       the show against the largest of its currency; of it, what is left in
       ink and what was spent in grey. */
    .pm__bar { grid-column: 1 / -1; display: block; block-size: calc(var(--line-bar) * 1.5); border-radius: var(--radius-s); background: var(--border-color-light); overflow: hidden; }
    .pm__fill { display: block; inline-size: calc(var(--share) * 100%); min-inline-size: var(--line-bar); block-size: 100%; background: var(--text-faint); }
    .pm__kept { display: block; inline-size: calc(var(--kept) * 100%); block-size: 100%; background: var(--text-color); }

    /* A tour of the show: indented, quieter, no bar of its own. */
    .pm__row--line { cursor: default; }
    .pm__row--line .pm__who { padding-inline-start: var(--space-m); }
    .pm__line { font-size: var(--text-s); color: var(--text-muted); overflow-wrap: anywhere; }
    .pm__row--line .pm__margin { font-weight: 400; color: var(--text-color); }

    .pm__legend { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs); margin: 0; font-size: var(--text-xs); color: var(--text-muted); }
    .pm__key { display: inline-block; inline-size: var(--space-s); block-size: calc(var(--line-bar) * 1.5); border-radius: var(--radius-s); }
    .pm__key--kept { background: var(--text-color); }
    .pm__key--spent { background: var(--text-faint); margin-inline-start: var(--space-s); }

    @media (hover: hover) {
      .pm__item:not(.is-on):has(.pm__row:not(.pm__row--line):hover) { background: var(--row-hover, var(--bg-hover)); }
      .pm__open:hover, .pm__line:hover { opacity: 0.75; }
    }

    /* On a desk the head names the columns, so each figure's own word is for a screen reader only. */
    @media (min-width: 48rem) {
      .pm__lbl { position: absolute; inline-size: var(--line-hairline); block-size: var(--line-hairline); margin: calc(-1 * var(--line-hairline)); overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    }
    /* In a hand each show is a block: who it is on top, then its three
       figures side by side, each under its word, and the bar. */
    @media (max-width: 47.999rem) {
      .pm__head { display: none; }
      /* The three figures stand on one line whatever their words wrap to. */
      .pm__row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.3fr); column-gap: var(--space-s); align-items: end; }
      .pm__who { grid-column: 1 / -1; }
      .pm__num { text-align: start; white-space: normal; }
      /* Two lines for every word, so a word without a note («Gastos directos») stands on the line of the others. */
      .pm__lbl { display: block; min-block-size: 2lh; font-size: var(--text-xs); font-weight: 400; color: var(--text-muted); }
      .pm__lbl-dot { display: none; }
      .pm__lbl-note { display: block; }
      .pm__row--line .pm__who:empty { display: none; }
    }
  }
</style>
