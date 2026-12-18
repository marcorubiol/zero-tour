<script lang="ts">
  /**
   * IdentityMark — the marks of what is OURS: the company and its shows (and
   * a show's line). Letters are ours; people are a circle (`Avatar`) and
   * outside organizations a square with a drawing (`ChatMonogram`), so no
   * letters here ever stand for someone from outside (ADR-324).
   *
   * Presentational only: it renders the tinted monogram tile (and, in the
   * `full` variant, the name beside it). Interactivity — tap-to-edit — is
   * added by the surfaces that host an editor (the identity popover), never
   * baked in here, so the mark can sit inside a link (calendar event) without
   * nesting interactive elements.
   *
   * Variable contract (philosophy §3): the caller sets `--c` (the accent as a
   * CSS value — `var(--accent-N)` or a literal). The mark derives its own soft
   * background and *legible* foreground from it; the foreground is forced to
   * a fixed lightness via relative-color so 2–3 letters stay readable across
   * every hue.
   *
   * Three variants:
   *   - compact (default) — tint + monogram. Dense chips, list rows.
   *   - full               — tint + monogram + name. Legends, headers.
   *   - bare               — tint only, no letters (same 5:3 tile).
   *
   * ── A TILE FOR THREE (Marco, 2026-11-16, ADR-210) ───────────────────────
   * One measure and one proportion at every size and for 1, 2 or 3
   * characters: a 5:3 cell (width = height × 5/3) drawn for three letters
   * in mono, what does not fill it is centred. The letters never set the
   * width, so a column of monograms starts its names on one vertical. The
   * company's letters keep that same measure on their stage.
   *
   * ── THE COMPANY IS THE STAGE (Marco, 2026-12-02, ADR-324) ───────────────
   * A company is not a subject you look at, it is where its shows stand. So
   * it has no box: its letters in the display serif, lowercase (the norm of
   * `spaceName`), on a line of ink that runs under the shows it carries —
   * `mc VR` standing on one stage. Alone, the stage carries its own letters,
   * or a word («Todo»). Three rules keep it from reading as underlined text:
   * the line overhangs what stands on it, it is never thinner than 2px, and
   * everything on it shares one BASELINE (serif, mono and sans all sit on
   * the same line, so `mc`, `VR` and «Todo» align). The stage pads its top
   * as much as line + bottom pad, so the letters sit on the box's centre and
   * a host that centres the mark (the island) centres the letters.
   *
   * ── ITS SYMBOL (ADR-327) ───────────────────────────────────────────────
   * A company that has one (`space.mark`, `workspace.mark_url`) stands its
   * symbol on the stage instead of its letters: a square of the letters'
   * height, drawn in the stage's ink through its transparency (a CSS mask
   * over `currentColor`), never in its own colours — hue is the shows'.
   *
   * ── MORE THAN ONE SHOW (ADR-306) ────────────────────────────────────────
   * `also` adds project cells after the first, each with its own hue, all on
   * the same stage.
   *
   * ── A LINE (ADR-324) ────────────────────────────────────────────────────
   * `kind` (a line's `line_kind`) hangs a square cell off the show's tile,
   * touching: the show, then the glyph of its kind ringed in the show's hue
   * (`VR│→`, a tour of Vol Ras). Only with one show; a surface that has no
   * room asks for the show alone.
   *
   * ── MONOGRAM + NAME IS ALWAYS A PACK (Marco, 2026-08-09) ────────────────
   * The mark and the name are one object, and the mark comes FIRST — in the
   * reading direction, whichever direction that is. So no surface assembles
   * that pair by hand: it asks for `variant="full"`, and if it needs the pair
   * turned it asks for `run="down"` (a show only: no surface turns a stage).
   */
  import { markText, spaceName } from '$lib/utils/identity';
  import { lineKindSvg } from '$lib/utils/line-kind';
  import {
    projectIconFor,
    resolveProjectMarkMode,
    resolveProjectMarkStyle,
    type ProjectMarkMode,
    type ProjectMarkStyle,
  } from '$lib/project-icon';
  import ProjectIconSvg from '$lib/components/ProjectIconSvg.svelte';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    /** Accent as a CSS value: var(--accent-N) or a literal color. Without
        it there is no project cell: the company alone (with `space`), or in
        `full` just the name beside it. */
    accent?: string | null;
    /** Stored monogram; used when markMode === 'monogram' and for a11y/fallback. */
    initials?: string | null;
    /** Stored geometric icon key (3A + 3B); null = deterministic from slug/name. */
    icon?: string | null;
    /** How the show tile renders: icon (default), monogram, or uploaded logo. */
    markMode?: string | null;
    /** Uploaded custom show logo path (/m/pr/<id>/mark/...). */
    markUrl?: string | null;
    /** Custom logo rendering: original (on paper) or silhouette (white mask over accent). */
    markStyle?: string | null;
    /** Stable project slug for deterministic icon fallback. */
    slug?: string | null;
    /** Entity name — used for the `full` label, aria, and derived fallback. */
    name?: string | null;
    variant?: 'compact' | 'full' | 'bare';
    /** Base tile size; overridable per context via the `--mark` var. */
    size?: string;
    /**
     * THE DENSE TREATMENT — `--mark-mini` tall (12 by 20), a flat corner,
     * and NO RING: at this size a 1px ring takes 15% of the tile and closes
     * on the letters. Every Planner drawing uses it.
     */
    mini?: boolean;
    /**
     * THE STAGE. Give it the company and the mark stands on it: `mc VR`.
     * Pass it WITHOUT an accent and the stage carries the company alone, or
     * with a word in `full` («mc Todo», the selector's form).
     */
    space?: { name?: string | null; initials?: string | null; mark?: string | null } | null;
    /** WHICH WAY THE PACK RUNS. `across` is the sentence; `down` is the
        spine (the board's rail). A show only. */
    run?: 'across' | 'down';
    /** More project cells after the first (ADR-306). */
    also?: {
      accent: string;
      initials?: string | null;
      icon?: string | null;
      markMode?: string | null;
      markUrl?: string | null;
      markStyle?: string | null;
      slug?: string | null;
      name?: string | null;
    }[];
    /** A line's kind: its glyph in a cell hung off the show (ADR-324). */
    kind?: string | null;
    /** Inside a control that already names it: hidden from assistive tech,
        so the name is not read twice. */
    decorative?: boolean;
  }

  let {
    accent,
    initials,
    icon = null,
    markMode = null,
    markUrl = null,
    markStyle = null,
    slug = null,
    name,
    variant = 'compact',
    size,
    mini = false,
    space = null,
    run = 'across',
    also = [],
    kind = null,
    decorative = false,
  }: Props = $props();

  let text = $derived(variant === 'bare' ? '' : markText({ initials, name }));
  let iconId = $derived(projectIconFor(icon, slug ?? name ?? initials));
  let resolvedMode = $derived<ProjectMarkMode>(resolveProjectMarkMode({ markMode, markUrl }));
  let resolvedStyle = $derived<ProjectMarkStyle>(resolveProjectMarkStyle(markStyle));
  let isLogoPaper = $derived(variant !== 'bare' && resolvedMode === 'logo' && Boolean(markUrl) && resolvedStyle === 'original');
  let isWideMono = $derived(variant !== 'bare' && resolvedMode === 'monogram' && text.length >= 3);
  let label = $derived(name ?? text ?? t('picker.kind_project', appLocale()));
  /** The company's letters — the SAME derivation as any monogram, set low by
      the one writer of the norm. */
  let spaceText = $derived(space ? spaceName(markText(space)) : '');
  let spaceLabel = $derived(spaceName(space?.name ?? spaceText));
  let kindSvg = $derived(kind && accent && also.length === 0 ? lineKindSvg(kind) : null);
  /** In `full`, the name goes ON the stage when nothing else stands there
      («mc Todo»); beside the pack otherwise. */
  let nameOnStage = $derived(Boolean(space) && !accent && variant === 'full' && Boolean(name));
</script>

{#snippet tileContent(mode: ProjectMarkMode, style: ProjectMarkStyle, url: string | null | undefined, mono: string, ico: ReturnType<typeof projectIconFor>)}
  {#if mode === 'logo' && url}
    {#if style === 'silhouette'}
      <span class="mark__logo-mask" style={`--mark-src: url("${url}")`} aria-hidden="true"></span>
    {:else}
      <img class="mark__logo-img" src={url} alt="" />
    {/if}
  {:else if mode === 'monogram'}
    <span class="mark__mono" class:mark__mono--1={mono.length <= 1} class:mark__mono--3={mono.length >= 3} aria-hidden="true">{mono}</span>
  {:else}
    <ProjectIconSvg icon={ico} class="mark__svg" />
  {/if}
{/snippet}

{#snippet cells()}
  {#if accent}
    <span
      class="mark__chip"
      class:mark__chip--line={Boolean(kindSvg)}
      class:mark__chip--logo-paper={isLogoPaper}
      class:mark__chip--wide={isWideMono}
      role="img"
      aria-label={label}
      data-icon={variant === 'bare' || resolvedMode !== 'icon' ? undefined : iconId}
      data-mark-mode={variant === 'bare' ? undefined : resolvedMode}
    >
      {#if variant !== 'bare'}
        {@render tileContent(resolvedMode, resolvedStyle, markUrl, text, iconId)}
      {/if}
    </span>
    {#if kindSvg}<span class="mark__kind" data-kind={kind} aria-hidden="true">{@render kindSvg()}</span>{/if}
    {#each also as cell, i (i)}
      {@const cellIcon = projectIconFor(cell.icon, cell.slug ?? cell.name ?? cell.initials)}
      {@const cellMode = resolveProjectMarkMode({ markMode: cell.markMode, markUrl: cell.markUrl })}
      {@const cellStyle = resolveProjectMarkStyle(cell.markStyle)}
      {@const cellMono = markText(cell)}
      <span
        class="mark__chip"
        class:mark__chip--logo-paper={variant !== 'bare' && cellMode === 'logo' && Boolean(cell.markUrl) && cellStyle === 'original'}
        class:mark__chip--wide={variant !== 'bare' && cellMode === 'monogram' && cellMono.length >= 3}
        role="img"
        aria-label={cell.name ?? cellMono}
        data-icon={variant === 'bare' || cellMode !== 'icon' ? undefined : cellIcon}
        data-mark-mode={variant === 'bare' ? undefined : cellMode}
        style={`--c: ${cell.accent}`}
      >{#if variant !== 'bare'}{@render tileContent(cellMode, cellStyle, cell.markUrl, cellMono, cellIcon)}{/if}</span>
    {/each}
  {/if}
{/snippet}

<span
  class="mark mark--{variant}"
  class:mark--mini={mini}
  class:mark--addr={Boolean(space)}
  class:mark--down={run === 'down'}
  aria-hidden={decorative || undefined}
  style={`${accent ? `--c: ${accent}` : ''}${size ? `; --mark: ${size}` : ''}`}
>
  {#if space}
    <span class="mark__stage">
      {#if space.mark}
        <!-- The path is the app's own (`/m/ws/…/mark/…`, a CHECK in the base): safe in a url(). -->
        <span class="mark__space mark__space--symbol" role="img" aria-label={spaceLabel} style={`--mark-src: url("${space.mark}")`}
        ></span>
      {:else}
        <span class="mark__space" role="img" aria-label={spaceLabel}>{spaceText}</span>
      {/if}
      {@render cells()}
      {#if nameOnStage}<span class="mark__name mark__name--stage">{name}</span>{/if}
    </span>
  {:else}
    {@render cells()}
  {/if}
  {#if variant === 'full' && name && !nameOnStage}
    <span class="mark__name">{name}</span>
  {/if}
</span>

<style>
  @layer components {
    .mark {
      /* base tile size — override per context by setting --mark */
      --_m: var(--mark, 1.25rem);
      --_r: calc(var(--_m) * 0.28);

      display: inline-flex;
      align-items: center;
      /* `--space-xs`, not `--space-2xs`: that one is 2 px, and at 2 px the
         name reads as glued to its mark (sweep of 18-12). */
      gap: var(--mark-name-gap, var(--space-xs));
      min-inline-size: 0;
    }
    /* Compact and bare marks hold a fixed-size tile with no truncating name:
       they must never shrink inside flex containers or `.mark__chip` will
       overflow onto the sibling beside it. */
    .mark--compact,
    .mark--bare {
      flex-shrink: 0;
    }
    /* Soft tint + forced-legible fg (relative color: same hue, fixed
       lightness → contrast holds on every hue). Worked out on each cell too,
       so a cell of `also` that sets its own --c takes its own hue. */
    .mark,
    .mark__chip {
      --_c: var(--c, var(--accent-1));
      --_bg: color-mix(in oklch, var(--_c) var(--identity-tint), var(--identity-tint-base));
      --_fg: oklch(from var(--_c) var(--identity-ink-l) c h);
      --_bd: color-mix(in oklch, var(--_c) 26%, transparent);
    }

    /* ── the tile · 1:1 geometric icon square (3A + 3B) ───────────────
       Rich accent square with crisp light stroke icon, keeping `--_fg` on
       `.mark` / `.mark__chip` so `Slip` reads its exact tinted ink contract. */
    .mark__chip,
    .mark__space {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      block-size: var(--_m);
      inline-size: var(--_m);
      font-family: var(--font-mono);
      font-size: calc(var(--_m) * 0.54);
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0;
      text-transform: none;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .mark__chip {
      padding: 0;
      border: 0;
      border-radius: var(--_r);
      background: color-mix(in oklch, var(--_c) 82%, var(--heading-color));
      background: linear-gradient(
        160deg,
        oklch(from var(--_c) var(--mark-enamel-top) c h),
        oklch(from var(--_c) var(--mark-enamel-bot) c h)
      );
      color: var(--accent-fg);
      box-shadow: var(--shadow-enamel);
    }
    .mark__chip--wide {
      inline-size: auto;
      min-inline-size: calc(var(--_m) * 1.45);
      padding-inline: calc(var(--_m) * 0.22);
    }
    .mark__chip :global(.mark__svg) {
      inline-size: calc(var(--_m) * 0.66);
      block-size: calc(var(--_m) * 0.66);
      flex: none;
    }
    /* Custom monogram mode: 1–3 letters in crisp bold sans inside the enamel tile.
       3-letter monograms widen gently (.mark__chip--wide) so glyphs never drop
       below readable optical height. */
    .mark__mono {
      font-family: var(--font-sans);
      font-size: calc(var(--_m) * 0.48);
      font-weight: 700;
      line-height: 1;
      letter-spacing: var(--tracking-tight);
    }
    .mark__mono--1 {
      font-size: calc(var(--_m) * 0.60);
    }
    .mark__mono--3 {
      font-size: calc(var(--_m) * 0.48);
    }
    /* Custom uploaded logo mode: original on clean paper, or white mask over accent. */
    .mark__chip--logo-paper {
      background: var(--bg-ultra-light);
      box-shadow:
        inset 0 0 0 var(--line-hairline) color-mix(in oklch, var(--_c) 24%, var(--border-color-light)),
        var(--box-shadow-1);
    }
    .mark__logo-img {
      inline-size: 82%;
      block-size: 82%;
      object-fit: contain;
      display: block;
      flex: none;
    }
    .mark__logo-mask {
      inline-size: 74%;
      block-size: 74%;
      display: block;
      flex: none;
      background: currentColor;
      mask: var(--mark-src) center / contain no-repeat;
      -webkit-mask: var(--mark-src) center / contain no-repeat;
    }

    /* ── a line · the kind's cell, hung off the show (ADR-324) ──────── */
    .mark__chip--line {
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .mark__kind {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      block-size: var(--_m);
      inline-size: var(--_m);
      border-start-end-radius: var(--_r);
      border-end-end-radius: var(--_r);
      background: var(--identity-tint-base);
      color: var(--_fg);
      box-shadow: 0 0 0 var(--line-hairline) color-mix(in oklch, var(--_c) 60%, transparent) inset;
      font-family: var(--font-sans);
      font-size: calc(var(--_m) * 0.66);
      line-height: 1;
    }

    /* ── mini · the dense treatment (see the `mini` prop) ─────────────── */
    .mark--mini {
      --_m: var(--scope-mark);
      --_r: calc(var(--_m) * 0.28);
    }
    .mark--mini .mark__chip {
      box-shadow: none;
    }
    .mark--mini .mark__chip :global(.mark__svg) {
      inline-size: calc(var(--_m) * 0.70);
      block-size: calc(var(--_m) * 0.70);
    }

    /* ── the company badge · unified with project icon squares ────────
       Clean rounded neutral tile (same height as project squares, no heavy
       underline or serif clash). */
    .mark__stage {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none;
      color: var(--mark-space-ink, var(--heading-color));
    }
    .mark__space {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: var(--_m);
      block-size: var(--_m);
      padding-inline: var(--space-2xs);
      border-radius: var(--_r);
      background: var(--bg-box);
      border: var(--line-hairline) solid var(--border-color-light);
      font-family: var(--font-sans);
      font-size: calc(var(--_m) * 0.46);
      font-weight: 600;
      line-height: 1;
      letter-spacing: 0;
      color: inherit;
    }
    /* The symbol: a square the letters' height, in the stage's ink. */
    .mark__space--symbol {
      min-inline-size: 0;
      inline-size: var(--_m);
      block-size: var(--_m);
      padding: 0;
      border: 0;
      background: currentColor;
      mask: var(--mark-src) center / contain no-repeat;
    }
    .mark--addr .mark__name:not(.mark__name--stage) {
      margin-inline-start: var(--mark-name-gap, var(--space-xs));
    }
    .mark--addr {
      gap: 0;
    }
    .mark__name--stage {
      line-height: 1.25;
      font-weight: 500;
    }

    /* The name's contract: a host may cap it (`--mark-name-max`), give it
       its own ink (`--mark-name-ink`) and its own air from the cells
       (`--mark-name-gap`, on the mark). */
    .mark__name {
      max-inline-size: var(--mark-name-max, none);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--mark-name-ink, var(--text-color));
    }

    /* ── run: down · the same pack, turned ─────────────────────────────
       THE WHOLE PACK TURNS, tile included (Marco, 2026-08-09). Everything
       reads bottom-up — the spine reading — so the stack is REVERSED too,
       which keeps DOM order (mark, then name) true once the axis flips. The
       tile's box is written in logical properties, so it stands on end by
       construction. */
    .mark--down {
      flex-direction: column-reverse;
      align-items: center;
      min-block-size: 0;
    }
    .mark--down .mark__chip,
    .mark--down .mark__name {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .mark--down .mark__name {
      color: inherit;
      max-block-size: 100%;
    }
  }
</style>
