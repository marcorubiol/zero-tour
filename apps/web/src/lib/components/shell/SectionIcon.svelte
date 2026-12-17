<script lang="ts">
  /** The section label names this decorative mark (ADR-349 § 1). */
  import type { ShellSection } from '$lib/shell-nav';

  let { id }: { id: ShellSection } = $props();
</script>

<svg class="sicon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if id === 'today'}
    <path d="M1.5 10.5h13M4.5 10.5a3.5 3.5 0 1 1 7 0M8 2.5v1.7M2.6 5l1.2 1.2M13.4 5l-1.2 1.2M4.5 13.5h7" />
  {:else if id === 'planner'}
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  {:else if id === 'projects'}
    <rect x="1.75" y="5.25" width="9.5" height="8" rx="1.4" />
    <path d="M5 2.25h7.85a1.4 1.4 0 0 1 1.4 1.4V10" />
  {:else if id === 'team'}
    <path d="M3 1.75h10a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H7l-4 2.5v-2.5a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 3 1.75Z" />
    <circle cx="6" cy="5.6" r="1.15" fill="currentColor" stroke="none" />
    <circle cx="10" cy="5.6" r="1.15" fill="currentColor" stroke="none" />
    <path d="M4.1 9a2 2 0 0 1 3.9 0 2 2 0 0 1 3.9 0" stroke-width="1.2" />
  {:else if id === 'conversations'}
    <path d="M1.5 5.65C1.5 3.55 3.55 2 6.2 2s4.7 1.55 4.7 3.65S8.85 9.3 6.2 9.3c-.43 0-.88-.05-1.3-.14l-2.7 1.25.65-2.21A3.3 3.3 0 0 1 1.5 5.65Z" />
    <path d="M13.25 6.65a3.24 3.24 0 0 1-.08 5.12l.63 2.2-2.7-1.22c-1.78.4-3.78-.05-4.9-1.17" />
  {:else if id === 'books'}
    <rect x="3.25" y="1.75" width="9.5" height="12.5" rx="1.6" />
    <path d="M5.7 5h4.6M5.65 8.25h.01M8 8.25h.01M10.35 8.25v3M5.65 11.25h.01M8 11.25h.01" />
  {:else if id === 'office'}
    <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
    <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
    <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
    <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
  {:else}
    <rect x="3.5" y="2" width="9.5" height="12" rx="1.5" />
    <path d="M2 5h2.75M2 8h2.75M2 11h2.75M7.5 5.25h2.75" />
  {/if}
</svg>

<style>
  @layer components {
    .sicon {
      flex: none;
      inline-size: var(--sicon-size, 1rem);
      block-size: var(--sicon-size, 1rem);
    }
  }
</style>
