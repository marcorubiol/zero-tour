<script lang="ts">
  /**
   * ShowBanner — editorial live-arts presence for a show (Carril C).
   *
   * One shared visual treatment ("un tratamiento visual tiene un solo hogar")
   * consumed by the show summary (`variant="hero"`, framing the description)
   * and the space portada's show cards (`variant="strip"`, top frieze).
   *
   * Derives its soft paper wash, border and low-opacity architectural motif ink
   * solely from the show's own tone (`--c` via `accentVarFor`) and the existing
   * identity tokens (`--identity-tint`, `--identity-tint-base`, `--identity-ink-l`,
   * `--mark-stroke`), so all five themes (including `monocromo` and `punk`) and
   * dark mode repaint it automatically with 0 KB of network cost.
   */
  import type { Snippet } from 'svelte';
  import { showMotifFor } from '$lib/show-motif';

  interface Props {
    /** Show accent as a CSS value (`accentVarFor(project)`). Null renders neutral paper while loading. */
    accent?: string | null;
    /** Stable key (`slug` or `id`) driving the deterministic scenic/cartographic motif. */
    seed?: string | null;
    /** `hero` frames a show's description; `strip` is the slim top frieze of a show card. */
    variant?: 'hero' | 'strip';
    children?: Snippet;
  }

  let { accent = null, seed = null, variant = 'hero', children }: Props = $props();

  let motif = $derived(showMotifFor(seed));
  let motifTransform = $derived(
    motif.flip ? `translate(${motif.shiftX} 160) scale(1 -1)` : `translate(${motif.shiftX} 0)`,
  );
</script>

{#snippet artwork()}
  <svg
    class="show-banner__svg"
    viewBox="0 0 640 160"
    preserveAspectRatio="xMaxYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <g transform={motifTransform}>
      {#if motif.kind === 'proscenium'}
        <path class="show-banner__stroke" d="M368 160 A144 144 0 0 1 656 160" />
        <path class="show-banner__hairline" d="M416 160 A96 96 0 0 1 608 160" />
        <path class="show-banner__fill" d="M464 160 A48 48 0 0 1 560 160 Z" />
        <line class="show-banner__hairline" x1="512" y1="8" x2="512" y2="152" />
        <circle class="show-banner__stroke" cx="512" cy="76" r="7" />
      {:else if motif.kind === 'route'}
        <line class="show-banner__hairline" x1="336" y1="112" x2="628" y2="112" />
        <line class="show-banner__hairline" x1="364" y1="54" x2="628" y2="54" />
        <path class="show-banner__stroke" d="M372 112 Q448 20 518 82 T612 46" />
        <circle class="show-banner__fill" cx="518" cy="82" r="18" />
        <circle class="show-banner__stroke" cx="372" cy="112" r="5" />
        <circle class="show-banner__stroke" cx="518" cy="82" r="6" />
        <circle class="show-banner__stroke" cx="612" cy="46" r="5" />
      {:else if motif.kind === 'rigging'}
        <line class="show-banner__hairline" x1="392" y1="0" x2="392" y2="160" />
        <line class="show-banner__stroke" x1="436" y1="0" x2="436" y2="160" />
        <line class="show-banner__hairline" x1="468" y1="0" x2="468" y2="160" />
        <line class="show-banner__stroke" x1="524" y1="0" x2="524" y2="160" />
        <line class="show-banner__hairline" x1="566" y1="0" x2="566" y2="160" />
        <line class="show-banner__hairline" x1="604" y1="0" x2="604" y2="160" />
        <polygon class="show-banner__fill" points="436,0 524,0 604,160 468,160" />
        <line class="show-banner__stroke" x1="360" y1="126" x2="624" y2="34" />
      {:else if motif.kind === 'amphitheatre'}
        <circle class="show-banner__fill" cx="608" cy="80" r="34" />
        <circle class="show-banner__stroke" cx="608" cy="80" r="76" />
        <circle class="show-banner__hairline" cx="608" cy="80" r="120" />
        <circle class="show-banner__stroke" cx="608" cy="80" r="168" />
        <line class="show-banner__hairline" x1="428" y1="20" x2="608" y2="80" />
        <line class="show-banner__hairline" x1="428" y1="140" x2="608" y2="80" />
      {:else if motif.kind === 'horizon'}
        <circle class="show-banner__fill" cx="532" cy="108" r="56" />
        <circle class="show-banner__stroke" cx="532" cy="108" r="56" />
        <path class="show-banner__hairline" d="M352 138 Q480 64 632 126" />
        <line class="show-banner__stroke" x1="340" y1="108" x2="636" y2="108" />
        <circle class="show-banner__stroke" cx="426" cy="64" r="6" />
      {:else}
        <rect class="show-banner__fill" x="452" y="34" width="128" height="92" />
        <rect class="show-banner__stroke" x="452" y="34" width="128" height="92" />
        <line class="show-banner__hairline" x1="380" y1="80" x2="632" y2="80" />
        <line class="show-banner__hairline" x1="516" y1="8" x2="516" y2="152" />
        <line class="show-banner__stroke" x1="418" y1="138" x2="598" y2="22" />
        <circle class="show-banner__stroke" cx="516" cy="80" r="16" />
      {/if}
    </g>
  </svg>
{/snippet}

<div
  class="show-banner show-banner--{variant}"
  class:show-banner--neutral={!accent}
  data-motif={motif.kind}
  aria-hidden={variant === 'strip' ? true : undefined}
  style={accent ? `--c: ${accent}` : undefined}
>
  <div class="show-banner__canvas" aria-hidden="true">
    {@render artwork()}
  </div>
  {#if variant === 'hero' && children}
    <div class="show-banner__body">
      {@render children()}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .show-banner {
      --_c: var(--c, var(--accent-1));
      --_tint: color-mix(in oklch, var(--_c) var(--identity-tint), var(--identity-tint-base));
      --_wash: color-mix(in oklch, var(--_tint) 58%, var(--bg-ultra-light));
      --_fg: oklch(from var(--_c) var(--identity-ink-l) c h);
      --_bd: color-mix(in oklch, var(--_c) 22%, var(--border-color-light));
      --_rule: color-mix(in oklch, var(--_c) 62%, transparent);
      position: relative;
      color: var(--_fg);
    }

    .show-banner--neutral {
      --_wash: var(--bg-ultra-light);
      --_fg: var(--text-faint);
      --_bd: var(--border-color-light);
      --_rule: var(--border-color-dark);
    }

    /* Keep a short scenic band when there is no description. */
    .show-banner--hero {
      display: grid;
      align-items: center;
      min-block-size: 5rem;
      padding: var(--space-l);
      border-radius: var(--radius-xl);
    }

    .show-banner--hero:has(.show-banner__body:not(:empty)) {
      min-block-size: 10rem;
    }

    .show-banner--hero .show-banner__canvas {
      background: linear-gradient(110deg, var(--_wash), var(--_tint));
    }

    .show-banner--hero .show-banner__svg {
      mask-image: linear-gradient(to right, transparent 35%, black 85%);
    }

    /* Slim editorial frieze crowning a show card on the space portada. */
    .show-banner--strip {
      /* Editorial frieze height: quiet stage band over the show card. */
      block-size: 2.75rem;
      border-block-start: var(--line-thick) solid var(--_rule);
      border-block-end: var(--line-hairline) solid var(--_bd);
    }

    .show-banner--strip .show-banner__canvas {
      background: linear-gradient(108deg, var(--bg-ultra-light) 18%, var(--_wash) 100%);
    }

    .show-banner__canvas {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
      pointer-events: none;
    }

    .show-banner__body {
      position: relative;
      color: var(--text-color);
    }

    .show-banner__svg {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      display: block;
    }

    .show-banner__stroke {
      fill: none;
      stroke: color-mix(in oklch, currentColor 22%, transparent);
      stroke-width: var(--mark-stroke);
      vector-effect: non-scaling-stroke;
    }

    .show-banner__hairline {
      fill: none;
      stroke: color-mix(in oklch, currentColor 12%, transparent);
      stroke-width: var(--line-hairline);
      vector-effect: non-scaling-stroke;
    }

    .show-banner__fill {
      fill: color-mix(in oklch, currentColor 7%, transparent);
      stroke: none;
    }

    .show-banner--strip .show-banner__stroke {
      stroke: color-mix(in oklch, currentColor 28%, transparent);
    }

    .show-banner--strip .show-banner__hairline {
      stroke: color-mix(in oklch, currentColor 15%, transparent);
    }

    .show-banner--strip .show-banner__fill {
      fill: color-mix(in oklch, currentColor 9%, transparent);
    }

    @media (max-width: 47.999rem) {
      .show-banner--hero {
        padding-block: var(--space-m);
        padding-inline: var(--space-m);
      }

      .show-banner--hero .show-banner__svg {
        opacity: 0.65;
      }
    }
  }
</style>
