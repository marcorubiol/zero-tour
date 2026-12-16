<script lang="ts">
  /**
   * IdentityQuickPanel (ADR-081) — the quick identity form (monogram + color +
   * "Edit project →"), with NO trigger and NO anchoring of its own. The caller
   * positions it: ProjectIdentityPopover renders it absolute below a trigger;
   * the calendar renders it fixed at the clicked monogram's rect (so it escapes
   * the month cells' overflow:hidden). One form, two mountings.
   *
   * Mounts fresh per open, so it seeds straight from props — no open-latch.
   */
  import { untrack } from 'svelte';
  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, mutateJSON } from '$lib/api';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import EditProjectDialog from '$lib/components/EditProjectDialog.svelte';
  import AccentSwatchPicker from '$lib/components/create/AccentSwatchPicker.svelte';
  import ProjectIconPicker from '$lib/components/create/ProjectIconPicker.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { accentVarFor, accentHue, hueDistance } from '$lib/utils/accent';
  import type { EditableProject, IdentitySibling } from '$lib/utils/identity';
  import { appLocale, t } from '$lib/i18n';

  const locale = appLocale();

  interface Props {
    project: EditableProject;
    siblings?: IdentitySibling[];
    onclose: () => void;
  }

  let { project, siblings = [], onclose }: Props = $props();

  const queryClient = useQueryClient();

  // Panel mounts fresh per open → seed once from props (untrack silences the
  // state_referenced_locally lint; the capture is intentional).
  let accent = $state<string | null>(untrack(() => project.accent ?? null));
  let icon = $state<string | null>(untrack(() => project.icon ?? null));
  let fullOpen = $state(false);

  let previewAccent = $derived(accentVarFor({ slug: project.slug, accent }));

  // Colour warning (soft): the chosen/auto hue is within this many degrees of a
  // sibling's. The accent is a grouping cue, so this informs, never blocks.
  const COLOR_CLASH_DEG = 25;
  let colorClash = $derived.by((): string | null => {
    const mine = accentHue({ slug: project.slug, accent });
    for (const s of siblings) {
      if (s.id === project.id) continue;
      if (hueDistance(accentHue({ slug: s.slug, accent: s.accent }), mine) <= COLOR_CLASH_DEG)
        return s.name ?? t('ui.another_project', locale);
    }
    return null;
  });

  const save = createMutation({
    mutationFn: async () => {
      const res = await mutateJSON<{ project: { id: string; slug: string } }>(
        'PATCH',
        `/api/projects/${project.id}`,
        { accent, icon },
      );
      if (!res?.project) throw new Error('Empty response');
      return res.project;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['project', project.slug] });
      // The calendar chips read the project from the perf/date feeds, not the
      // projects cache — refetch those so the monogram/color repaint there too.
      await queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
      await queryClient.invalidateQueries({ queryKey: ['planner-dates'] });
      onclose();
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message:
          err instanceof ApiError && err.status === 403
            ? t('project.no_permission', locale)
            : t('perf.unexpected', locale),
      });
    },
  });

  function openFull() {
    fullOpen = true;
  }
</script>

<div class="iqp" role="dialog" aria-label={t('project.identity_aria', locale)}>
  <header class="iqp__head">
    <IdentityMark
      variant="full"
      accent={previewAccent}
      initials={project.initials}
      {icon}
      slug={project.slug}
      name={project.name}
      size="var(--control-size-s)"
    />
    <button class="iqp__close hit" type="button" aria-label={t('peek.close', locale)} onclick={onclose}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9-9 9" /></svg>
    </button>
  </header>
  <ProjectIconPicker bind:icon autoSeed={project.slug || project.name} accent={previewAccent} disabled={$save.isPending} />

  <div class="iqp__color">
    <AccentSwatchPicker bind:accent autoSlug={project.slug} label={t('project.color', locale)} disabled={$save.isPending} />
    <!-- Space is always reserved so the warning appears without a layout jump. -->
    <p class="iqp__clash" role="status">
      {#if colorClash}{t('ui.color_clash', locale, { name: colorClash })}{/if}
    </p>
  </div>

  <div class="iqp__actions">
    <button
      type="button"
      class="btn--primary btn--s"
      onclick={() => $save.mutate()}
      disabled={$save.isPending}
    >
      {t('ui.save_identity', locale)}
    </button>

    <button type="button" class="btn--quiet btn--s" onclick={openFull}>{t('project.edit_title', locale)} →</button>
  </div>
</div>

<EditProjectDialog bind:open={fullOpen} {project} {siblings} />

<style>
  .iqp {
    inline-size: min(21rem, 100vw - 2 * var(--shell-gutter));
    max-block-size: min(70dvh, var(--sheet-block));
    overflow-y: auto;
    overscroll-behavior: contain;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-m);
    padding: var(--space-m);
    background: var(--dialog-paper);
    color: var(--text-color);
    border: var(--line-hairline) solid var(--dialog-edge);
    border-radius: var(--radius-xl);
    box-shadow: var(--box-shadow-3);
    font-size: var(--text-s);
  }
  .iqp__head {
    --mark-name-gap: var(--space-s);
    --mark-name-ink: var(--heading-color);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-s);
    font-size: var(--text-m);
    font-weight: 600;
    letter-spacing: var(--heading-letter-spacing);
  }
  .iqp__close {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: var(--control-size-s);
    block-size: var(--control-size-s);
    padding: 0;
    border: 0;
    border-radius: var(--radius-m);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .iqp__close svg {
    inline-size: var(--text-l);
    block-size: var(--text-l);
  }
  .iqp__close:hover {
    background: var(--bg-box-hover);
    color: var(--heading-color);
  }
  .iqp :global(.eyebrow) {
    letter-spacing: normal;
    text-transform: none;
    font-size: var(--text-s);
    font-weight: 600;
    color: var(--heading-color);
  }
  .iqp :global(.icon-picker__grid) {
    gap: var(--space-xs);
  }
  .iqp :global(.icon-picker__btn) {
    border-radius: var(--radius-l);
    min-block-size: var(--touch-target);
  }
  .iqp :global(.icon-picker__btn:not([aria-checked='true'])) {
    border-color: transparent;
    background: var(--bg-light);
    color: var(--text-color);
  }
  .iqp :global(.icon-picker__btn:hover) {
    border-color: var(--text-muted);
  }
  .iqp :global(.icon-picker__btn[aria-checked='true']) {
    box-shadow: 0 0 0 var(--line-hairline) var(--dialog-paper), 0 0 0 var(--line-thin) var(--heading-color);
  }
  .iqp :global(.picker) {
    padding-block-end: 0;
  }
  .iqp :global(.icon-picker__auto), .iqp :global(.hint-reset) {
    min-block-size: max(var(--pointer-target), var(--touch-target));
  }
  .iqp__clash {
    margin: 0;
    min-block-size: 1.25em;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .iqp__actions button {
    inline-size: 100%;
    border-radius: var(--radius-m);
  }
  .iqp__actions {
    display: grid;
    gap: var(--space-2xs);
    margin-block-start: calc(-1 * var(--space-s));
  }
  @media (pointer: coarse) {
    .iqp :global(.icon-picker__grid) {
      grid-template-columns: repeat(auto-fit, minmax(var(--touch-target), 1fr));
    }
  }
</style>
