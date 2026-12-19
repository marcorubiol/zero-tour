<script lang="ts">
  /**
   * The company Cuentas stands on, and its tax id (ADR-349, bloque 6). The
   * four figures, the book and the quarter for the gestoría are one tax id's:
   * this bar says whose, always, and with several companies in the scope it
   * is where you change (one press; never two at once, never a sum).
   *
   * One row, pinned under the shell's bar while the page scrolls, so the
   * book's last row still reads under its company. Which company is on
   * screen is the page's (`$lib/books-company`); the bar only draws it.
   */
  import type { CompanyTax } from '$lib/books-company';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { spaceName } from '$lib/utils/identity';
  import { appLocale, t } from '$lib/i18n';

  export interface BarCompany {
    id: string;
    slug: string;
    name: string;
    /** The company's symbol (ADR-327), when it has one. */
    mark?: string | null;
    tax: CompanyTax;
  }

  interface Props {
    companies: BarCompany[];
    /** The company on screen; null while it is not known yet. */
    activeId: string | null;
    onpick: (company: BarCompany) => void;
    /** «Rellenar datos fiscales», for a company without a tax id this reader may write. */
    onfill: (company: BarCompany) => void;
  }

  let { companies, activeId, onpick, onfill }: Props = $props();
  const locale = appLocale();

  let active = $derived(companies.find((c) => c.id === activeId) ?? null);
  let several = $derived(companies.length > 1);

  /** What is said of a tax id beside the company's name; nothing while unread. */
  function taxWords(tax: CompanyTax): string {
    if (tax.kind === 'set') return t('books.company_tax_id', locale, { id: tax.taxId });
    if (tax.kind === 'missing') return t('books.company_tax_missing', locale);
    if (tax.kind === 'hidden') return t('books.company_tax_hidden', locale);
    return '';
  }
</script>

{#snippet who(c: BarCompany)}
  <span class="cbar__name"><IdentityMark variant="full" space={{ name: c.name, mark: c.mark }} name={spaceName(c.name)} size="var(--scope-mark)" decorative /><span class="visually-hidden">{spaceName(c.name)}</span></span>
  {#if taxWords(c.tax)}
    <span class="cbar__tax" class:cbar__tax--missing={c.tax.kind === 'missing'} data-tax={c.tax.kind} title={c.tax.kind === 'set' ? (c.tax.legalName ?? undefined) : undefined}>{taxWords(c.tax)}</span>
  {/if}
{/snippet}

{#if companies.length > 0}
  <section class="cbar" data-testid="books-company-bar" data-company={active?.slug ?? ''} aria-label={t('books.company_bar', locale)} aria-busy={several && !active}>
    <div class="cbar__row">
      <span class="cbar__label" id="cbar-label">{t('books.company_label', locale)}</span>
      {#if several}
        <div class="cbar__list" role="group" aria-label={t('books.company_pick', locale)}>
          {#each companies as c (c.id)}
            <button type="button" class="cbar__co hit" aria-pressed={c.id === activeId} data-company={c.slug} onclick={() => onpick(c)}>
              {@render who(c)}
            </button>
          {/each}
        </div>
      {:else}
        <p class="cbar__one" aria-labelledby="cbar-label">{@render who(companies[0])}</p>
      {/if}
      {#if active?.tax.kind === 'missing'}
        {#if active.tax.canEdit}
          <button type="button" class="verb hit" data-testid="books-company-fill" onclick={() => onfill(active)}>{t('books.company_tax_fill', locale)}</button>
        {:else}
          <span class="cbar__admin">{t('books.fiscal_notice_admin', locale)}</span>
        {/if}
      {/if}
    </div>
  </section>
{/if}

<style>
  @layer components {
    /* A strip of the page, not a box: ruled under, pinned below the shell's
       top bar, on the page's own ground so the book passes under it. */
    .cbar {
      position: sticky;
      inset-block-start: var(--header-height);
      z-index: calc(var(--z-sticky) - 10);
      padding-block: var(--space-xs);
      border-block-end: var(--divider-light);
      background: var(--bg);
      font-family: var(--font-sans);
    }
    .cbar__row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs) var(--space-m); }
    .cbar__label { font-size: var(--text-xs); font-weight: 500; color: var(--text-muted); }
    .cbar__list { display: flex; flex-wrap: wrap; gap: var(--space-xs); min-inline-size: 0; }
    .cbar__one { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2xs) var(--space-s); margin: 0; min-inline-size: 0; }
    .cbar__co {
      appearance: none;
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      min-inline-size: 0;
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid transparent;
      border-radius: var(--radius-m);
      background: none;
      font: inherit;
      color: var(--text-muted);
      text-align: start;
      cursor: pointer;
      transition: background-color var(--duration-fast) var(--transition-timing), border-color var(--duration-fast) var(--transition-timing);
    }
    .cbar__co[aria-pressed='true'] {
      border-color: var(--border-color-light);
      background: var(--bg-ultra-light);
      box-shadow: var(--box-shadow-1);
      color: var(--heading-color);
    }
    .cbar__co[aria-pressed='true'] .cbar__name { font-weight: 600; }
    .cbar__name :global(.mark__stage) { padding-block: 0; border-block-end: 0; }
    .cbar__co:not([aria-pressed='true']) { --mark-name-ink: var(--text-muted); }
    @media (hover: hover) {
      .cbar__co:not([aria-pressed='true']):hover { background: var(--bg-box); color: var(--text-color); }
    }
    .cbar__name { display: inline-flex; align-items: baseline; min-inline-size: 0; font-size: var(--text-s); font-weight: 500; }
    /* The tax id: quiet beside the name, in figures that line up, never smaller than a label. */
    .cbar__tax { font-size: var(--text-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .cbar__co[aria-pressed='true'] .cbar__tax, .cbar__one .cbar__tax { color: var(--text-color); }
    /* Missing is said quietly beside the company name: a fact, not an alarm. */
    .cbar__tax.cbar__tax--missing { color: var(--text-muted); font-weight: 500; }
    .cbar__admin { font-size: var(--text-xs); color: var(--text-muted); }
    /* In a hand the pinned row stays one line: the companies side by side
       (they scroll if they are many), the tax id only of the one on screen. */
    @media (max-width: 47.999rem) {
      .cbar {
        inset-block-start: calc(var(--header-height) - 1px);
        /* The page pads with the shell's gutter: bleeding by another one left
           the rule 5 px short of the screen on each side. */
        margin-inline: calc(-1 * var(--shell-gutter, var(--gutter)));
        padding-inline: var(--shell-gutter, var(--gutter));
        z-index: calc(var(--z-sticky) - 2);
      }
      .cbar__label { position: absolute; inline-size: var(--line-hairline); block-size: var(--line-hairline); margin: calc(-1 * var(--line-hairline)); overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      .cbar__list { flex-wrap: nowrap; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; }
      .cbar__co { flex: none; flex-wrap: nowrap; }
      .cbar__co:not([aria-pressed='true']) .cbar__tax { display: none; }
    }
  }
</style>
