<script lang="ts">
  /**
   * The sections' marks (ADR-349 § 1): one line drawing per section, on a
   * 16-unit grid, in the word's own ink at `--mark-stroke`. Decorative: the
   * word beside it says the section.
   */
  import type { ShellSection } from '$lib/shell-nav';

  let { id }: { id: ShellSection } = $props();
</script>

<svg class="sicon" viewBox="0 0 16 16" aria-hidden="true">
  {#if id === 'today'}
    <circle cx="8" cy="8" r="5.5" /><path d="M8 4.8V8l2.2 1.4" />
  {:else if id === 'planner'}
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  {:else if id === 'projects'}
    <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" /><rect
      x="2.5"
      y="9"
      width="4.5"
      height="4.5"
      rx="1"
    /><rect x="9" y="9" width="4.5" height="4.5" rx="1" />
  {:else if id === 'team'}
    <circle cx="6" cy="5.5" r="2.2" /><path d="M2 13c.4-2.3 2-3.6 4-3.6s3.6 1.3 4 3.6" /><path d="M10.5 3.6a2 2 0 0 1 0 3.8M12 9.8c1.1.5 1.8 1.6 2 3.2" />
  {:else if id === 'conversations'}
    <path d="M2.5 4a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 4v5.5A1.5 1.5 0 0 1 12 11H7l-3 2.5V11a1.5 1.5 0 0 1-1.5-1.5z" />
  {:else if id === 'books'}
    <rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M2.5 6.5h11M5 9.5h2.5M10 9.5h1" />
  {:else if id === 'office'}
    <rect x="2.5" y="5" width="11" height="8" rx="1.5" /><path d="M6 5V3.8A1.3 1.3 0 0 1 7.3 2.5h1.4A1.3 1.3 0 0 1 10 3.8V5M2.5 8.5h11" />
  {:else}
    <path d="M4 2.5h5.5L12 5v8.5H4z" /><path d="M9.5 2.5V5H12M6 8h4M6 10.5h3" />
  {/if}
</svg>

<style>
  .sicon {
    flex: none;
    inline-size: var(--sicon-size, 1rem);
    block-size: var(--sicon-size, 1rem);
    fill: none;
    stroke: currentColor;
    stroke-width: var(--mark-stroke);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
