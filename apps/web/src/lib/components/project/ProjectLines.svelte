<script lang="ts" module>
  /** A line of the show, as the page lists it: what it is and where it opens. */
  export interface ProjectLineRow {
    id: string;
    name: string;
    kind: string;
    status: string;
    href: string;
  }
</script>

<script lang="ts">
  /**
   * The lines of a show, one row each: the kind's glyph, the name and, after
   * it, what kind of line it is; a line that is no longer open says so. The
   * whole row is the link to the line. One drawing for the three places the
   * show's page lists them (ADR-349, block 3): the Líneas tab, the right
   * column on a wide screen and Resumen's quick access on a phone.
   */
  import { appLocale, t, type Locale } from '$lib/i18n';
  import { lineKindGlyph, lineKindLabel } from '$lib/utils/line-kind';

  interface Props {
    lines: readonly ProjectLineRow[];
    testid?: string;
  }

  let { lines, testid }: Props = $props();

  const locale = appLocale();

  /** Open is the rule and goes unsaid; closed and archived are said. */
  function statusWord(status: string, loc: Locale): string | null {
    if (status === 'closed') return t('line.status_closed', loc);
    if (status === 'archived') return t('line.status_archived', loc);
    return null;
  }
</script>

<ul class="plines" role="list" data-testid={testid}>
  {#each lines as line (line.id)}
    {@const status = statusWord(line.status, locale)}
    <li>
      <a class="plines__row" class:plines__row--shut={status !== null} href={line.href} data-testid="project-line">
        <span class="plines__glyph" aria-hidden="true">{lineKindGlyph(line.kind)}</span>
        <span class="plines__name">{line.name}</span>
        <span class="plines__meta">{[lineKindLabel(line.kind, locale), status].filter(Boolean).join(' · ')}</span>
        <span class="plines__go" aria-hidden="true">›</span>
      </a>
    </li>
  {/each}
</ul>

<style>
  @layer components {
    .plines {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      container: plines / inline-size;
    }

    .plines__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      /* A row's height; a finger's on a touch screen (--touch-target). */
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding-block: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-color);
      font-size: var(--text-s);
      text-decoration: none;
    }

    .plines__glyph {
      flex: none;
      inline-size: 1.25em;
      text-align: center;
      color: var(--text-muted);
    }

    .plines__name {
      flex: 1;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      font-weight: 500;
      color: var(--heading-color);
    }

    .plines__row--shut .plines__name {
      color: var(--text-muted);
    }

    .plines__meta {
      flex: none;
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }

    .plines__go {
      flex: none;
      font-size: var(--text-m);
      color: var(--text-muted);
      transition: color var(--transition);
    }

    /* In a narrow column the kind goes under the name's line: the name first
       (the name's basis is 0, so glyph, name and arrow always share a line). */
    @container plines (max-width: 18rem) {
      .plines__row {
        flex-wrap: wrap;
        row-gap: 0;
      }
      .plines__meta {
        order: 1;
        flex-basis: 100%;
        padding-inline-start: calc(1.25em + var(--space-s));
      }
    }

    @media (hover: hover) and (pointer: fine) {
      .plines__row:hover {
        background: var(--bg-box);
      }
      .plines__row:hover .plines__go {
        color: var(--text-color);
      }
    }
  }
</style>
