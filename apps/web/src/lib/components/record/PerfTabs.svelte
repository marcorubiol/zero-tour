<script lang="ts" module>
  import type { PerfTab } from './perf-tabs';

  /** A tab of a performance's ficha: its word and, when it counts something, the figure. */
  export interface PerfTabItem {
    id: PerfTab;
    label: string;
    /** How many it holds (people, papers); null or 0 draws no figure. */
    count?: number | null;
    /** A clash lives in this tab: a small mark beside the word, never a colour alone. */
    flag?: string | null;
  }
</script>

<script lang="ts">
  /**
   * The tab bar of a performance's ficha (ADR-349, block 4). The lens's view
   * tabs (`.viewtabs`, base.css: a rule under the one you are on, never an
   * underline), one line that scrolls sideways inside itself on a phone, each
   * tab a finger tall.
   *
   * The tablist pattern: one stop for Tab, the arrows step between tabs and
   * open them, Home and End go to the ends. The record owns which tab is open
   * (the URL on the page, its own state in the vistazo); the bar only says
   * which one was asked for.
   */
  import { perfPanelId, perfTabByKey, perfTabId } from './perf-tabs';

  interface Props {
    tabs: readonly PerfTabItem[];
    active: PerfTab;
    /** The bar's name for a screen reader. */
    label: string;
    onselect: (tab: PerfTab) => void;
  }

  let { tabs, active, label, onselect }: Props = $props();

  let bar = $state<HTMLElement>();
  let buttons = $state<Partial<Record<PerfTab, HTMLElement>>>({});

  function onkeydown(event: KeyboardEvent) {
    const next = perfTabByKey(active, event.key);
    if (!next) return;
    event.preventDefault();
    onselect(next);
    buttons[next]?.focus();
  }

  /** Brings a tab into the bar's sight: sideways only, the page does not move. */
  function reveal(scroller: HTMLElement, el: HTMLElement) {
    const out =
      el.offsetLeft < scroller.scrollLeft || el.offsetLeft + el.offsetWidth > scroller.scrollLeft + scroller.clientWidth;
    if (out) scroller.scrollTo({ left: el.offsetLeft - (scroller.clientWidth - el.offsetWidth) / 2 });
  }

  $effect(() => {
    const scroller = bar;
    const el = buttons[active];
    if (!scroller || !el) return;
    reveal(scroller, el);
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(() => reveal(scroller, el));
    for (const child of scroller.children) sizes.observe(child);
    return () => sizes.disconnect();
  });
</script>

{#snippet tabIcon(id: PerfTab)}
  {#if id === 'hoja'}
    <svg class="ftabs__ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3.3 3v10M7.2 3h6.2M7.2 8h4.2M7.2 13h6.2" stroke-width="1.45" />
      <g fill="currentColor" stroke="none">
        <circle cx="3.3" cy="3" r="1.55" />
        <circle cx="3.3" cy="8" r="1.55" />
        <circle cx="3.3" cy="13" r="1.55" />
      </g>
    </svg>
  {:else if id === 'viaje'}
    <svg class="ftabs__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="5" cy="18.5" r="2.4" />
      <circle cx="19" cy="5.5" r="2.4" />
      <path d="M7.4 18.5H17a3.25 3.25 0 0 0 0-6.5H7a3.25 3.25 0 0 1 0-6.5h9.6" />
    </svg>
  {:else if id === 'equipo'}
    <svg class="ftabs__ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="4.65" cy="5.25" r="2" />
      <circle cx="11.35" cy="5.25" r="2" />
      <path d="M1.3 12.65a3.35 3.35 0 0 1 6.7 0 3.35 3.35 0 0 1 6.7 0" />
    </svg>
  {:else}
    <svg class="ftabs__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3.5" y="6.5" width="17" height="13" rx="2.5" />
      <path d="M8.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v1.5M3.5 11.5h17" />
    </svg>
  {/if}
{/snippet}

<div class="viewtabs ftabs" role="tablist" aria-label={label} data-testid="perf-tabs" bind:this={bar}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      class="viewtabs__tab ftabs__tab"
      id={perfTabId(tab.id)}
      aria-selected={tab.id === active}
      aria-controls={perfPanelId(tab.id)}
      tabindex={tab.id === active ? 0 : -1}
      data-testid={`perf-tab-${tab.id}`}
      bind:this={buttons[tab.id]}
      onclick={() => onselect(tab.id)}
      {onkeydown}
    >
      <span class="ftabs__glyph">
        {@render tabIcon(tab.id)}
        {#if tab.count}<span class="ftabs__n">{tab.count}</span>{/if}
        {#if tab.flag}<span class="ftabs__dot" aria-hidden="true"></span>{/if}
      </span>
      <span class="ftabs__label">{tab.label}</span>
      {#if tab.flag}<span class="ftabs__flag" data-testid={`perf-tab-flag-${tab.id}`}>{tab.flag}</span>{/if}
    </button>
  {/each}
</div>

<style>
  @layer components {
    .viewtabs.ftabs {
      position: relative;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--space-2xs);
      padding: var(--space-2xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-light);
      box-shadow: var(--shadow-sunk);
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    button.viewtabs__tab.ftabs__tab {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      min-block-size: calc(var(--touch-target) + var(--space-s));
      padding: var(--space-xs) var(--space-2xs);
      margin: 0;
      border: 0;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 500;
      line-height: 1.2;
      text-align: center;
      transition: background var(--transition), color var(--transition), box-shadow var(--transition);
      outline-offset: calc(-1 * var(--line));
    }
    button.viewtabs__tab.ftabs__tab::after {
      display: none;
    }
    @media (hover: hover) {
      button.viewtabs__tab.ftabs__tab:hover:not([aria-selected='true']) {
        background: color-mix(in oklch, var(--bg-ultra-light) 65%, transparent);
        color: var(--text-color);
      }
    }
    button.viewtabs__tab.ftabs__tab[aria-selected='true'] {
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font-weight: 600;
      border: 0;
      box-shadow: var(--shadow-card-rest), inset 0 0 0 var(--line-hairline) var(--border-color-light);
    }

    .ftabs__glyph {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .ftabs__ico {
      inline-size: 1.125rem;
      block-size: 1.125rem;
      flex: none;
    }
    .ftabs__label {
      max-inline-size: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Count badge tucked neatly beside the icon. */
    .ftabs__n {
      position: absolute;
      inset-block-start: calc(-1 * var(--space-2xs));
      inset-inline-end: calc(-1 * var(--space-s));
      min-inline-size: 1rem;
      padding: 0 var(--space-2xs);
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-dark-muted);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-variant-numeric: tabular-nums;
      line-height: 1.4;
    }
    .ftabs__tab[aria-selected='true'] .ftabs__n {
      background: var(--bg-light);
      color: var(--heading-color);
    }

    .ftabs__dot {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: calc(-1 * var(--space-2xs));
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: var(--signal-urgent);
    }

    /* «Choque»: spoken & legible under/beside the label without relying on colour alone. */
    .ftabs__flag {
      font-size: var(--text-2xs);
      color: var(--signal-urgent);
      font-weight: 600;
      line-height: 1;
    }
  }
</style>
