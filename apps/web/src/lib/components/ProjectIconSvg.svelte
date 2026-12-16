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
  width="1em"
  height="1em"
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
    <path stroke="none" fill="currentColor" d="M1.5 18.5 8.5 4l7 14.5ZM14 10.5 16.5 6.5 23 18.5h-5.1Z" />
  {:else if icon === 'grid'}
    <g stroke="none" fill="currentColor">
      {#each [0, 90, 180, 270] as angle (angle)}
        <path transform="rotate({angle} 12 12)" d="M3 3h2.25a5.5 5.5 0 0 1 5.5 5.5v2.25H8.5A5.5 5.5 0 0 1 3 5.25Z" />
      {/each}
    </g>
  {:else if icon === 'pulse'}
    <path stroke-width="2.45" d="M2.4 12h4.2L9.5 4l5 16 2.9-8h4.2" />
  {:else if icon === 'stage'}
    <path fill="currentColor" stroke="none" d="M3.5 20v-9a8.5 8.5 0 0 1 17 0v9h-5V13a3.5 3.5 0 0 0-7 0v7Z" />
    <path d="M2.5 19.5h19" stroke-width="2.3" />
  {:else if icon === 'compass'}
    <path d="M12.5 3.5a8.5 8.5 0 0 0-9 9M11.5 20.5a8.5 8.5 0 0 0 9-9" stroke-width="2.3" />
    <path d="M20.5 3.5 15 15 3.5 20.5 9 9Z" fill="currentColor" stroke="none" />
  {:else if icon === 'sun'}
    <path stroke="none" fill="currentColor" fill-rule="evenodd" d="M12 1.2 14.5 6 19.65 4.35 18 9.5 22.8 12 18 14.5 19.65 19.65 14.5 18 12 22.8 9.5 18 4.35 19.65 6 14.5 1.2 12 6 9.5 4.35 4.35 9.5 6ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 1 0 0-6.8Z" />
  {:else if icon === 'wave'}
    <path stroke-width="3.4" d="M3 9.5C9 1 15 16 21 7M3 17C9 8.5 15 23.5 21 14.5" />
  {:else if icon === 'spark'}
    <path stroke="none" fill="currentColor" d="M12 1C13.8 8.5 15.5 10.2 23 12 15.5 13.8 13.8 15.5 12 23 10.2 15.5 8.5 13.8 1 12 8.5 10.2 10.2 8.5 12 1Z" />
  {:else if icon === 'route'}
    <path d="M6 19h10.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H18" />
    <g fill="currentColor" stroke="none">
      <circle cx="6" cy="19" r="2.85" />
      <circle cx="18" cy="5" r="2.85" />
    </g>
  {:else if icon === 'rings'}
    <circle cx="12" cy="12" r="8.5" stroke-width="3" />
    <circle cx="12" cy="12" r="3.6" stroke="none" fill="currentColor" />
  {:else if icon === 'prism'}
    <path stroke="none" fill="currentColor" d="M12 1.4 20.25 6 12 10.6 3.75 6ZM2.6 8l8.25 4.65V22L2.6 17.35ZM21.4 8l-8.25 4.65V22l8.25-4.65Z" />
  {:else}
    <path stroke-width="3.9" d="M3 16.5l4-9M8.5 20l7-16M17 16.5l4-9" />
  {/if}
</svg>
