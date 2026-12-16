<script lang="ts">
  import type { TransportMode } from '$lib/travel-stage';

  let { mode, size = '1.2em' }: { mode: TransportMode | 'setup' | 'clash'; size?: string } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" data-icon={mode}>
  {#if mode === 'other'}
    <circle cx="5" cy="18.5" r="2.4" />
    <circle cx="19" cy="5.5" r="2.4" />
    <path d="M7.4 18.5H17a3.25 3.25 0 0 0 0-6.5H7a3.25 3.25 0 0 1 0-6.5h9.6" />
  {:else if mode === 'car'}
    <path d="M3 18v-5l2-3 1.6-4a2 2 0 0 1 1.9-1.3h7a2 2 0 0 1 1.9 1.3l1.6 4 2 3v5zM5 10h14M6.5 14h2m7 0h2M5 18v2m14-2v2" />
  {:else if mode === 'van'}
    <path d="M3.3 17.5H2V7a1.8 1.8 0 0 1 1.8-1.8h11.8q1.6 0 2.4 1.5l3.7 6.2v4.6h-1.6M8 17.5h7.6M13.5 5.3v7h7.6" />
    <circle cx="5.6" cy="17.5" r="2.3" />
    <circle cx="17.9" cy="17.5" r="2.3" />
  {:else if mode === 'bus'}
    <rect x="5" y="2.4" width="14" height="17" rx="2.5" />
    <path d="M5 6h14M5 13h14M8 16h1M15 16h1M7 19.5v2m10-2v2M2.5 8v3m19-3v3" />
  {:else if mode === 'taxi'}
    <path d="M10 5V2.8h4V5m-11 13v-5l2-3 1.6-3.8A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.2L19 10l2 3v5zM5 10h14M6.5 14h1m9 0h1M5 18v2m14-2v2M10.5 13.5h1.5V15h1.5" />
  {:else if mode === 'train'}
    <rect x="5" y="2.5" width="14" height="15.5" rx="3" />
    <path d="M5 11h14M12 3v8M8 14.5h.2M16 14.5h-.2M9 18l-3 3.5M15 18l3 3.5M8 20h8" />
  {:else if mode === 'metro'}
    <circle cx="12" cy="12" r="9.5" />
    <path d="M7.6 16V8l4.4 5.6L16.4 8v8" />
  {:else if mode === 'tram'}
    <path d="M7 2h10M15 2l-4 3 3 2M4 13h16M8 18.5l-2 3m10-3 2 3M7.5 16h.15m8.7 0h.15" />
    <rect x="4" y="7" width="16" height="11.5" rx="2.6" />
  {:else if mode === 'plane'}
    <path d="m3 9 1.8-1.7 7.6 1.2L17.6 3a2.4 2.4 0 0 1 3.4 3.4l-5.5 5.2 1.2 7.6L15 21l-3.6-6.4-4.1 3.6.1 2.5-1.2 1.1-1.4-2.6-2.6-1.4 1.1-1.2 2.5.1 3.6-4.1Z" />
  {:else if mode === 'ferry'}
    <path d="M5.5 11V6h13v5M10 6V3h4v3M5.5 18 2 12.5 12 9l10 3.5-3.5 5.5M12 9v8m-10 3c2 1.4 4 1.4 6 0q4 2.8 8 0c2 1.4 4 1.4 6 0" />
  {:else if mode === 'bicycle'}
    <circle cx="5" cy="16.5" r="3.6" />
    <circle cx="19" cy="16.5" r="3.6" />
    <path d="m5 16.5 4-8h7l-4.9 8H5m6.1 0L8 6H6.5m12.5 10.5L15 4h3" />
  {:else if mode === 'walk'}
    <circle cx="14" cy="4" r="1.7" />
    <path d="m5 12 2-3 5-1.5 3.5 4 3.5 1M12 7.5l-2 6 4 3.5 1 5M10 13.5l-2.2 5L4 21" />
  {:else if mode === 'setup'}
    <path d="M21 7a6 6 0 0 1-7.9 5.8l-7.2 7.3a2 2 0 0 1-2.9-2.9l7.2-7.3A6 6 0 0 1 17 2.2l-3.7 3.7 1 3.1 3.1 1L21 6.4Z" />
  {:else if mode === 'clash'}
    <path d="M10.4 4.4a1.85 1.85 0 0 1 3.2 0l8 14a1.7 1.7 0 0 1-1.5 2.6H3.9a1.7 1.7 0 0 1-1.5-2.6Z" />
    <path d="M12 9v5M12 17v.1" />
  {/if}
</svg>

<style>
  @layer components {
    svg { flex: none; }
  }
</style>
