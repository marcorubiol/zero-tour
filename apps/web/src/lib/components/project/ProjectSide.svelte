<script lang="ts" module>
  /** A way out of the show's page to a lens (or a tab) already cut to this show. */
  export interface ProjectShortcut {
    id: string;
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
   *
   * A shortcut is a button with its edge, never a grey word: it is how you
   * leave for the Planner or Cuentas with the show already chosen.
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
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
          <Button variant="secondary" size="xs" onclick={onnewline}>+ {t('line.new_title', locale)}</Button>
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
            <a class="btn--secondary btn--s pside__go" href={s.href} data-testid={`project-shortcut-${s.id}`}>
              <span>{s.label}</span><span aria-hidden="true">→</span>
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
      gap: var(--space-xl);
      min-inline-size: 0;
    }

    .pside__block {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
      min-inline-size: 0;
    }

    .pside__gos {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
    }

    /* The button's own contract (base.css): the whole width, the word at the
       start and its arrow at the end. */
    .pside__go {
      --btn-width: 100%;
      --btn-justify-content: space-between;
      --btn-text-align: start;
    }
  }
</style>
