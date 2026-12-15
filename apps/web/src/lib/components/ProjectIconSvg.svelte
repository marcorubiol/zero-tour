<script lang="ts">
  /**
   * ProjectIconSvg — renders one of the 12 curated geometric live-arts icons
   * on a 24×24 viewBox using `currentColor`. Used by `IdentityMark` and
   * `ProjectIconPicker` so the tile and picker share a single vector source.
   */
  import type { ProjectIconId } from '$lib/project-icon';

  interface Props {
    icon: ProjectIconId;
    class?: string;
  }

  let { icon, class: className = '' }: Props = $props();
</script>

<svg
  class={className}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if icon === 'peaks'}
    <path d="M3 17.5 8 9l4 5 3-4.5 6 8" />
  {:else if icon === 'grid'}
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  {:else if icon === 'pulse'}
    <path d="M3 12h3.5l2-6 3.5 12 2.5-8 2 2H21" />
  {:else if icon === 'stage'}
    <path d="M4.5 19V10a7.5 7.5 0 0 1 15 0v9" />
    <path d="M3 19h18" />
    <path d="M9.5 19v-4.5a2.5 2.5 0 0 1 5 0V19" />
  {:else if icon === 'compass'}
    <circle cx="12" cy="12" r="8.5" />
    <polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" />
  {:else if icon === 'sun'}
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
  {:else if icon === 'wave'}
    <path d="M3 9.5c2.2-2.4 4.5-2.4 6.7 0s4.5 2.4 6.7 0c1.4-1.5 2.8-2 4.6-1.4" />
    <path d="M3 15.5c2.2-2.4 4.5-2.4 6.7 0s4.5 2.4 6.7 0c1.4-1.5 2.8-2 4.6-1.4" />
  {:else if icon === 'spark'}
    <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z" />
  {:else if icon === 'route'}
    <circle cx="6.5" cy="17.5" r="2.2" />
    <circle cx="17.5" cy="6.5" r="2.2" />
    <path d="M8.7 17.5h4.3a3.5 3.5 0 0 0 0-7h-2a3.5 3.5 0 0 1 0-7h4.3" />
  {:else if icon === 'rings'}
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  {:else if icon === 'prism'}
    <polygon points="12,3.5 20.5,12 12,20.5 3.5,12" />
    <path d="M12 3.5v17M3.5 12h17" />
  {:else}
    <path d="M9 17.5V6.5l10-2v11" />
    <circle cx="6.5" cy="17.5" r="2.3" />
    <circle cx="16.5" cy="15.5" r="2.3" />
  {/if}
</svg>
