<script module lang="ts">
  // Module-level pending delete timers, as Hoy's: leaving the page never
  // fires the DELETE before the «Deshacer» window is over.
  const pendingRemovals = new Map<string, ReturnType<typeof setTimeout>>();
</script>

<script lang="ts">
  /**
   * APUNTES (ADR-349 § 1, Bloque 1): the private notes saved without a day
   * («Sin colocar», 163 fase 3), on a page of their own. The same read as
   * Hoy (`['notes', 'unplaced']`), the same rows (`DeskUnplaced`): put one on
   * today or on a day of the Planner, or delete it with «Deshacer». A new
   * note opens the note dialog. Narrowed by the scope, as on Hoy.
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { docTitle } from '$lib/doc-title';
  import { mutateJSON } from '$lib/api';
  import { queueableMutateJSON } from '$lib/offline';
  import { addToast } from '$lib/components/Toast.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { usePins } from '$lib/stores/pins.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { buildLineIndex, buildProjectIndex, inScope, resolveScope, type NavWorkspace, type RawLine } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { UNPLACED_NOTES_KEY, unplacedNotesQueryOptions } from '$lib/notes-queries';
  import { dayKeyInTz, plannerDayHref } from '$lib/planner';
  import { viewerTimeZone } from '$lib/datetime';
  import { spaceName } from '$lib/utils/identity';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import DeskUnplaced from '$lib/components/desk/DeskUnplaced.svelte';

  const UNDO_MS = 5_000;
  const locale = appLocale();
  const queryClient = useQueryClient();
  const pins = usePins();
  const creation = useCreation();

  const notesQuery = createQuery(unplacedNotesQueryOptions());
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, workspaces, lineIndex, projectIndex));
  let today = $derived(dayKeyInTz(new Date().toISOString(), viewerTimeZone()));

  let removing = $state(new Set<string>(pendingRemovals.keys()));
  let placed = $state(new Set<string>());
  let busyId = $state<string | null>(null);
  let items = $derived(
    ($notesQuery.data?.items ?? []).filter(
      (n) =>
        !removing.has(n.id) &&
        !placed.has(n.id) &&
        inScope(scope, { workspaceId: n.workspace_id, projectId: n.project_id }),
    ),
  );
  let nameById = $derived(new Map(workspaces.map((w) => [w.id, spaceName(w.name)])));
  const spaceLabel = (id: string) => (scope.isEmpty && workspaces.length > 1 ? (nameById.get(id) ?? null) : null);

  async function place(id: string, day: string) {
    busyId = id;
    try {
      const res = await queueableMutateJSON('PATCH', `/api/notes/${encodeURIComponent(id)}`, { on_day: day });
      if (res.queued) {
        placed = new Set(placed).add(id);
        addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: UNPLACED_NOTES_KEY }),
        queryClient.invalidateQueries({ queryKey: ['planner-agenda-notes'] }),
        queryClient.invalidateQueries({ queryKey: ['planner-day-notes'] }),
      ]);
      addToast({
        tone: 'success',
        message: t('desk.unplaced_placed', locale),
        action: { label: t('ui.open', locale), run: () => void goto(plannerDayHref('day', day)) },
      });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('planner.note_save_error', locale) });
    } finally {
      busyId = null;
    }
  }

  function remove(id: string) {
    removing = new Set(removing).add(id);
    pendingRemovals.set(
      id,
      setTimeout(() => {
        pendingRemovals.delete(id);
        void mutateJSON('DELETE', `/api/notes/${encodeURIComponent(id)}`)
          .catch((err) => {
            addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('planner.note_save_error', locale) });
          })
          .finally(() => {
            void queryClient.invalidateQueries({ queryKey: UNPLACED_NOTES_KEY });
            removing.delete(id);
            removing = new Set(removing);
          });
      }, UNDO_MS),
    );
    addToast({
      tone: 'info',
      message: t('desk.unplaced_deleted', locale),
      duration: UNDO_MS,
      action: {
        label: t('desk.undo', locale),
        run: () => {
          clearTimeout(pendingRemovals.get(id));
          pendingRemovals.delete(id);
          removing.delete(id);
          removing = new Set(removing);
        },
      },
    });
  }
</script>

<svelte:head><title>{docTitle(t('nav.notes', locale))}</title></svelte:head>

<div class="notes" aria-busy={$notesQuery.isPending}>
  <LensHeader>
    {#snippet title()}<LensTitle text={t('nav.notes', locale)} />{/snippet}
    {#snippet tools()}
      <Button size="s" variant="secondary" onclick={() => creation.openNote({})}>{t('notes.new', locale)}</Button>
    {/snippet}
  </LensHeader>

  {#if items.length > 0}
    <DeskUnplaced {items} {today} {spaceLabel} onplace={place} onremove={remove} {busyId} {locale} />
  {:else if !$notesQuery.isPending}
    <EmptyLine text={t('notes.empty', locale)}>
      <button type="button" class="empty-line__act" onclick={() => creation.openNote({})}>{t('notes.new', locale)}</button>
    </EmptyLine>
  {/if}
</div>

<style>
  @layer components {
    .notes {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-l);
      max-inline-size: 58rem;
    }
    @container lenshead (width < 20rem) {
      .notes :global(.lenshead__titlerow) {
        flex-wrap: wrap;
      }
      .notes :global(.lenshead__lead) {
        flex-basis: 100%;
      }
    }
    .notes :global(.unplaced) {
      gap: var(--space-m);
    }
    .notes :global(.unplaced__list),
    .notes :global(.empty-line) {
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-xl);
      padding-inline: var(--space-m);
    }
    .notes :global(.unplaced__row),
    .notes :global(.empty-line) {
      align-items: center;
      gap: var(--space-s) var(--space-l);
      padding-block: var(--space-m);
    }
    .notes :global(.unplaced__row:last-child) {
      border-block-end: 0;
    }
    .notes :global(.unplaced__text) {
      font-size: var(--text-m);
      line-height: 1.5;
    }
    .notes :global(.unplaced__meta) {
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .notes :global(.unplaced__act) {
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s);
    }
    @media (max-width: 47.999rem) {
      .notes :global(.unplaced__acts) {
        inline-size: 100%;
        gap: var(--space-xs);
      }
      .notes :global(.unplaced__date) {
        min-block-size: var(--touch-target);
        min-inline-size: 0;
      }
      .notes :global(.unplaced__act) {
        min-block-size: var(--touch-target);
        padding-inline: var(--space-xs);
      }
    }
  }
</style>
