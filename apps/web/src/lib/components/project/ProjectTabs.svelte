<script lang="ts" module>
  import type { ProjectTab } from '$lib/project-tabs';

  /** A tab of the show's page: its word and, when it counts something, the figure. */
  export interface ProjectTabItem {
    id: ProjectTab;
    label: string;
    /** How many it holds (bolos, lines); null or 0 draws no figure. */
    count?: number | null;
  }
</script>

<script lang="ts">
  /**
   * The tab bar of a show's page (ADR-349, block 3). It wears the lens's view
   * tabs (`.viewtabs`, base.css: a rule under the one you are on, never an
   * underline) and adds what six tabs need on a phone: one line that scrolls
   * sideways inside itself, each tab a finger tall.
   *
   * The tablist pattern: one stop for Tab, the arrows step between tabs and
   * open them, Home and End go to the ends. The page owns which tab is open
   * (it is in the URL); the bar only says which one was asked for.
   */
  import { PROJECT_PANEL_ID, projectTabByKey, projectTabId } from '$lib/project-tabs';

  interface Props {
    tabs: readonly ProjectTabItem[];
    active: ProjectTab;
    /** The bar's name for a screen reader. */
    label: string;
    onselect: (tab: ProjectTab) => void;
  }

  let { tabs, active, label, onselect }: Props = $props();

  let bar = $state<HTMLElement>();
  let buttons = $state<Partial<Record<ProjectTab, HTMLElement>>>({});
  let moreEnd = $state(false);

  function measureOverflow() {
    const el = bar;
    if (!el) return;
    moreEnd = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
  }

  function onkeydown(event: KeyboardEvent) {
    const next = projectTabByKey(active, event.key);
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

  // The open tab stays in sight when the bar scrolls (a phone, a link that
  // opened the last one). The bar widens after the first paint (the figures
  // arrive with their data, the web font lands), so it looks again whenever
  // a tab changes size.
  $effect(() => {
    const scroller = bar;
    const el = buttons[active];
    if (!scroller || !el) return;
    reveal(scroller, el);
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(() => {
      reveal(scroller, el);
      measureOverflow();
    });
    measureOverflow();
    for (const child of scroller.children) sizes.observe(child);
    sizes.observe(scroller);
    return () => sizes.disconnect();
  });
</script>

<div
  class="viewtabs ptabs"
  class:ptabs--more-end={moreEnd}
  role="tablist"
  aria-label={label}
  data-testid="project-tabs"
  bind:this={bar}
  onscroll={measureOverflow}
>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      class="viewtabs__tab ptabs__tab"
      id={projectTabId(tab.id)}
      aria-selected={tab.id === active}
      aria-controls={PROJECT_PANEL_ID[tab.id]}
      tabindex={tab.id === active ? 0 : -1}
      data-testid={`project-tab-${tab.id}`}
      bind:this={buttons[tab.id]}
      onclick={() => onselect(tab.id)}
      {onkeydown}
    >
      {tab.label}{#if tab.count}<span class="ptabs__n">{tab.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  @layer components {
    .ptabs {
      /* Positioned: the tabs measure their place in the bar (offsetLeft). */
      position: relative;
      gap: var(--space-l);
      /* Six tabs do not fit a phone: the bar scrolls inside itself, so the
         page never grows sideways. Its closing line is drawn inside (a border
         would sit outside the scroll box and the open tab's rule under it). */
      overflow: auto hidden;
      overscroll-behavior-inline: contain;
      scrollbar-width: none;
      border-block-end: 0;
      box-shadow: inset 0 calc(-1 * var(--line-hairline)) 0 var(--border-color-light);
    }
    .ptabs--more-end {
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xl)), transparent);
      -webkit-mask-image: linear-gradient(to right, black calc(100% - var(--space-xl)), transparent);
    }
    @media (max-width: 47.999rem) {
      .ptabs {
        gap: var(--space-m);
        padding-inline-end: var(--space-l);
      }
    }

    .ptabs__tab {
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

    .ptabs__tab[aria-selected='true'] {
      font-weight: 600;
    }
    .ptabs__n {
      font-size: var(--text-xs);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }
  }
</style>
