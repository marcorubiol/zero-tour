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
      {tab.label}{#if tab.count}<span class="ftabs__n">{tab.count}</span>{/if}{#if tab.flag}<span
          class="ftabs__flag"
          data-testid={`perf-tab-flag-${tab.id}`}>{tab.flag}</span
        >{/if}
    </button>
  {/each}
</div>

<style>
  @layer components {
    .ftabs {
      /* Positioned: the tabs measure their place in the bar (offsetLeft). */
      position: relative;
      gap: var(--space-m);
      /* Six tabs do not fit a phone: the bar scrolls inside itself, so the
         page never grows sideways. Its closing line is drawn inside (a border
         would sit outside the scroll box and the open tab's rule under it). */
      overflow: auto hidden;
      overscroll-behavior-inline: contain;
      scrollbar-width: none;
      border-block-end: 0;
      box-shadow: inset 0 calc(-1 * var(--line-hairline)) 0 var(--border-color-light);
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    .ftabs__tab {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none;
      min-block-size: max(var(--control-size-m), var(--touch-target));
      margin-block-end: 0;
      white-space: nowrap;
      /* Inside the tab: the bar clips what is drawn outside it. */
      outline-offset: calc(-1 * var(--line));
    }

    /* The figure: a datum, in the data's mono, at the word's own size. */
    .ftabs__n {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    /* «Choque»: a word in ink beside the tab, not a colour alone. */
    .ftabs__flag {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
  }
</style>
