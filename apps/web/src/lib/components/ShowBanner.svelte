<script lang="ts">
  /**
   * ShowBanner — editorial live-arts artwork for a show (ADR-349).
   *
   * One shared visual treatment consumed by:
   *   - `hero`  — Hoy's editorial poster card & the show summary banner
   *   - `card`  — Full artwork in Projects, or a cover with text on company home
   *   - `strip` — Decorative frieze when rendered without inner content
   *
   * Derives every surface, shadow layer and warm spotlight/sun accent solely
   * from the show's tone (`--c` via `accentVarFor`) and theme tokens in OKLCH,
   * so light mode, dark mode and all five themes (including monochrome where
   * chroma stays 0) repaint automatically at 0 KB network cost.
   */
  import type { Snippet } from 'svelte';
  import { showMotifFor, type ShowMotifKind } from '$lib/show-motif';
  import { coverChoice } from '$lib/show-cover';

  interface Props {
    /** Show accent as a CSS value (`accentVarFor(project)`). Null renders neutral paper while loading. */
    accent?: string | null;
    /** Stable key (`slug` or `id`) driving the deterministic scenic/theatrical artwork. */
    seed?: string | null;
    projectId?: string | null;
    /** A local preview can also explicitly reset to the automatic motif. */
    preview?: ShowMotifKind | null;
    /** `hero`: full editorial cover; `card`: illustrated card header with content inside; `strip`: decorative band. */
    variant?: 'hero' | 'card' | 'strip';
    children?: Snippet;
    /** Optional footer action band on `hero` (e.g. the primary CTA). On a phone
        it sits over the lowered artwork stage so zero text collides with art. */
    stage?: Snippet;
  }

  let { accent = null, seed = null, projectId, preview, variant = 'hero', children, stage }: Props = $props();

  let motif = $derived.by(() => {
    const auto = showMotifFor(seed);
    const kind = preview !== undefined ? preview : projectId ? coverChoice(projectId) : null;
    return kind ? { ...auto, kind } : auto;
  });
  // Gallery cards fill the frame with the scene, without the hero's text margin.
  let artworkOnly = $derived(variant === 'card' && !children);
  let motifTransform = $derived(
    `translate(${Math.max(0, Math.round(motif.shiftX * (motif.flip ? 1 : 0.6)))} 0)`,
  );
</script>

{#snippet artwork()}
  <svg
    class="show-banner__svg"
    viewBox={artworkOnly ? '296 0 344 212' : '0 0 640 240'}
    preserveAspectRatio="xMaxYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <g transform={artworkOnly ? undefined : motifTransform}>
      {#if motif.kind === 'horizon'}
        <!-- Coastal twilight / horizon stage: warm sun disc, terraced hills, calm water -->
        <circle class="art__glow art__cue art__rise" cx="492" cy="86" r="56" />
        <path class="art__glow-soft art__cue art__rise" d="M438 112 h108 l-10 14 h-88 z" />
        <path class="art__l1" d="M230 142 L318 96 L378 118 L434 148 L482 132 L546 106 L640 82 V240 H230 Z" />
        <path class="art__l2" d="M250 162 L352 126 L418 156 L496 140 L572 114 L640 128 V240 H250 Z" />
        <rect class="art__water" x="230" y="158" width="410" height="82" />
        <path class="art__l3" d="M270 174 L366 196 L448 214 L526 184 L640 156 V240 H270 Z" />
        <path class="art__l4" d="M518 198 L640 168 V240 H456 Z" />
        <g class="art__shimmer art__cue art__reflection">
          <line x1="454" y1="170" x2="528" y2="170" />
          <line x1="468" y1="180" x2="518" y2="180" />
          <line x1="476" y1="190" x2="512" y2="190" />
          <line x1="464" y1="202" x2="506" y2="202" />
        </g>
        <g class="art__ink-stroke art__cue art__flight">
          <path d="M392 64 q6 -2 10 4 q2 -5 8 -7" />
          <path d="M416 52 q5 -1 7 3 q2 -4 6 -5" />
          <path d="M432 66 q4 -1 6 2 q1 -3 5 -4" />
        </g>
      {:else if motif.kind === 'proscenium'}
        <!-- Sculptural theatre proscenium: layered velvet arches & warm stage spotlight -->
        <polygon class="art__beam art__cue art__sweep" points="496,-10 564,-10 640,240 342,240" />
        <circle class="art__glow" cx="516" cy="116" r="46" />
        <path class="art__l1" d="M312 240 A192 192 0 0 1 680 240 Z" />
        <path class="art__l2" d="M366 240 A140 140 0 0 1 646 240 Z" />
        <path class="art__l3 art__cue art__wing" d="M428 240 A82 82 0 0 1 592 240 Z" />
        <path class="art__l4 art__cue art__curtain" d="M556 0 Q598 96 640 152 V0 Z" />
        <line class="art__hairline" x1="510" y1="0" x2="510" y2="240" />
        <rect class="art__l4" x="320" y="214" width="320" height="26" />
      {:else if motif.kind === 'route'}
        <!-- Architectural folded paper planes & tour arc -->
        <polygon class="art__l1" points="326,0 520,0 448,240 278,240" />
        <polygon class="art__glow art__cue art__slide" points="484,0 640,0 564,240 416,240" />
        <polygon class="art__paper-fold art__cue art__fold" points="354,240 492,16 534,116 472,240" />
        <polygon class="art__l3" points="424,240 534,116 588,240" />
        <polygon class="art__l4" points="504,240 606,126 640,240" />
        <path class="art__ink-stroke" d="M342 164 Q436 52 518 118 T620 72" />
        <circle class="art__l4" cx="518" cy="118" r="6" />
        <circle class="art__l4" cx="620" cy="72" r="5" />
      {:else if motif.kind === 'rigging'}
        <!-- Concert stage lighting: atmospheric depth, intersecting warm beams & truss -->
        <rect class="art__l1" x="280" y="0" width="360" height="240" />
        <polygon class="art__beam art__cue art__sweep" points="418,0 462,0 594,240 468,240" />
        <polygon class="art__beam art__cue art__cross" points="536,0 584,0 436,240 340,240" />
        <circle class="art__glow art__cue art__slide" cx="502" cy="96" r="42" />
        <path class="art__l3" d="M296 184 Q468 164 640 182 V240 H296 Z" />
        <path class="art__l4" d="M364 202 Q502 188 640 200 V240 H364 Z" />
        <g class="art__hairline">
          <line x1="360" y1="22" x2="640" y2="22" />
          <line x1="360" y1="32" x2="640" y2="32" />
          <line x1="420" y1="22" x2="432" y2="32" />
          <line x1="480" y1="22" x2="492" y2="32" />
          <line x1="540" y1="22" x2="552" y2="32" />
          <line x1="600" y1="22" x2="612" y2="32" />
        </g>
      {:else if motif.kind === 'amphitheatre'}
        <!-- Open-air amphitheatre tiers & warm evening orb -->
        <circle class="art__glow" cx="548" cy="84" r="50" />
        <circle class="art__l1" cx="578" cy="168" r="176" />
        <circle class="art__l2 art__cue art__tier" cx="578" cy="168" r="132" />
        <g class="art__cue art__slide">
          <circle class="art__l3" cx="578" cy="168" r="88" />
          <circle class="art__l4" cx="578" cy="168" r="46" />
          <line class="art__hairline" x1="382" y1="54" x2="578" y2="168" />
          <line class="art__hairline" x1="398" y1="198" x2="578" y2="168" />
        </g>
      {:else}
        <!-- Modernist bauhaus stage geometry: overlapping planes & warm spotlight disc -->
        <rect class="art__l1" x="352" y="24" width="218" height="192" rx="12" />
        <circle class="art__glow art__cue art__slide" cx="542" cy="88" r="54" />
        <polygon class="art__l2 art__cue art__wing" points="374,240 506,72 640,240" />
        <rect class="art__l3" x="454" y="138" width="186" height="102" />
        <polygon class="art__l4" points="518,240 604,138 640,138 640,240" />
        <line class="art__hairline" x1="330" y1="120" x2="640" y2="120" />
        <line class="art__hairline" x1="506" y1="0" x2="506" y2="240" />
      {/if}
    </g>
  </svg>
{/snippet}

<div
  class="show-banner show-banner--{variant}"
  class:show-banner--art={variant === 'card' && !children}
  class:show-banner--neutral={!accent}
  data-motif={motif.kind}
  aria-hidden={variant === 'strip' ? true : undefined}
  style={accent ? `--c: ${accent}` : undefined}
>
  <div class="show-banner__canvas" aria-hidden="true">
    {@render artwork()}
    {#if children || variant !== 'card'}<div class="show-banner__scrim"></div>{/if}
  </div>
  {#if variant !== 'strip' && children}
    <div class="show-banner__body">
      {@render children()}
    </div>
  {/if}
  {#if variant === 'hero' && stage}
    <div class="show-banner__stage">{@render stage()}</div>
  {/if}
</div>

<style>
  @layer components {
    .show-banner {
      --_c: var(--c, var(--accent-1));
      /* Rich editorial palette derived strictly from --_c in OKLab (Cartesian
         interpolation keeps cool blues/indigos true instead of swinging across
         red/peach when mixed with warm paper). Monochrome stays c = 0. */
      --_paper: color-mix(in oklab, var(--_c) 14%, var(--bg-light));
      --_paper-edge: color-mix(in oklab, var(--_c) 22%, var(--border-color-light));
      --_fg: oklch(from var(--_c) var(--identity-ink-l) c h);
      --_l1: color-mix(in oklab, var(--_c) 26%, var(--bg-light));
      --_l2: color-mix(in oklab, var(--_c) 44%, var(--bg-light));
      --_l3: color-mix(in oklab, var(--_c) 68%, var(--heading-color));
      --_l4: color-mix(in oklab, var(--_c) 42%, var(--heading-color));
      --_glow: oklch(from var(--_c) 69% min(c, 0.16) calc(h + 150));
      --_glow-soft: color-mix(in oklab, var(--_glow) 55%, var(--_paper));
      position: relative;
      isolation: isolate;
      overflow: hidden;
      color: var(--_fg);
      background: var(--_paper);
    }

    :global(:root[data-mode='dark']) .show-banner {
      --_paper: color-mix(in oklab, var(--_c) 16%, var(--bg-light));
      --_l1: color-mix(in oklab, var(--_c) 24%, var(--bg-light));
      --_l2: color-mix(in oklab, var(--_c) 38%, var(--bg-light));
      --_l3: color-mix(in oklab, var(--_c) 56%, var(--bg));
      --_l4: color-mix(in oklab, var(--_c) 34%, var(--bg));
      --_glow: oklch(from var(--_c) 66% min(c, 0.16) calc(h + 150));
    }
    :global(:root[data-mode='dark']) .show-banner--hero {
      --_l2: color-mix(in oklab, var(--_c) 48%, var(--bg-light));
      --_l3: color-mix(in oklab, var(--_c) 76%, var(--bg));
      --_l4: color-mix(in oklab, var(--_c) 54%, var(--bg));
    }

    .show-banner--neutral {
      --_paper: var(--bg-light);
      --_paper-edge: var(--border-color-light);
      --_fg: var(--heading-color);
      --_l1: color-mix(in oklch, var(--text-color) 6%, var(--bg-light));
      --_l2: color-mix(in oklch, var(--text-color) 11%, var(--bg-light));
      --_l3: color-mix(in oklch, var(--text-color) 18%, var(--bg-light));
      --_l4: color-mix(in oklch, var(--text-color) 26%, var(--bg-light));
      --_glow: color-mix(in oklch, var(--text-color) 14%, var(--bg-light));
      --_glow-soft: color-mix(in oklch, var(--text-color) 8%, var(--bg-light));
    }

    /* Full editorial cover: Hoy poster & show summary banner. */
    .show-banner--hero {
      display: grid;
      align-content: center;
      align-items: start;
      row-gap: var(--space-s);
      min-block-size: 11.5rem;
      padding: var(--space-l);
      border-radius: var(--radius-xl);
      border: var(--line-hairline) solid var(--_paper-edge);
      box-shadow: var(--shadow-poster-rest);
      transition:
        box-shadow var(--duration-slow) var(--ease-snappy),
        border-color var(--transition);
    }
    @media (hover: hover) {
      .show-banner--hero:hover {
        border-color: color-mix(in oklab, var(--_c) 34%, var(--border-color-light));
        box-shadow: var(--shadow-poster-hover);
      }
    }

    /* Show card cover: title, mark & status live inside the illustrated band. */
    .show-banner--card {
      display: grid;
      align-content: space-between;
      min-block-size: 7.75rem;
      padding: var(--space-m);
      border-block-end: var(--line-hairline) solid var(--_paper-edge);
    }

    /* A poster with its caption below can use the full width for the motif. */
    .show-banner--art {
      padding: 0;
      aspect-ratio: 2;
      inline-size: 100%;
      min-block-size: 0;
    }

    /* Decorative frieze fallback (when rendered empty). */
    .show-banner--strip {
      block-size: 3.5rem;
      border-block-end: var(--line-hairline) solid var(--_paper-edge);
    }

    .show-banner__canvas {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
      pointer-events: none;
    }

    /* Smooth readability scrim: pure warm paper under text on the left,
       a soft editorial catch-light from above, opening to layered artwork right. */
    .show-banner__scrim {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(
          ellipse 68% 92% at 10% 0%,
          color-mix(in oklch, var(--bg-ultra-light) 36%, transparent),
          transparent 72%
        ),
        linear-gradient(
          100deg,
          var(--_paper) 0%,
          color-mix(in oklch, var(--_paper) 94%, transparent) 38%,
          color-mix(in oklch, var(--_paper) 58%, transparent) 58%,
          transparent 78%
        );
    }

    .show-banner--card .show-banner__scrim {
      background: linear-gradient(
        100deg,
        var(--_paper) 0%,
        color-mix(in oklch, var(--_paper) 95%, transparent) 56%,
        color-mix(in oklch, var(--_paper) 48%, transparent) 78%,
        transparent 96%
      );
    }

    .show-banner--strip .show-banner__scrim {
      background: linear-gradient(
        96deg,
        color-mix(in oklch, var(--_paper) 70%, transparent) 0%,
        transparent 60%
      );
    }

    .show-banner__body {
      z-index: 1;
      color: var(--text-color);
      min-inline-size: 0;
    }

    .show-banner__stage {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      pointer-events: none;
    }
    .show-banner__stage:empty {
      display: none;
    }
    .show-banner__stage > :global(*) {
      pointer-events: auto;
    }

    .show-banner__svg {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      display: block;
    }
    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      /* The small gallery tiles keep their short nudge. In the large poster,
         move visible scenery within the SVG, including when a link has focus.
         Only the artwork moves. The hit area and text stay still. */
      .show-banner--card .art__glow {
        transition: transform var(--duration-slow) var(--ease-snappy);
      }
      .show-banner--card:hover .art__glow,
      :global(.pcard:hover) .art__glow {
        transform: translateX(-0.625rem);
      }
      .show-banner--hero .art__cue {
        transform-box: fill-box;
        transform-origin: center top;
        transition: transform calc(2 * var(--duration-slow)) var(--ease-smooth);
      }
      .show-banner--hero :is(.art__tier, .art__reflection, .art__wing, .art__cross, .art__fold) {
        transition-duration: calc(2.5 * var(--duration-slow));
      }
      .show-banner--hero:is(:hover, :has(:focus-visible)) .art__cue {
        transform: var(--_pose);
      }

      /* The lights pivot at their rig. Different depths travel different distances. */
      .art__sweep { --_pose: skewX(-11deg); }
      .art__cross { --_pose: skewX(9deg); }
      .art__slide { --_pose: translateX(-1.5rem); }
      .art__tier { --_pose: translateX(-0.625rem); }
      .art__wing { --_pose: translateX(-1rem); }
      .art__curtain { --_pose: translateX(1.625rem); }
      .art__fold { --_pose: skewX(12deg); }
      .art__rise { --_pose: translate(-1.375rem, -0.75rem); }
      .art__flight { --_pose: translate(2rem, -0.625rem); }
      .art__reflection { --_pose: translateX(-0.75rem); }
    }

    .art__l1 {
      fill: var(--_l1);
    }
    .art__l2 {
      fill: var(--_l2);
    }
    .art__l3 {
      fill: var(--_l3);
      opacity: 0.72;
    }
    .art__l4 {
      fill: var(--_l4);
      opacity: 0.86;
    }
    .art__water {
      fill: var(--_l2);
      opacity: 0.6;
    }
    .art__glow {
      fill: var(--_glow);
      opacity: 0.88;
    }
    .art__glow-soft {
      fill: var(--_glow-soft);
      opacity: 0.75;
    }
    .art__beam {
      fill: var(--_glow);
      opacity: 0.22;
    }
    .art__paper-fold {
      fill: var(--bg-ultra-light);
      opacity: 0.78;
    }
    .art__shimmer {
      stroke: var(--bg-ultra-light);
      stroke-width: 1.5;
      stroke-linecap: round;
      opacity: 0.65;
    }
    .art__ink-stroke {
      fill: none;
      stroke: var(--_l4);
      stroke-width: 1.5;
      stroke-linecap: round;
      opacity: 0.55;
    }
    .art__hairline {
      fill: none;
      stroke: var(--_l4);
      stroke-width: var(--line-hairline);
      opacity: 0.25;
      vector-effect: non-scaling-stroke;
    }

    @media (max-width: 47.999rem) {
      .show-banner--art {
        aspect-ratio: 3;
      }

      .show-banner--hero {
        min-block-size: 9.5rem;
        padding: var(--space-m);
      }

      .show-banner__scrim {
        background: linear-gradient(
          105deg,
          var(--_paper) 0%,
          color-mix(in oklch, var(--_paper) 95%, transparent) 58%,
          color-mix(in oklch, var(--_paper) 55%, transparent) 84%,
          transparent 100%
        );
      }

      /* When a hero carries a non-empty stage (CTA), drop the artwork to a
         bottom stage so every line of text sits over pure tinted paper (AAA
         contrast across all 6 motifs and 10 accents) while the CTA anchors
         over the art. */
      .show-banner--hero:has(.show-banner__stage:not(:empty)) {
        --_stage: 5.25rem;
        align-content: start;
        row-gap: 0;
        min-block-size: 0;
        padding-block-end: 0;
      }
      .show-banner--hero:has(.show-banner__stage:not(:empty)) .show-banner__canvas {
        inset-block-start: auto;
        block-size: var(--_stage);
        border-radius: 0;
      }
      .show-banner--hero:has(.show-banner__stage:not(:empty)) .show-banner__svg {
        inset: auto 0 0 auto;
        inline-size: 160%;
        block-size: auto;
        aspect-ratio: 8 / 3;
        translate: 0 12%;
      }
      .show-banner--hero:has(.show-banner__stage:not(:empty)) .show-banner__scrim {
        background:
          linear-gradient(to bottom, var(--_paper) 0, transparent 62%),
          linear-gradient(
            to right,
            var(--_paper) 0,
            color-mix(in oklch, var(--_paper) 88%, transparent) 34%,
            transparent 62%
          );
      }
      .show-banner--hero:has(.show-banner__stage:not(:empty)) .show-banner__stage {
        align-items: end;
        min-block-size: var(--_stage);
        padding-block-end: var(--space-m);
      }
    }
  }
</style>
