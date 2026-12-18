<script lang="ts" module>
  /** A way out of the show's page to a lens (or a tab) already cut to this show. */
  export interface ProjectShortcut {
    id: 'planner' | 'conversations' | 'books';
    label: string;
    href: string;
  }
</script>

<script lang="ts">
  /**
   * The context column of a show's page (ADR-349, block 3): the lines that
   * are open, each a link to its page, and the ways out to the lenses cut to
   * this show. On a wide screen it stands at the right of the tabs; under
   * that the page is one column and this goes to its foot, where the page
   * asks for the shortcuts only (`lines` null: Resumen lists the open lines
   * there, so they are not said twice).
   */
  import SectionIcon from '$lib/components/shell/SectionIcon.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import ProjectLines, { type ProjectLineRow } from '$lib/components/project/ProjectLines.svelte';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    /** The show's open lines; null draws no lines block. */
    lines: readonly ProjectLineRow[] | null;
    /** The Líneas tab: every line, the closed ones too. */
    linesHref: string;
    /** Given to whoever edits the show (229, ADR-334): opens the new line's dialog. */
    onnewline?: () => void;
    shortcuts: readonly ProjectShortcut[];
  }

  let { lines, linesHref, onnewline, shortcuts }: Props = $props();

  const locale = appLocale();
</script>

<aside class="pside" aria-label={t('project.side', locale)} data-testid="project-side">
  {#if lines}
    <section class="pside__block" aria-label={t('project.lines_active', locale)} data-testid="project-side-lines">
      <BlockHead title={t('project.lines_active', locale)} count={lines.length > 0 ? lines.length : null}>
        {#if onnewline}
          <!-- A block's action is quiet text at the end of its head (base.css,
               `.block-head__act`): the border is for the screen's one main act. -->
          <button type="button" class="block-head__act" onclick={onnewline}>+ {t('line.new_title', locale)}</button>
        {/if}
      </BlockHead>
      {#if lines.length > 0}
        <ProjectLines {lines} />
      {:else}
        <EmptyLine text={t('project.lines_none_active', locale)} />
      {/if}
      <a class="link-arrow" href={linesHref}>{t('project.lines_all', locale)}</a>
    </section>
  {/if}

  {#if shortcuts.length > 0}
    <section class="pside__block" aria-label={t('project.shortcuts', locale)} data-testid="project-shortcuts">
      <BlockHead title={t('project.shortcuts', locale)} />
      <ul class="pside__gos" role="list">
        {#each shortcuts as s (s.id)}
          <li>
            <a class="pside__go" href={s.href} data-testid={`project-shortcut-${s.id}`}>
              <SectionIcon id={s.id} />
              <span>{s.label}</span><span aria-hidden="true">›</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</aside>

<style>
  @layer components {
    .pside {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      min-inline-size: 0;
    }

    @media (min-width: 64rem) {
      .pside {
        padding-inline-start: var(--space-l);
        border-inline-start: var(--line-hairline) solid var(--border-color-light);
      }
    }

    .pside__block {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }

    .pside__gos {
      margin: 0;
      padding-inline: var(--space-m);
      border-radius: var(--radius-l);
      background: var(--bg-light);
      list-style: none;
    }

    .pside__gos li + li {
      border-block-start: var(--divider-light);
    }

    .pside__go {
      display: flex;
      align-items: center;
      --sicon-size: var(--text-l);
      gap: var(--space-s);
      min-block-size: max(3rem, var(--touch-target));
      padding-block: var(--space-s);
      color: var(--heading-color);
      font-size: var(--text-s);
      font-weight: 500;
      text-decoration: none;
    }

    .pside__go span[aria-hidden] {
      margin-inline-start: auto;
      color: var(--text-muted);
      font-size: var(--text-m);
    }

    .pside__go:focus-visible span[aria-hidden] {
      color: var(--heading-color);
      transform: translateX(2px);
    }
    @media (hover: hover) {
      .pside__go:hover span[aria-hidden] {
        color: var(--heading-color);
        transform: translateX(2px);
      }
    }
  }
</style>
