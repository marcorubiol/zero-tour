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
    <p class="iqp__name">{project.name}</p>
    <IdentityMark
      variant="compact"
      accent={previewAccent}
      initials={project.initials}
      {icon}
      slug={project.slug}
      name={project.name}
      size="34px"
    />
  </header>
  <div class="iqp__identity">
    <ProjectIconPicker bind:icon autoSeed={project.slug || project.name} accent={previewAccent} disabled={$save.isPending} />
  </div>

  <div class="iqp__color">
    <AccentSwatchPicker bind:accent autoSlug={project.slug} label={t('project.color', locale)} hideLegend />
    <!-- Space is always reserved so the warning appears without a layout jump. -->
    <p class="iqp__clash">
      {#if colorClash}{t('ui.color_clash', locale, { name: colorClash })}{/if}
    </p>
  </div>

  <div class="iqp__actions">
    <button
      type="button"
      class="iqp__save"
      onclick={() => $save.mutate()}
      disabled={$save.isPending}
    >
      {t('ui.save_identity', locale)}
    </button>

    <hr class="iqp__rule" />

    <button type="button" class="iqp__link" onclick={openFull}>{t('project.edit_title', locale)} →</button>
  </div>
</div>

<EditProjectDialog bind:open={fullOpen} {project} {siblings} />

<style>
  @layer components {
    .iqp {
      inline-size: 18.5rem;
      max-inline-size: min(18.5rem, 92vw);
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      padding: var(--space-m);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      box-shadow: var(--box-shadow-3);
    }

    .iqp__name {
      margin: 0;
      font-family: var(--font-sans);
      font-size: var(--text-l);
      font-weight: 600;
      letter-spacing: var(--tracking-tight);
      color: var(--heading-color);
    }

    .iqp__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }

    /* Eyebrow + monogram input + hint stay a tight group; the larger panel
       gap gives air between this block, the colour picker and the actions. */
    .iqp__identity {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }

    .iqp__color {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }

    /* Colour warning — space reserved (one line) so it never shifts layout. */
    .iqp__clash {
      margin: 0;
      min-block-size: 1.2em;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    /* Save · rule · Edit sit tighter than the panel's roomy rhythm above. */
    .iqp__actions {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }

    .iqp__save {
      font: inherit;
      font-weight: 600;
      font-size: var(--text-s);
      inline-size: 100%;
      padding: var(--space-xs) var(--space-m);
      border: 0;
      border-radius: var(--btn-border-radius);
      background: var(--heading-color);
      color: var(--bg-ultra-light);
      cursor: pointer;
    }
    .iqp__save:hover:not(:disabled) {
      filter: brightness(0.96);
    }
    .iqp__save:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .iqp__rule {
      inline-size: 100%;
      block-size: 0;
      border: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      margin: 0;
    }

    .iqp__link {
      align-self: center;
      background: transparent;
      border: 0;
      padding: 0;
      font: inherit;
      font-size: var(--text-s);
      color: var(--text-muted);
      cursor: pointer;
      text-decoration: none;
    }
    .iqp__link:hover {
      color: var(--text-color);
    }
  }
</style>
