<script lang="ts">
  /**
   * Performance detail — Phase 0.1 trabajo #3, mobile-first (single
   * column; wide screens get breathing room, not a second column).
   *
   * Data: GET /api/performances/:slug?ws=<workspace> — the full bundle
   * (venue, schedule, jsonb, crew, cast, dates, assets, programmer).
   * One Ficha and one Peek frame. Only navigation belongs to the host:
   * the lens owns the overlay URL, the direct page owns its tab and crumbs.
   *
   * The «pase» (brief `ficha-pase`; ADR-212, ADR-213): the piece and its
   * stub, then the day stop by stop (the running order, `placing="stops"`,
   * with a trip's ends, the show without an hour and the night woven in, and
   * the address and the contact hung on their stop). No «Edit details»: the
   * date and the place change in place on the piece, each saving itself;
   * only what does not fit a row (the linked venue, the directory) waits
   * behind «Cambiar de sala…», and the bolo behind its own small dialog.
   */

  import { docTitle } from '$lib/doc-title';
  import { goto } from '$app/navigation';
  import { closePeek, openPeek } from '$lib/peek.svelte';
  import { invalidateDateFeeds } from '$lib/date';
  import { addDaysIso, dayKeyInTz } from '$lib/planner';
  import { deviceCacheActive } from '$lib/offline/query-cache';
  import { copyText } from '$lib/clipboard';
  import Peek from '$lib/components/peek/Peek.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { retryLoad } from '$lib/load-fail';
  import RecordState from '$lib/components/RecordState.svelte';
  import { backThroughHistory, hasAppEntryBefore } from '$lib/back';
  import Button from '$lib/components/Button.svelte';
  import Checkbox from '$lib/components/Checkbox.svelte';
  import VenueEditDialog, { type VenueEditable } from '$lib/components/VenueEditDialog.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Field from '$lib/components/Field.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import PerformanceCopyDialog from './PerformanceCopyDialog.svelte';
  import RunningOrder from '$lib/components/RunningOrder.svelte';
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY, WIDE_QUERY } from '$lib/breakpoints';
  import { revealUnderHead } from '$lib/under-head';
  import YNotes from '$lib/components/YNotes.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import type { Json } from '$lib/db-types';
  import type { KVObject } from '$lib/kv-lines';
  import { dayLabel, dayMonth, dayParts, dualTime, hourMark, localDayISO, viewerTimeZone, formatDay, dayInTz } from '$lib/datetime';
  import { LOCALE_TAG, appLocale, tHere, setRecordSpace, tradeFor } from '$lib/i18n';
  import { phraseText, showPhrase } from '$lib/phrase';
  import {
    HOLD_NOTICE_DEFAULT,
    PERFORMANCE_MENU_STATUSES,
    holdDeadlineLabel,
    isHoldStatus,
    isValidHoldNotice,
    performanceStatusTone,
    performanceStatusLabel,
    type PerformancePatch,
    type PerformanceStatus,
  } from '$lib/performance';
  import type { VenueContact } from '$lib/venue';
  import DirectoryPicker from '$lib/components/DirectoryPicker.svelte';
  import { rosterLabels } from './performance-team';
  import WhoGoes from '$lib/components/planner/WhoGoes.svelte';
  import TeamChatSheet from '$lib/components/TeamChatSheet.svelte';
  import { THREAD_REFRESH_MS, boardUnread, type BoardView } from '$lib/threads';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import type { Commitment } from '$lib/people';
  import { performanceRoster } from '$lib/planner';
  import Select from '$lib/components/Select.svelte';
  import { boloLineText, boloOf, boloOptions, boloPatch, booksHref, type BoloLite } from '$lib/bolo-pick';
  import { fmtCurrency, type MoneyBolo } from '$lib/money';
  import { stayMapParts, stayOn } from '$lib/stay';
  import { usePins } from '$lib/stores/pins.svelte';
  import { lensOn } from '$lib/lenses.svelte';
  import { performanceBoloQueryOptions, projectBolosQueryOptions } from '$lib/bolo-queries';
  import { activeProjectsQueryOptions, meQueryOptions, projectPreparationQueryOptions, teamQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { closerFirstName, readManual, readManualStates, readPreparation, thingRank, type ManualEstado, type Preparation } from '$lib/preparation';
  import { goingPersonIds, type GoingPerson } from '$lib/bolo-access';
  import RecordHead from '$lib/components/RecordHead.svelte';
  import { spaceCrumb, type Crumb } from '$lib/record-crumbs';
  import { isGuestIn } from '$lib/workspace-role';
  import { passToneVar, type PassBox, type PassClosed, type PassLine } from './RecordPass.svelte';
  import PerfReadyBand from './PerfReadyBand.svelte';
  import Ficha from './Ficha.svelte';
  import FichaTalk from './FichaTalk.svelte';
  import FichaVenue from './FichaVenue.svelte';
  import FichaPapers, { type FichaMaterial } from './FichaPapers.svelte';
  import FichaExpenses from './FichaExpenses.svelte';
  import FichaDossier, { type DossierCell, type DossierSectionKey } from './FichaDossier.svelte';
  import Proposal from '$lib/components/Proposal.svelte';
  import ExpenseDialog from '$lib/components/ExpenseDialog.svelte';
  import type { ExpenseAnchor, ExpenseItem } from '$lib/expense';
  import type { RiderDiff, RiderVersion } from '$lib/rider-version';
  import MoreGlyph from '$lib/components/MoreGlyph.svelte';
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import { peekSheet } from '$lib/peek.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { daysBetween } from '$lib/away';
  import { passFigure, passWhenWord } from '$lib/pass-read';
  import { logisticsLines, mapsHref, telHref, venueCall } from '$lib/ahora';
  import StayBlock, { staysOfDayQuery } from '$lib/components/StayBlock.svelte';
  import { performancePageQuery, performanceScheduleQuery, performanceTripsQuery } from '$lib/ahora-feeds.svelte';
  import PlacesHere from '$lib/components/PlacesHere.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import SunView from '$lib/components/sun/SunView.svelte';
  import Switch from '$lib/components/Switch.svelte';
  import { isOutdoor, outdoorPatch } from '$lib/outdoor';
  import { otherDayTrips, tripStops, type ExtraStop, type TripStop } from '$lib/pass-stops';
  import TripGroup from '$lib/components/TripGroup.svelte';
  import TripStops from '$lib/components/TripStops.svelte';
  import { dayStopsQuery } from '$lib/travel-stop-feed';
  import type { RoadsheetTrip } from '$lib/roadsheet';
  import { dayOf } from '$lib/running-order';
  import { hasJsonContent } from '$lib/components/JsonKV.svelte';
  import {
    isUrgentThing,
    performanceMissing,
    performanceReadiness,
    type PerformanceMissing,
    type PerformanceMissingInput,
    type ReadinessBox,
  } from '$lib/record-missing';
  import { ROADSHEET_ROLES, type RoadsheetRole, type RoadsheetShare } from '$lib/roadsheet';
  import { sheetLinksLive } from '$lib/roadsheet-wall';
  import type { TeamMember } from '$lib/roadsheet-late';
  import RoadsheetShareList from './RoadsheetShare.svelte';
  import RoadsheetPreview from './RoadsheetPreview.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import { page } from '$app/state';
  import JsonKV from '$lib/components/JsonKV.svelte';
  import { setCommitment } from '$lib/commitments';
  import PerfTabs, { type PerfTabItem } from './PerfTabs.svelte';
  import PerfClash, { clashSentence, type ClashItem } from './PerfClash.svelte';
  import PerfClashStrip from './PerfClashStrip.svelte';
  import PerfPromoter from './PerfPromoter.svelte';
  import PerfRiderTech from './PerfRiderTech.svelte';
  import {
    DEFAULT_PERF_TAB,
    PERF_TABS,
    PERF_TAB_WORD,
    isPerfTab,
    perfDoorTarget,
    perfPanelId,
    perfTabHref,
    perfTabId,
    perfTabOf,
    type PerfTab,
  } from './perf-tabs';
  import { clashFeed, clashKey, perfClashes, readAcknowledged, writeAcknowledged } from './perf-clash';

  type PersonEmbed = {
    id: string;
    slug: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    organization_name?: string | null;
  };

  type Bundle = {
    performance: {
      id: string;
      slug: string | null;
      workspace_id: string;
      venue_id: string | null;
      performed_at: string;
      status: string;
      venue_name: string | null;
      city: string | null;
      country: string | null;
      notes: string | null;
      /** ADR-226: the note every shared link carries; null on a base without the column. */
      shared_note?: string | null;
      /** ADR-226: who the venue calls (a person of the team); null = the company. */
      venue_contact_person_id?: string | null;
      /** 217 (ADR-328): this performance's exception to its show's «al aire libre»; null = as the show. */
      outdoor?: boolean | null;
      /** 217: where the audience looks, compass degrees; null = undecided. */
      audience_facing?: number | null;
      hold_notice_days: number | null;
      /** `custom_fields.preparation` is the hand things' state (ADR-221). */
      custom_fields?: Json;
      load_in_at: string | null;
      soundcheck_at: string | null;
      start_at: string | null;
      loadout_at: string | null;
      wrap_at: string | null;
      schedule?: Array<{ kind: string | null; label: string | null; at: string; ends_at: string | null }>;
      logistics: Json;
      hospitality: Json;
      technical: Json;
      venue: {
        id: string;
        slug: string | null;
        name: string;
        city: string | null;
        country: string | null;
        address: string | null;
        capacity: number | null;
        timezone: string | null;
        contacts?: Json;
      } | null;
      line: { id: string; slug: string; name: string; kind: string } | null;
      project: {
        id: string;
        slug: string;
        name: string;
        accent: string | null;
        initials?: string | null;
        icon?: string | null;
        mark_mode?: string | null;
        mark_url?: string | null;
        mark_style?: string | null;
        outdoor?: boolean;
      } | null;
      conversation: {
        id: string;
        slug: string;
        status: string;
        person: PersonEmbed | null;
        organization?: { name: string } | null;
      } | null;
      crew_assignment: Array<{
        id: string;
        role: string;
        notes: string | null;
        person: PersonEmbed | null;
      }>;
      cast_override: Array<{
        id: string;
        role: string;
        reason: string | null;
        person: PersonEmbed | null;
        replaces_person: { id: string; full_name: string } | null;
      }>;
      /** ADR-103 — each person's «voy / no voy». */
      commitments?: Commitment[];
      date: Array<{
        id: string;
        kind: string;
        status: string;
        title: string | null;
        starts_at: string;
        ends_at: string | null;
        all_day: boolean;
        venue_name: string | null;
        city: string | null;
        venue: { timezone: string | null } | null;
      }>;
      asset_version: Array<{
        id: string;
        kind: string;
        direction: string;
        url: string;
        notes: string | null;
        uploaded_at: string | null;
      }>;
    };
    cast_members: Array<{
      id: string;
      role: string;
      notes: string | null;
      person: PersonEmbed | null;
    }>;
    line_materials?: FichaMaterial[];
  };

  interface Props {
    workspaceSlug: string;
    slug: string;
    /** Drawn in the vistazo (ADR-139 p1): no document title, and a delete closes the panel. */
    inPeek?: boolean;
  }

  let { workspaceSlug, slug, inPeek = false }: Props = $props();
  setRecordSpace(() => workspaceSlug);
  const t = tHere();
  // «Crear el bolo» in Cuentas leaves your scope alone when it already shows
  // the project. The bolo links keep `scope=p:`: a click peeks the bolo, and
  // the peek reads its project there (`peekFromLink`).
  const pins = usePins();
  let booksHere = $derived({ pins: pins.pins, workspaceSlug });

  // One key with the pocket's preload of today's and tomorrow's pages (G5, ADR-292).
  const queryOptions = ownedStore(() => ({ ...performancePageQuery<Bundle>(workspaceSlug, slug), retry: retryLoad }));

  const query = createQuery(queryOptions);

  const wsQuery = createQuery(workspacesQueryOptions());
  let activeWorkspaceName = $derived(
    $wsQuery.data?.items.find((w) => w.slug === workspaceSlug)?.name ?? workspaceSlug,
  );

  // ── Write path (ADR-043): status menu + details dialog ─────────────────
  const queryClient = useQueryClient();

  const patchMutation = createMutation({
    mutationFn: async (patch: PerformancePatch) => {
      const body = await mutateJSON<{
        performance?: unknown;
        schedule_rezoned?: { from: string; to: string };
        schedule_rezone_failed?: { from: string; to: string };
      }>(
        'PATCH',
        `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
        patch,
      );
      if (!body?.performance) throw new Error(t('perf.unexpected_response', locale));
      return body;
    },
    onSuccess: (body, patch) => {
      dialogOpen = false;
      boloDialogOpen = false;
      markSaved();
      // The row the PATCH answers goes into the cache now: reopening «Edit
      // details» before the refetch lands must not fill the form from the old
      // row (a «save as venue» would read «None» and unlink it on the next
      // save). The embeds are not in the answer: the venue's stays only while
      // the link is the same, and the refetch brings the rest.
      queryClient.setQueryData<Bundle>(['performance', { ws: workspaceSlug, slug }], (old) => {
        if (!old) return old;
        const row = body.performance as Partial<Bundle['performance']>;
        const venueId = row.venue_id === undefined ? old.performance.venue_id : row.venue_id;
        return {
          ...old,
          performance: {
            ...old.performance,
            ...row,
            venue: old.performance.venue?.id === venueId ? old.performance.venue : null,
          },
        };
      });
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
      // 217: another venue or city is another sun (its key carries the place too).
      if (perf && ('venue_id' in patch || 'city' in patch || 'country' in patch)) {
        void queryClient.invalidateQueries({ queryKey: ['performance-sun', perf.id] });
      }
      // Mover una función de bolo cambia el enlace y el recuento de los dos.
      if ('bolo_id' in patch) void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      // Relinked to a venue in another zone: the running order kept its wall
      // clock and moved to new instants (the PATCH asks the collab doc, which
      // owns the order, ADR-090 P2). Say so, or say it could not.
      if (body.schedule_rezoned) {
        void queryClient.invalidateQueries({ queryKey: ['schedule'] });
        addToast({
          tone: 'info',
          message: t('planner.ro_rezoned', locale, body.schedule_rezoned),
        });
      } else if (body.schedule_rezone_failed) {
        addToast({ tone: 'warning', message: t('planner.ro_rezone_failed', locale) });
      }
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: t('perf.try_again', locale, {
          error: err instanceof Error ? err.message : t('perf.unexpected', locale),
        }),
      });
    },
  });

  /**
   * Logística, acogida y técnica, línea a línea (Marco, 2026-10-20): the
   * same PATCH, without the generic mutation's toast. These save in place,
   * so «guardado» and a failure are said on the row (`JsonKVEdit`), never in
   * a corner (ADR-139 p7).
   */
  async function saveJson(field: 'logistics' | 'hospitality' | 'technical', next: KVObject) {
    await mutateJSON(
      'PATCH',
      `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
      { [field]: next } satisfies PerformancePatch,
    );
    void queryClient.invalidateQueries({ queryKey: ['performance'] });
    void queryClient.invalidateQueries({ queryKey: ['ahora-roadsheet'] });
  }

  /* CANCELAR SE CONFIRMA (Marco, 2026-10-18). Es la única puerta para
     cancelar una función: la Agenda tenía un «soltado» de un clic que se
     leía como estado y cancelaba un bolo firme. Aquí se pregunta antes. */
  let confirmCancelOpen = $state(false);
  function changeStatus(status: PerformanceStatus) {
    if (!perf || perf.status === status) return;
    if (status === 'cancelled') {
      confirmCancelOpen = true;
      return;
    }
    $patchMutation.mutate({ status });
  }

  const locale = appLocale();

  /** «Cambiar de sala…»: the linked venue and the directory (ADR-213). */
  let dialogOpen = $state(false);
  let fVenue = $state('');
  let fCity = $state('');
  let fCountry = $state('');
  let fVenueId = $state('');
  // «Save as venue» is kept as an intent and done by «Save» (ADR-139 p7).
  let fSaveAsVenue = $state(false);
  // ADR-080 §2 — hold decision notice, in place while the gig is hold*.
  // null = empty = standard default.
  let fHoldNotice = $state<number | null>(null);
  let holdNoticeBad = $state(false);
  // ADR-087 · § 36 — el bolo del que cuelga; '' = sin bolo.
  let fBolo = $state('');
  let boloDialogOpen = $state(false);

  function openVenueDialog() {
    if (!perf) return;
    fVenue = perf.venue_name ?? '';
    fCity = perf.city ?? '';
    fCountry = perf.country ?? '';
    fVenueId = perf.venue_id ?? '';
    fSaveAsVenue = false;
    dialogOpen = true;
  }

  function openBolo() {
    fBolo = currentBoloId ?? '';
    boloDialogOpen = true;
  }

  // ── Each change saves itself (ADR-139 p4, p7; ADR-213) ─────────────────
  let saved = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  function markSaved() {
    saved = true;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => (saved = false), 2000);
  }
  /** One field, one PATCH: «Guardado» on the piece, a failure in a toast. */
  function savePatch(patch: PerformancePatch) {
    $patchMutation.mutate(patch);
  }

  let editingDate = $state(false);
  let editingPlace = $state(false);
  function onDateChange(value: string) {
    if (!perf || !value || value === perf.performed_at.slice(0, 10)) return;
    savePatch({ performed_at: value });
  }
  /** A text field of the place, saved when it changes; empty is null. */
  function onPlaceChange(field: 'venue_name' | 'city' | 'country', value: string) {
    if (!perf) return;
    const next = value.trim() || null;
    if (next === (perf[field] ?? null)) return;
    savePatch({ [field]: next });
  }
  function onHoldNoticeChange() {
    holdNoticeBad = !isValidHoldNotice(fHoldNotice);
    if (holdNoticeBad || !perf || fHoldNotice === perf.hold_notice_days) return;
    savePatch({ hold_notice_days: fHoldNotice });
  }
  $effect(() => {
    if (perf) fHoldNotice = perf.hold_notice_days;
  });

  /** Focus a field the moment it appears (the date opened in place). */
  function focusNow(node: HTMLInputElement) {
    node.focus();
  }

  // «Cambiar de sala…»: the venue asked for with «Save as venue» is made
  // now, then linked in the same PATCH; if it cannot be made, nothing else
  // is written either.
  async function saveVenue() {
    let venueId = fVenueId || null;
    if (fSaveAsVenue && !venueId && fVenue.trim()) {
      try {
        venueId = (await $promoteVenue.mutateAsync()).id;
      } catch {
        return;
      }
    }
    $patchMutation.mutate({
      venue_name: fVenue.trim() || null,
      city: fCity.trim() || null,
      country: fCountry.trim() || null,
      venue_id: venueId,
    });
  }

  function saveBolo() {
    const next = boloPatch(currentBoloId, fBolo);
    if ('bolo_id' in next) $patchMutation.mutate(next);
    else boloDialogOpen = false;
  }

  let bundle = $derived($query.data ?? null);
  let perf = $derived(bundle?.performance ?? null);

  // WHO WRITES HERE (`edit:performance` on the project): the running order's
  // own answer (`/api/schedule`), under its key, so the two share one
  // request. Only an explicit «no» takes the doors away (as the lenses and
  // access do): a guest of a bolo reads the performance, its board and its
  // road sheet, and is offered no editor that would answer 403.
  const editQuery = createQuery(
    ownedStore(() => ({
      ...performanceScheduleQuery<{ slots: unknown[]; can_edit: boolean }>(perf?.id ?? ''),
      enabled: Boolean(perf?.id),
    })),
  );
  /* Only a «yes» edits (Neon B3): unknown (loading, no network, never kept)
     shows no edit, no «Borrar función…». */
  let canEdit = $derived($editQuery.data?.can_edit === true);

  // «Invitar» (ADR-173 § 10, plan del público § 6.1): una invitación en
  // borrador con proyecto y función puestos, sin destinatarios; en su pantalla
  // se elige la lista, profesionales o los dos.
  const inviteAccess = createQuery(
    ownedStore(() => ({
      queryKey: ['can-invite', perf?.workspace_id ?? '', perf?.project?.id ?? ''] as const,
      enabled: Boolean(perf?.workspace_id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ can_invite: boolean }>(
          `/api/mailout/invitation?workspace_id=${perf!.workspace_id}&project_id=${perf!.project?.id ?? ''}`,
          signal,
        ),
    })),
  );
  let canInvite = $derived($inviteAccess.data?.can_invite === true);
  const invite = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string }>('POST', '/api/mailout/invitation', {
        workspace_id: perf!.workspace_id,
        performance_id: perf!.id,
      }),
    onSuccess: (r) => {
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      }),
  });

  // ADR-087 · § 36 — DE QUÉ BOLO CUELGA. `bolo_id` no viaja en el bundle (es
  // dinero, fuera del SELECT por columnas), así que se lee aparte por la
  // puerta de `read:money`. Sin fila, la ficha no dice nada del trato ni
  // ofrece cambiarlo: «no te toca» y «sin bolo» no se distinguen.
  const boloLinkQuery = createQuery(
    ownedStore(() => performanceBoloQueryOptions(perf?.id ?? '')),
  );
  let boloLink = $derived($boloLinkQuery.data ?? null);
  let boloReadable = $derived(boloLink?.readable === true);
  let currentBoloId = $derived(boloLink?.readable ? boloLink.bolo_id : null);
  const projectBolosQuery = createQuery(
    ownedStore(() => projectBolosQueryOptions(perf?.project?.id ?? '', boloReadable)),
  );
  let projectBolos = $derived<BoloLite[]>($projectBolosQuery.data?.items ?? []);
  let currentBolo = $derived(projectBolos.find((b) => b.id === currentBoloId) ?? null);
  let bolosOptions = $derived(boloOptions(projectBolos, locale, currentBoloId, tradeFor(workspaceSlug)));
  // El campo solo existe si el enlace se pudo leer Y hay algo que elegir:
  // guardar sin saber el valor actual lo borraría.
  // Y si el bolo actual no está entre las opciones (borrado, fuera del
  // límite), tampoco: el desplegable diría «sin bolo» sobre uno que existe.
  let showBoloSelect = $derived(
    boloReadable &&
      bolosOptions.length > 1 &&
      (currentBoloId === null || currentBolo !== null),
  );
  // Quien lee dinero en un proyecto sin bolos: el campo apagado y el enlace
  // a Cuentas, igual que en el alta.
  let showBoloEmpty = $derived(
    boloReadable &&
      currentBoloId === null &&
      $projectBolosQuery.isSuccess &&
      bolosOptions.length === 1,
  );

  // ADR-080 §2 — the notice field rides the dialog only for hold* gigs.
  let showHoldNotice = $derived(Boolean(perf && isHoldStatus(perf.status)));

  // Address: Space › Project › [Line ›] Función. The title is the venue (a
  // performance has no name of its own), so the address ends with the kind.
  let crumbs = $derived.by<Crumb[]>(() => {
    // A guest of the space (here through a bolo) has no portada of it to go
    // back to: the space is named, not linked.
    const space = spaceCrumb(activeWorkspaceName, workspaceSlug);
    const out: Crumb[] = [
      isGuestIn($wsQuery.data?.items.find((w) => w.slug === workspaceSlug)) ? { ...space, href: undefined } : space,
    ];
    if (perf?.project) {
      out.push({ label: perf.project.name, href: `/app/${workspaceSlug}/project/${perf.project.slug}/` });
      if (perf.line) {
        out.push({
          label: perf.line.name,
          href: `/app/${workspaceSlug}/project/${perf.project.slug}/line/${perf.line.slug}`,
        });
      }
    }
    out.push({ label: t('perf.label', locale) });
    return out;
  });

  // ── Delete (ADR-052) — for gigs created by mistake. A gig that fell
  // through is status `cancelled`, not a deletion. ─────────────────────
  let confirmDeleteOpen = $state(false);

  const deleteMutation = createMutation({
    mutationFn: () =>
      mutateJSON(
        'DELETE',
        `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
      ),
    onSuccess: async () => {
      confirmDeleteOpen = false;
      dialogOpen = false;
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
      // money v3: lo que cuenta una función borrada es su bolo, no un feed
      // de funciones con caché (`money-performances` ya no existe).
      void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      addToast({ tone: 'success', message: t('perf.deleted', locale) });
      // Calendar se llama Planner desde ADR-088; la ruta vieja solo vive como
      // redirect del servidor, y desde aquí costaba una recarga entera.
      if (inPeek) closePeek();
      else await goto('/app/planner');
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_deleted', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  // ── Venue entity (ADR-049) — after the `perf` derived: the ownedStore
  // callback runs on creation and would hit the TDZ otherwise. ─────────
  type VenueLite = {
    id: string;
    name: string;
    city: string | null;
    country: string | null;
    address: string | null;
    capacity: number | null;
    timezone: string | null;
    contacts: VenueContact[];
    notes: string | null;
  };

  const venuesOptions = ownedStore(() => {
    const wsId = perf?.workspace_id ?? '';
    return {
      queryKey: ['venues', wsId] as const,
      enabled: dialogOpen && Boolean(wsId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: VenueLite[] }>(`/api/venues?workspace_ids=${wsId}`, signal),
    };
  });
  const venuesQuery = createQuery(venuesOptions);
  let venues = $derived($venuesQuery.data?.items ?? []);

  // Promote the typed venue fields to a venue row, from «Save» only (see
  // saveEdit). Idempotent server-side: an existing name+city match returns
  // the existing venue.
  const promoteVenue = createMutation({
    mutationFn: async () => {
      const body = await mutateJSON<{ venue?: VenueLite }>('POST', '/api/venues', {
        workspace_id: perf!.workspace_id,
        name: fVenue.trim(),
        city: fCity.trim() || null,
        country: fCountry.trim() || null,
      });
      if (!body?.venue) throw new Error(t('perf.unexpected_response', locale));
      return body.venue;
    },
    onSuccess: (venue) => {
      fVenueId = venue.id;
      fSaveAsVenue = false;
      void queryClient.invalidateQueries({ queryKey: ['venues'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('perf.venue_not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
  // A venue adopted from the directory is linked at once; the free-text
  // fields take its words only when they are empty (never overwritten).
  function onDirectoryAdopt(venue: { id: string; name: string; city: string | null; country: string | null }) {
    fVenueId = venue.id;
    if (!fVenue.trim()) {
      fVenue = venue.name;
      fCity = venue.city ?? '';
      fCountry = venue.country ?? '';
    }
    void queryClient.invalidateQueries({ queryKey: ['venues'] });
  }

  // ── Venue edit (ADR-053): one editor, `VenueEditDialog`, also drawn by
  // the venue's own record (ADR-164 § 1). ────────────────────────────────
  let venueEditOpen = $state(false);
  let editingVenue = $derived<VenueEditable | null>(venues.find((vn) => vn.id === fVenueId) ?? null);

  function openVenueEdit() {
    if (editingVenue) venueEditOpen = true;
  }

  let loading = $derived($query.isPending);

  const viewerTz = viewerTimeZone();

  // Timezone rule (spec § Timezone rule): hours are the VENUE's wall clock,
  // falling back to the home space's when no venue is linked, never silently
  // the browser's. The running order (ADR-090 P3) types its hours here; the
  // details dialog no longer carries the five slots.
  let workspaceTz = $derived(
    $wsQuery.data?.items.find((w) => w.slug === workspaceSlug)?.timezone ?? null,
  );

  // «Con <organización>»: who the deal is with, a fact of the head that opens
  // the conversation (ADR-138 § 6, ADR-164 § 3). Its organization, else the
  // contact's own, else the contact.
  let withWhom = $derived.by(() => {
    const c = perf?.conversation;
    if (!c) return null;
    const name = c.organization?.name || c.person?.organization_name || c.person?.full_name || '';
    const key = c.slug || c.id;
    return name ? { name, slug: key, href: `/app/${workspaceSlug}/conversation/${encodeURIComponent(key)}` } : null;
  });

  let title = $derived(
    perf?.venue?.name ?? perf?.venue_name ?? perf?.project?.name ?? slug,
  );
  let placeLine = $derived(
    perf
      ? [perf.venue?.city ?? perf.city, perf.venue?.country ?? perf.country]
          .filter(Boolean)
          .join(', ')
      : '',
  );

  // Timezone rule: a related date renders on ITS venue's day, falling back
  // to the gig's venue, then the home space — never silently the browser's.
  // All-day rows are calendar dates: UTC-anchored, no zone shifting.
  function formatDateRow(d: {
    starts_at: string;
    all_day: boolean;
    venue: { timezone: string | null } | null;
  }): string {
    if (d.all_day) return dayMonth(d.starts_at);
    const tz = d.venue?.timezone ?? perf?.venue?.timezone ?? workspaceTz ?? viewerTz;
    return formatDay(dayInTz(d.starts_at, tz), { locale: LOCALE_TAG[locale] });
  }

  /** The word for a DB enum value (date kind, asset direction/kind); the raw
      value with spaces when the dictionary has no word for it. */
  function enumWord(prefix: string, value: string): string {
    const key = prefix + value;
    const word = t(key, locale);
    return word === key ? value.replace(/_/g, ' ') : word;
  }

  // Comms carril 2, fase 2: quién va (reparto y «voy»), con nombre, para
  // que el acceso del bolo proponga invitar a quien va y no lo ve. Los
  // nombres, del propio bundle y del equipo (la misma consulta que «quién va»).
  const goingTeamQuery = createQuery(
    ownedStore(() => teamQueryOptions(perf?.workspace_id ? [perf.workspace_id] : [])),
  );
  /* The tickets of the day's legs (G4): whose each is, and who looks. */
  const meQuery = createQuery(meQueryOptions());
  let myPerson = $derived($meQuery.data?.person_id ?? null);
  let teamNames = $derived(new Map(($goingTeamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name] as [string, string])));
  let goingPeople = $derived.by<GoingPerson[]>(() => {
    if (!bundle || !perf) return [];
    const names = new Map<string, string>();
    for (const m of $goingTeamQuery.data?.items ?? []) names.set(m.person_id, m.full_name);
    for (const c of bundle.cast_members) if (c.person) names.set(c.person.id, c.person.full_name);
    for (const o of perf.cast_override) if (o.person) names.set(o.person.id, o.person.full_name);
    for (const c of perf.crew_assignment) if (c.person) names.set(c.person.id, c.person.full_name);
    return goingPersonIds(performanceRoster(bundle), perf.commitments).flatMap((id) => {
      const name = names.get(id);
      return name ? [{ person_id: id, name }] : [];
    });
  });

  let hasTeam = $derived(
    (bundle?.cast_members.length ?? 0) > 0 ||
      (perf?.cast_override.length ?? 0) > 0 ||
      (perf?.crew_assignment.length ?? 0) > 0,
  );
  /* Roster roles & fallback names for the open Ficha's unified «Gente» chips
     (no duplicate `perf__people` list underneath the chips). */
  let roster = $derived(bundle ? rosterLabels(bundle) : null);
  let rosterNames = $derived(roster?.names ?? new Map<string, string>());
  let rosterRoles = $derived(roster?.roles ?? new Map<string, string>());
  let teamNotes = $derived.by<Array<{ id: string; who: string; note: string }>>(() => {
    const out: Array<{ id: string; who: string; note: string }> = [];
    for (const o of perf?.cast_override ?? []) {
      if (o.replaces_person) {
        const who = o.person?.full_name ?? '—';
        const note =
          t('perf.replaces', locale, { name: o.replaces_person.full_name }) + (o.reason ? ` · ${o.reason}` : '');
        out.push({ id: `ov:${o.id}`, who, note });
      }
    }
    for (const c of perf?.crew_assignment ?? []) {
      if (c.notes?.trim()) {
        out.push({ id: `cr:${c.id}`, who: c.person?.full_name ?? c.role, note: c.notes.trim() });
      }
    }
    return out;
  });

  // ── Hechos y «Falta» (ADR-139 p2 A) ────────────────────────────────────
  // La hora de la función, en el reloj de la sala (regla de zona horaria).
  /* THE PASE SAYS THE HOUR THE DAY SAYS (Neon B4): the running order tells
     its show's hour, a change kept offline included; until it does, the
     row's. Two hours side by side was the bug. */
  let orderStart = $state<string | null | undefined>(undefined);
  let orderStarts = $state<string[] | undefined>(undefined);
  let effectiveStarts = $derived(
    orderStarts !== undefined
      ? orderStarts
      : (perf?.schedule?.filter((m) => m.kind === 'start').map((m) => m.at) ?? (perf?.start_at ? [perf.start_at] : [])),
  );
  let effectiveStart = $derived(orderStart === undefined ? (effectiveStarts[0] ?? perf?.start_at ?? null) : orderStart);
  let startTime = $derived.by(() => {
    const tz = perf?.venue?.timezone ?? workspaceTz ?? viewerTz;
    if (effectiveStarts.length > 1) {
      const figs = [...new Set(effectiveStarts.map((iso) => passFigure(iso, tz)).filter((x): x is string => Boolean(x)))];
      if (figs.length > 0) return figs.join(' · ');
    }
    return passFigure(effectiveStart, tz);
  });

  // Los enlaces de la hoja de ruta: la misma lectura (y caché) que su página.
  // Solo los ve quien edita la función; para el resto la respuesta es un
  // error y «Falta» no pregunta por ellos (null: no lo sabe).
  const sharesQuery = createQuery(
    ownedStore(() => {
      const k = { ws: workspaceSlug, slug };
      return {
        queryKey: ['roadsheet-shares', k] as const,
        // Only an editor reads the links (the endpoint answers 403 to the team, review B7).
        enabled: canEdit && $editQuery.isSuccess,
        retry: false,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ items: RoadsheetShare[]; team?: TeamMember[] }>(
            `/api/performances/${encodeURIComponent(k.slug)}/roadsheet/shares?ws=${encodeURIComponent(k.ws)}`,
            signal,
          ),
      };
    }),
  );

  // ── «Qué preparamos»: lo hecho a mano (ADR-221, fase 3) ─────────────────
  const handMutation = createMutation({
    mutationFn: async (v: { thing: string; estado: ManualEstado | null }) =>
      mutateJSON<{ preparation: unknown }>('PUT', `/api/performances/${encodeURIComponent(perf?.id ?? '')}/preparation`, v),
    onSuccess: (body) => {
      // The answer is the performance's whole state: into the cache now, so the
      // row closes before the refetch lands.
      queryClient.setQueryData<Bundle>(['performance', { ws: workspaceSlug, slug }], (old) =>
        old
          ? {
              ...old,
              performance: {
                ...old.performance,
                custom_fields: { ...((old.performance.custom_fields as Record<string, unknown> | null) ?? {}), preparation: (body?.preparation ?? {}) as Json },
              },
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
  const closeHand = (thing: string, estado: ManualEstado | null) => $handMutation.mutate({ thing, estado });

  /* The day follows the clock (review of 28-11): a record left open on the
     eve turns into the gig mode at midnight without a reload. */
  let dayTick = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (dayTick = new Date()), 60_000);
    return () => clearInterval(id);
  });
  let today = $derived(localDayISO(dayTick));
  /** A thing of the project's list that is the hotel («Reservar l'hotel»). */
  function isHotelThing(name: string): boolean {
    return /hotel|hostal|allotjament|alojamiento|hébergement|accommodation/i.test(name);
  }
  let missingInput = $derived<PerformanceMissingInput | null>(
    perf && bundle
      ? {
          status: perf.status,
          day: perf.performed_at,
          hold_notice_days: perf.hold_notice_days,
          roster: performanceRoster(bundle),
          commitments: perf.commitments,
          start_at: effectiveStart,
          hasBolo: boloReadable ? currentBoloId !== null : null,
          // An expired link opens nothing (ADR-163 § 2), the screen's shares
          // no sheet (ADR-329): neither counts.
          roadsheetLinks: $sharesQuery.isSuccess ? sheetLinksLive($sharesQuery.data.items) : null,
        }
      : null,
  );
  /** «Qué preparamos» of this performance's project (ADR-221), read on its
      own (any status); until it arrives, or if it cannot be read (a guest
      through a bolo), it is the default. */
  const preparationQuery = createQuery(ownedStore(() => projectPreparationQueryOptions(perf?.project?.id)));
  let preparation = $derived<Preparation>(readPreparation($preparationQuery.data?.project.preparation));
  let missing = $derived<PerformanceMissing[]>(missingInput ? performanceMissing(missingInput, today, preparation) : []);
  // El talón del pase: las casillas, derivadas de lo mismo que «Falta».
  let readiness = $derived<ReadinessBox[]>(missingInput ? performanceReadiness(missingInput, today, preparation) : []);

  function missingItem(m: Exclude<PerformanceMissing, { kind: 'roadsheet_unshared' }>): PassLine {
    switch (m.kind) {
      case 'hold_deadline':
        return {
          id: 'hold_deadline',
          text: t('record.missing_hold', locale),
          meta: holdDeadlineLabel(m.day, today, locale, LOCALE_TAG[locale]),
          verbs: [
            { label: t('record.verb_confirm', locale), onclick: () => changeStatus('confirmed'), disabled: $patchMutation.isPending },
            { label: t('record.verb_release', locale), onclick: () => changeStatus('cancelled'), disabled: $patchMutation.isPending },
          ],
        };
      case 'nobody_going':
        return {
          id: 'nobody_going',
          text: t('record.missing_nobody_going', locale),
          verbs: [{ label: t('record.verb_sign_up', locale), href: '#who-goes' }],
        };
      case 'no_bolo':
        return {
          id: 'no_bolo',
          text: t('record.missing_no_bolo', locale),
          verbs: showBoloSelect
            ? [{ label: t('record.verb_pick', locale), onclick: openBolo }]
            : perf?.project && lensOn('books')
              ? [{ label: t('perf.bolo_create_link', locale), href: booksHref(perf.project.id, { newBolo: true, here: booksHere }) }]
              : [],
        };
      case 'no_time':
        return {
          id: 'no_time',
          text: t('record.missing_no_time', locale),
          verbs: [{ label: t('record.verb_add', locale), href: '#running-order' }],
        };
    }
  }

  // ── El pase (brief ficha-pase, fase 1) ─────────────────────────────────
  const BOX_LABEL: Record<ReadinessBox['id'], string> = {
    status: 'pass.box_status',
    hours: 'pass.box_hours',
    team: 'pass.box_team',
    sheet: 'pass.box_sheet',
  };
  let manualReading = $derived(
    readManual(preparation, readManualStates((perf?.custom_fields as { preparation?: unknown } | null)?.preparation)),
  );
  /** The boxes of the bar, in the project's order: the app's and the project's own. A hand
      thing closed as «aquí no hace falta» has no box (ADR-221). */
  let passBoxes = $derived.by<PassBox[]>(() => {
    // A hand thing is asked only of a confirmed performance that is not past (as the app's).
    const perfDay = perf?.performed_at.slice(0, 10) ?? today;
    const hand = perf && perf.status === 'confirmed' && perfDay >= today;
    const boxes: (PassBox & { rank: number })[] = readiness.map((b) => ({
      id: b.id,
      label: t(BOX_LABEL[b.id], locale),
      done: b.done,
      urgent: b.urgent,
      rank: thingRank(preparation, b.id),
    }));
    if (hand) {
      for (const m of manualReading.open) {
        // The project's «Reservar l'hotel» is done once a stay holds the night (review of 28-11).
        const byStay = sleepsHere && isHotelThing(m.name);
        boxes.push({ id: m.id, label: m.name, done: byStay, urgent: !byStay && isUrgentThing(m.id, perfDay, today, preparation), rank: thingRank(preparation, m.id) });
      }
      for (const m of manualReading.closed) {
        if (m.state.estado === 'hecho') boxes.push({ id: m.id, label: m.name, done: true, rank: thingRank(preparation, m.id) });
      }
    }
    if (hotelAsked && !projectHotelThing) boxes.push({ id: 'hotel', label: t('ahora.hotel', locale), done: sleepsHere, rank: Number.MAX_SAFE_INTEGER });
    // ONE AMBER (review of 28-11): only the box of the stub's first line with hurry.
    const amber = passLines.find((l) => l.urgent);
    const amberBox = amber ? lineThing(amber.id) : null;
    return boxes
      .sort((x, y) => x.rank - y.rank)
      .map(({ rank: _rank, ...b }) => ({ ...b, urgent: Boolean(b.urgent) && b.id === amberBox }));
  });

  /** «La función es en 2 días»: why a thing with hurry has it. */
  function urgentReason(): string | undefined {
    if (!perf) return undefined;
    const d = daysBetween(today, perf.performed_at.slice(0, 10));
    if (d <= 0) return t('pass.urgent_today', locale);
    return d === 1 ? t('pass.urgent_tomorrow', locale) : t('pass.urgent_days', locale, { n: d });
  }

  /** One line per open box, with its verb, then what the stub has no box for
      («sin bolo»). All that is open, none hidden; the ones with hurry first,
      in amber with their reason. */
  function boxLine(b: ReadinessBox): PassLine | null {
    switch (b.id) {
      case 'status':
        if (b.holdDay) return missingItem({ kind: 'hold_deadline', day: b.holdDay });
        return {
          id: 'status',
          text: t('pass.line_status', locale),
          verbs: [{ label: t('record.verb_confirm', locale), onclick: () => changeStatus('confirmed'), disabled: $patchMutation.isPending }],
        };
      case 'hours':
        return missingItem({ kind: 'no_time' });
      case 'team':
        return missingItem({ kind: 'nobody_going' });
      case 'sheet':
        return null; // Sharing lives in the fixed footer.
    }
  }
  /** The project's own things still open: a box and the text that opens «Hecho» / «Aquí no hace falta». */
  let handLines = $derived.by<PassLine[]>(() =>
    perf && perf.status === 'confirmed' && perf.performed_at.slice(0, 10) >= today
      ? manualReading.open.filter((m) => !(sleepsHere && isHotelThing(m.name))).map((m) => ({
          id: m.id,
          text: m.name,
          verbs: [],
          urgent: isUrgentThing(m.id, perf!.performed_at.slice(0, 10), today, preparation),
          hand: {
            onDone: () => closeHand(m.id, 'hecho'),
            onNa: () => closeHand(m.id, 'no_aplica'),
            busy: $handMutation.isPending,
          },
        }))
      : [],
  );
  /** «Hoy», «ayer», «hace 3 días»: when a thing was closed, in the reader's days. */
  function closedWhen(iso: string | null): string | undefined {
    if (!iso) return undefined;
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return undefined;
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    const d = daysBetween(day, today);
    if (d <= 0) return t('pass.when_today', locale);
    if (d === 1) return t('pass.when_yesterday', locale);
    return t('pass.when_ago', locale, { n: d });
  }
  let passClosed = $derived<PassClosed[]>(
    canEdit
      ? manualReading.closed.map((m) => ({
          id: m.id,
          text: m.name,
          meta: [
            m.state.estado === 'no_aplica' ? t('pass.hand_na_short', locale) : undefined,
            closerFirstName(m.state.nombre),
            m.state.estado === 'no_aplica' ? undefined : closedWhen(m.state.cuando),
          ]
            .filter(Boolean)
            .join(', '),
          onReopen: () => closeHand(m.id, null),
          busy: $handMutation.isPending,
        }))
      : [],
  );
  /** The list's thing a line belongs to («sin bolo» is none: it ranks last). */
  const LINE_THING: Record<string, string> = { hold_deadline: 'status', no_time: 'hours', nobody_going: 'team' };
  const lineThing = (id: string) => LINE_THING[id] ?? id;
  let urgentIds = $derived(new Set(readiness.filter((b) => b.urgent && b.id !== 'status').map((b) => b.id as string)));
  let passLines = $derived.by<PassLine[]>(() =>
    canEdit
      ? [
          ...readiness.filter((b) => !b.done).flatMap((b) => boxLine(b) ?? []),
          ...missing.filter((m) => m.kind === 'no_bolo').map(missingItem),
        ]
          // Hurry: a hold's deadline, or a thing inside the days its project gave it.
          .map((l) => (l.id === 'hold_deadline' ? { ...l, urgent: true } : l))
          .map((l) => (urgentIds.has(lineThing(l.id)) ? { ...l, urgent: true, reason: urgentReason() } : l))
          // The project's order (the app's by `thingRank`, the project's own by theirs);
          // «sin bolo» is not on the list: it goes last.
          .concat(handLines.map((l) => (l.urgent ? { ...l, reason: urgentReason() } : l)))
          .sort((a, b) => thingRank(preparation, lineThing(a.id)) - thingRank(preparation, lineThing(b.id)))
          .sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)))
          .concat(
            hotelAsked && !projectHotelThing && !sleepsHere
              ? [{ id: 'no_hotel', text: t('pass.line_hotel', locale), verbs: [{ label: t('ficha.stay_suggest_act', locale), onclick: writeHotel }] }]
              : [],
          )
          // ONE AMBER per screen: the first thing with hurry keeps it, the rest are open and neutral.
          .map((l, i, all) => (l.urgent && all.findIndex((x) => x.urgent) !== i ? { ...l, urgent: false, reason: undefined } : l))
      : [],
  );

  let passWhen = $derived(perf ? passWhenWord(today, perf.performed_at, locale) : '');
  let passPlace = $derived(
    [perf?.venue?.name ?? perf?.venue_name, placeLine].filter(Boolean).join(' · '),
  );
  /* H8 (ADR-270): THE PASS IN TWO MODES. Until the eve, preparing: the stub
     says what is missing. On the day, the gig: what is done folds and the
     acts are the ones you need there, big: the load-in dock, the hotel,
     the venue's call and the team. */
  let gigMode = $derived(Boolean(perf && perf.status !== 'cancelled' && perf.performed_at.slice(0, 10) === today));
  const phone = new MediaQuery(MOBILE_QUERY, false);
  function closePage() {
    if (hasAppEntryBefore()) history.back();
    else void goto('/app/today');
  }
  /** En móvil y tableta estrecha: una columna, las cuatro puertas abajo y el equipo en el chat. */
  const wide = new MediaQuery(WIDE_QUERY, true);
  let phoneSheet = $derived(!wide.current);
  /** ADR-345 § 2 + ADR-348: el chat lleva pestaña para la conversación con la sala cuando existe. */
  let venueChat = $derived(withWhom ? { name: withWhom.name, slug: withWhom.slug } : null);
  /* THE PHRASE (ADR-310): «Función en Théâtre Garonne», the same as the card;
     the project goes in the monogram, never in the headline. */
  let fichaPhrase = $derived(perf ? showPhrase(perf, (k) => t(k, locale)) : null);
  let fichaTitle = $derived(fichaPhrase ? phraseText(fichaPhrase) : title);
  /* ONE MONOGRAM (ADR-319): the project's stored initials, as Hoy's card draws
     them; the page's answer does not carry them, the nav's projects do. */
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  let fichaProject = $derived(($projectsQuery.data?.items ?? []).find((p) => p.id === perf?.project?.id) ?? perf?.project);
  let heroTitle = $derived((perf?.venue?.city ?? perf?.city)?.trim() || title);
  let heroVenue = $derived.by(() => {
    const v = (perf?.venue?.name ?? perf?.venue_name ?? '').trim();
    return v && v !== heroTitle ? v : '';
  });

  function statusDotVar(status: string): string {
    const tone = performanceStatusTone(status);
    if (tone === 'success') return 'var(--signal-done)';
    if (tone === 'warning') return 'var(--signal-urgent)';
    return 'var(--text-color)';
  }
  /* «Dónde» as rows (ADR-319): label · value · verb, the verb a word beside
     its datum («Mapa», «Llamar»), never another box with the same act. */
  let venueCallRow = $derived(perf ? venueCall(perf.venue?.contacts) : null);
  let venueMapParts = $derived.by(() => {
    if (!perf) return [];
    const v = perf.venue;
    return v?.address ? [v.address, v.city ?? perf.city] : [v?.name ?? perf.venue_name, v?.city ?? perf.city];
  });
  let nightStay = $derived.by(() => (perf ? stayOn(dayStays, dayIso).tonight : null));
  /* «Guardado» in the head after the day or the place changed (a toast
     would sit under the sheet). */
  const headSaved = savedMark();
  $effect(() => {
    if (saved) headSaved.mark();
  });

  /* S9 (ADR-270): THE BOLO IN ONE LINE, under the pass. «2 funciones ·
     cobrado en parte · 5.512 € · con Teatro de las Esquinas ›»: a tap to its
     money (Cuentas), another to the conversation. The money only for whoever
     reads it (`read:money`, the bolo link); the venue for everyone. */
  // The project's bolos come from the money feed (`MoneyBolo`): fee and collected ride along.
  let boloMoney = $derived(currentBolo as unknown as MoneyBolo | null);
  let boloHead = $derived.by(() => {
    if (!perf?.project || !currentBolo || !boloReadable) return null;
    const m = boloMoney;
    return {
      href: lensOn('books') ? booksHref(perf.project.id, { boloId: currentBolo.id }) : null,
      text: boloLineText({ ...currentBolo, fee_amount: m?.fee_amount ?? null, fee_currency: m?.fee_currency ?? null, collected: m ? m.collected : null, status: m?.status ?? currentBolo.status }, locale),
    };
  });

  // ── El día, parada a parada (ADR-213) ──────────────────────────────────
  let dayTz = $derived(perf?.venue?.timezone ?? workspaceTz ?? viewerTz);
  let dayIso = $derived(perf?.performed_at.slice(0, 10) ?? '');

  /* THE SHOW'S STOPS (ADR-293): picked in «Comer» without a leg. */
  const perfStopsQuery = createQuery(ownedStore(() => dayStopsQuery(perf ? [perf.workspace_id] : [], { performanceId: perf?.id ?? null })));
  let perfStops = $derived($perfStopsQuery.data?.items ?? []);

  /* THE POCKET (G5, ADR-292): the day's page opens without a network from
     what the phone kept, and says so calmly; the pages of today and tomorrow
     say they are kept («Guardado para sin red»). Never kept and no network:
     it says that, instead of waiting forever. */
  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });
  let offlineUnsaved = $derived(!online && !perf && $query.fetchStatus === 'paused');
  let pocketLine = $derived.by(() => {
    if (!perf) return '';
    if (!online && $query.dataUpdatedAt) {
      const iso = new Date($query.dataUpdatedAt).toISOString();
      const time = hourMark(dualTime(iso, null, viewerTz).primary);
      const d = dayKeyInTz(iso, viewerTz);
      return d === today ? t('pocket.offline', locale, { time }) : t('pocket.offline_day', locale, { day: formatDay(d, { locale }), time });
    }
    return '';
  });

  // ADR-242 + ADR-243: trips serving this performance (bound to its bolo,
  // bound to its line without a bolo, or suggested by day + eve when none are
  // bound). Resolved in Postgres so every reader with read:performance sees
  // bound trips without needing read:money. Same-day departures/arrivals feed
  // `pass-stops`; other days render in a short line above the stops.
  const tripsQuery = createQuery(
    ownedStore(() => ({ ...performanceTripsQuery<{ items: RoadsheetTrip[] }>(perf?.id ?? ''), enabled: Boolean(perf?.id) })),
  );
  let perfTrips = $derived<RoadsheetTrip[]>($tripsQuery.data?.items ?? []);
  /* EACH TRIP OF THE DAY IS A GROUP (P3): «Furgo · Bernat» with its legs,
     «Tren · Anouk, Pau, Júlia, Laia» with its own, in the order they leave.
     They were two stops each woven into the running order, with neither the
     trip nor who goes in it. */
  let dayTrips = $derived(
    perfTrips
      .map((d) => ({ trip: d, stops: tripStops(d.id, d.stages, (iso) => dayOf(iso, dayTz) === dayIso) }))
      .filter((x) => x.stops.length > 0)
      .sort((a, b) => Date.parse(a.stops[0].at) - Date.parse(b.stops[0].at))
      .map((x) => x.trip),
  );
  let asideTrips = $derived.by(() => {
    if (!dayIso) return [];
    const other = otherDayTrips(perfTrips, dayIso, dayOf, dayTz);
    // ADR-245: a suggested trip of the same day also gets a line, so it can be
    // bound to the bolo with one tap (its stops stay on the day).
    const listed = new Set(other.map((o) => o.trip.id));
    const sameDaySuggested = perfTrips
      .filter((tr) => tr.link_source === 'suggested' && !listed.has(tr.id))
      .map((trip) => ({ trip, day: dayIso }));
    return [...other, ...sameDaySuggested].sort((a, b) => Date.parse(a.trip.starts_at) - Date.parse(b.trip.starts_at));
  });

  // ── Atar y crear viajes desde el pase (ADR-245) ─────────────────────────
  // Solo quien lee el bolo (read:money) y edita la función: atar exige ver el
  // bolo (la guarda de la base lo pide) y crear un viaje, editar.
  let canBindTrips = $derived(canEdit && boloReadable && currentBoloId !== null);
  let hasBoloOutbound = $derived(perfTrips.some((tr) => tr.link_source === 'bolo' && tr.travel_direction === 'outbound'));
  let hasBoloReturn = $derived(perfTrips.some((tr) => tr.link_source === 'bolo' && tr.travel_direction === 'return'));

  // The date feeds include ['performance-trips'] (ADR-243).
  const tripsChanged = () => invalidateDateFeeds(queryClient);

  const bindTripMutation = createMutation({
    mutationFn: (dateId: string) =>
      mutateJSON('PATCH', `/api/dates/${encodeURIComponent(dateId)}`, { bolo_id: currentBoloId }),
    onSuccess: () => {
      tripsChanged();
      addToast({ tone: 'success', message: t('edit.saved', locale) });
    },
    onError: (err) =>
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  const addTripMutation = createMutation({
    mutationFn: (direction: 'outbound' | 'return') => {
      const city = perf?.venue?.city ?? perf?.city ?? null;
      // La ida, la víspera; la vuelta, el día siguiente: días enteros, que la
      // persona ajusta en el pase del viaje con sus tramos.
      const day = addDaysIso(dayIso, direction === 'outbound' ? -1 : 1);
      return mutateJSON<{ date: { id: string } }>('POST', '/api/dates', {
        project_id: perf!.project!.id,
        kind: 'travel_day',
        starts_at: `${day}T00:00:00.000Z`,
        all_day: true,
        status: 'tentative',
        travel_direction: direction,
        bolo_id: currentBoloId,
        ...(perf?.line?.id ? { line_id: perf.line.id } : {}),
        ...(direction === 'outbound' ? { destination_city: city } : { origin_city: city }),
      });
    },
    onSuccess: (res) => {
      tripsChanged();
      addToast({ tone: 'success', message: t('trip.added', locale) });
      if (res?.date?.id) openPeek({ kind: 'date', id: res.date.id });
    },
    onError: (err) =>
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function tripLine(trip: RoadsheetTrip, tripDayIso: string) {
    const dir =
      trip.travel_direction === 'outbound' || trip.travel_direction === 'return' || trip.travel_direction === 'leg'
        ? t(`create.direction_${trip.travel_direction}`, locale)
        : t('planner.kind_travel_day', locale);
    const when = dayParts(tripDayIso, LOCALE_TAG[locale]).short;
    const route = [trip.origin_city, trip.destination_city].filter(Boolean).join(' → ') || trip.title || '';
    const people = (trip.going ?? []).map((n) => n.trim().split(/\s+/)[0]).filter(Boolean);
    const who =
      people.length > 2
        ? `${people.slice(0, 2).join(', ')} +${people.length - 2}`
        : people.join(', ');
    const extraTitle =
      !who && trip.title?.trim() && !route.toLowerCase().includes(trip.title.trim().toLowerCase())
        ? trip.title.trim()
        : '';
    return { dir, when, detail: [route, who || extraTitle].filter(Boolean).join(' · ') };
  }

  let logistics = $derived(logisticsLines(perf?.logistics));
  /* THE HOTEL AS DATA (H2, ADR-270): the project's stays that touch the
     day, the same cache as Hoy's piece and the trip. The night is a stop
     when there is one, or when whoever edits can write it there. */
  const staysQuery = createQuery(
    ownedStore(() => ({ ...staysOfDayQuery(perf?.project?.id ?? '', dayIso), enabled: Boolean(perf?.project?.id && dayIso) })),
  );
  let dayStays = $derived($staysQuery.data?.items ?? []);
  /* THE HOTEL IN «FALTA» (H8): asked of a confirmed performance still ahead
     when a trip of it leaves or comes back on another day (someone sleeps
     away); done once a stay touches the day. */
  /** A stay holds the night of the performance (not the one left that morning: review of 28-11). */
  let sleepsHere = $derived(stayOn(dayStays, dayIso).tonight !== null);
  let hotelAsked = $derived(
    Boolean(perf && canEdit && perf.status === 'confirmed' && perf.performed_at.slice(0, 10) >= today && $staysQuery.isSuccess) &&
      (sleepsHere || (dayIso !== '' && otherDayTrips(perfTrips, dayIso, dayOf, dayTz).length > 0)),
  );
  /** The project's own list already asks for the hotel («Reservar l'hotel»): the stub does not ask twice. */
  let projectHotelThing = $derived([...manualReading.open, ...manualReading.closed].some((m) => isHotelThing(m.name)));
  /* THE NIGHT ON DEMAND (Marco, 01-12): the night is a stop of the line only
     when a stay touches the day or someone asked to write one; Zerø Tour does not
     assume you sleep away. The draft belongs to one performance: moving to
     the next one folds it. */
  let stayDraftFor = $state<string | null>(null);
  let stayDraftOpen = $derived(Boolean(perf?.id) && stayDraftFor === perf?.id);
  function openStayDraft() {
    stayDraftFor = perf?.id ?? null;
  }
  /** A trip of this performance leaves or returns another day and no stay is written: the blue proposal asks once. */
  let staySuggest = $derived(Boolean(perf?.project) && hotelAsked && !sleepsHere && dayStays.length === 0 && !stayDraftOpen);
  /** Neither a stay nor a reason to ask: «+ Alojamiento» stays one quiet tap away. */
  let stayAddQuiet = $derived(Boolean(canEdit && perf?.project && $staysQuery.isSuccess) && dayStays.length === 0 && !hotelAsked && !stayDraftOpen);
  async function writeHotel() {
    // This action can also be reached from Gestión. Only the visible panel
    // owns a stay editor, so reveal it before requesting its dialog.
    await openTab('viaje');
    if (tab !== 'viaje') return;
    const target =
      panels?.querySelector<HTMLButtonElement>('#stay [data-testid="stay-add"]') ??
      panels?.querySelector<HTMLButtonElement>('#stay [data-testid="stay-row"] button');
    target?.click();
  }

  /** In the ficha the blue proposal already asks for the stay: «Por preparar» does not ask twice (ADR-319). */
  let prepLines = $derived(staySuggest ? passLines.filter((l) => l.id !== 'no_hotel') : passLines);

  /* THE DAY IS ONE THREAD (Marco, 18-12-2026): the trips of other days hang
     on the day's own line, the one that brings you before its hours and the
     one that takes you home after the night, and the stay Zerø Tour proposes is
     the night's stop. They were a blue block over the day and a grey box
     under it. */
  type AsideStop = ExtraStop & { trip: RoadsheetTrip; day: string };
  let dayExtras = $derived<ExtraStop[]>([
    ...asideTrips.map(
      ({ trip, day }): AsideStop => ({
        key: `trip:${trip.id}`,
        kind: trip.travel_direction === 'return' ? 'back' : 'out',
        at: null,
        label: dayParts(day, LOCALE_TAG[locale]).short,
        trip,
        day,
      }),
    ),
    // The show without an hour: a stop with a dash (the running order drops
    // it once a row is the show).
    { key: 'show', kind: 'show', at: null },
    ...((dayStays.length > 0 || stayDraftOpen || staySuggest) && perf?.project
      ? [{ key: 'night', kind: 'night' as const, at: null, proposed: staySuggest }]
      : []),
  ]);

  // What hangs on the stops: the address and the load access on the arrival,
  // the contact on the load-in (`hangPlaces`).
  let dayAddress = $derived(
    [perf?.venue?.address, logistics.load_access, logistics.parking].filter(Boolean).join(' · ') || null,
  );
  let dayMap = $derived(
    perf?.venue?.address ? [perf.venue.address, perf.venue.city ?? perf.city] : null,
  );
  let dayCall = $derived(venueCall(perf?.venue?.contacts));
  let dayContact = $derived(
    dayCall ? [dayCall.name, dayCall.role].filter(Boolean).join(', ') : null,
  );

  // ── Hablar (ADR-214): el tablón del bolo, en una hoja ──────────────────
  // The same key and request as the board itself (and as Hoy's «Tablón · N
  // nuevos»), so the count and the sheet share one answer.
  const boardQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${perf!.id}`, signal),
    })),
  );
  let boardView = $derived($boardQuery.data ?? null);
  let boardNew = $derived(boardUnread(boardView));
  let talkOpen = $state(false);
  let talkHighlight = $state<string | null>(null);
  /** The venue's row opens the chat on its tab (ADR-345 § 2). */
  let talkTab = $state<'team' | 'venue'>('team');
  $effect(() => {
    if (talkOpen) return;
    talkHighlight = null;
    talkTab = 'team';
  });
  /** «Compartir» (ADR-222): the road sheet's links, as a dialog over the pass. */
  let shareOpen = $state(false);
  let editStartNonce = $state(0);
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  let eatOpen = $state(false);
  let eatChoice = $state<{ kind: 'lunch' | 'dinner'; at?: string | null } | null>(null);
  async function openEat(kind?: 'lunch' | 'dinner', at?: string) {
    eatChoice = kind ? { kind, at: at ?? null } : null;
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    eatOpen = true;
  }
  let eatTargets = $derived.by<EatTarget[]>(() => {
    if (!perf) return [];
    const out: EatTarget[] = [];
    if (nightStay) {
      out.push({
        near: 'hotel',
        where: stayMapParts(nightStay),
        city: nightStay.city ?? perf.venue?.city ?? perf.city,
      });
    }
    if (venueMapParts.length > 0) {
      out.push({
        near: 'venue',
        where: venueMapParts,
        venueId: perf.venue?.id ?? perf.venue_id,
        city: perf.venue?.city ?? perf.city,
      });
    }
    return out;
  });
  /* THE FOOT OF THE OPEN FICHA (Marco, 01-12): Hoy's card grammar, word for
     word (`DeskDay` act()): a constant verb over today's datum («Cómo llegar
     · Théâtre Garonne», «Dónde comer · Cerca del teatro», «Llamar · Julien ·
     Régie»), the same icon per act, at most two, in Hoy's order. */
  type FootKey = 'map' | 'call' | 'eat' | 'stay';
  let footCall = $derived(venueCallRow?.phone ? venueCallRow : null);
  let footKeys = $derived.by<FootKey[]>(() => {
    if (!perf) return [];
    const has: Record<FootKey, boolean> = {
      map: mapsHref(venueMapParts) !== null,
      call: footCall !== null,
      eat: eatTargets.length > 0,
      stay: nightStay !== null,
    };
    const order: FootKey[] = gigMode ? ['map', 'call', 'eat', 'stay'] : ['map', 'eat', 'stay', 'call'];
    return order.filter((k) => has[k]).slice(0, 2);
  });
  let footMapSub = $derived(perf?.venue?.name ?? perf?.venue_name ?? null);
  let footEatSub = $derived.by(() => {
    const near = eatTargets[0]?.near;
    if (near === 'hotel') return t('eat.near_hotel', locale);
    if (near === 'venue') return t('eat.near_venue', locale);
    return null;
  });
  let fichaMaterials = $derived.by<FichaMaterial[]>(() => {
    if (!perf) return [];
    const own: FichaMaterial[] = perf.asset_version.map((a) => ({ ...a, scope: 'performance' }));
    const inherited: FichaMaterial[] = (bundle?.line_materials ?? []).filter((m) => !own.some((o) => o.id === m.id));
    return [...own, ...inherited];
  });

  // ── Dossier Sereno (5++, Marco + Opus 01-12) ────────────────────────────
  // Shared cache keys with FichaExpenses & FichaPapers: zero duplicate network calls.
  const perfExpensesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['expenses', 'performance', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      staleTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: ExpenseItem[] }>(
          `/api/expenses?performance_ids=${encodeURIComponent(perf!.id)}&limit=100`,
          signal,
        ),
    })),
  );
  let perfExpenses = $derived<readonly ExpenseItem[]>($perfExpensesQuery.data?.items ?? []);
  let perfExpenseTotals = $derived.by(() => {
    const sums = new Map<string, number>();
    for (const e of perfExpenses) sums.set(e.currency, (sums.get(e.currency) ?? 0) + Number(e.amount));
    return [...sums.entries()].map(([cur, n]) => fmtCurrency(n, cur, locale));
  });

  interface PerfRiderSummary {
    latest: RiderVersion | null;
    diff: RiderDiff;
    can_edit: boolean;
  }
  const perfRiderQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-rider', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<PerfRiderSummary>(`/api/performances/${encodeURIComponent(perf!.id)}/rider`, signal),
    })),
  );
  let perfRider = $derived($perfRiderQuery.data ?? null);

  let papersAutoAdd = $state(false);
  let whoPickerOpen = $state(false);
  let directExpenseOpen = $state(false);
  let expenseAnchors = $derived<ExpenseAnchor[]>(
    perf ? [{ value: `performance:${perf.id}`, label: fichaTitle, workspaceId: perf.workspace_id }] : [],
  );

  // The lens owns its URL. Only a direct visit stores the active tab in it.
  let peekTab = $state<PerfTab>(DEFAULT_PERF_TAB);
  let tab = $derived<PerfTab>(inPeek ? peekTab : perfTabOf(page.url));
  let directPath = $derived(`/app/${workspaceSlug}/performance/${slug}`);
  let directUrl = $derived(perfTabHref({ pathname: directPath, search: '' }, tab));
  async function copyDirectLink() {
    addToast(
      (await copyText(new URL(directUrl, location.origin).href))
        ? { tone: 'success', message: t('roadsheet.link_copied', locale) }
        : { tone: 'danger', message: t('roadsheet.link_copy_failed', locale) },
    );
  }
  // Only an explicit jump to a block selects a door in the dock.
  let activeDoor = $state<DossierSectionKey | null>(null);
  async function selectTab(next: PerfTab) {
    activeDoor = null;
    if (inPeek) {
      peekTab = next;
      return;
    }
    if (next === tab && !page.url.hash) return;
    await goto(perfTabHref(page.url, next), { replaceState: true, noScroll: true, keepFocus: true });
  }
  let panels = $state<HTMLDivElement>();
  /** Reveal the tab or the dock's exact block beneath this sheet's fixed head. */
  async function openTab(next: PerfTab | DossierSectionKey) {
    const target = isPerfTab(next) ? { tab: next, anchor: perfPanelId(next), door: null } : perfDoorTarget(next);
    await selectTab(target.tab);
    await tick();
    const block = panels?.querySelector<HTMLElement>(`#${target.anchor}`);
    if (!block || tab !== target.tab) return;
    if (block instanceof HTMLDetailsElement) block.open = true;
    activeDoor = target.door;
    revealUnderHead(block, true);
  }

  // Another performance: the sheet starts again on the road sheet.
  $effect(() => {
    void perf?.id;
    peekTab = DEFAULT_PERF_TAB;
    activeDoor = null;
    papersAutoAdd = false;
    whoPickerOpen = false;
    stayDraftFor = null;
  });
  $effect(() => {
    if (tab !== 'gestion') papersAutoAdd = false;
    if (tab !== 'hoja' || dayStays.length) stayDraftFor = null;
  });

  /* THE CLASH (ADR-349, block 4): who of this performance is somewhere else
     that day, or away, read by the Planner's own engine from this side.
     Live, never kept on the device (`persist: false`): an old answer would
     say a clash that was already solved. */
  const clashQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['perf-clash', perf?.id ?? '', dayIso] as const,
      enabled: Boolean(perf?.id && dayIso && perf?.status !== 'cancelled'),
      staleTime: 60_000,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) => clashFeed(dayIso, signal),
    })),
  );
  let clashes = $derived(
    perf && $clashQuery.data
      ? perfClashes(perf.id, $clashQuery.data.performances, $clashQuery.data.dates, $clashQuery.data.blackouts, dayTz)
      : [],
  );
  /** Kept knowingly this session («Mantener»): said quietly, never in red again until undone. */
  let acknowledged = $state<Set<string>>(new Set());
  $effect(() => {
    acknowledged = readAcknowledged();
  });
  function keepClash(key: string) {
    const next = new Set(acknowledged);
    next.add(key);
    acknowledged = next;
    writeAcknowledged(next);
  }
  function unkeepClash(key: string) {
    const next = new Set(acknowledged);
    next.delete(key);
    acknowledged = next;
    writeAcknowledged(next);
  }
  function clashWhere(id: string): string {
    const data = $clashQuery.data;
    const p = data?.performances.find((x) => x.id === id);
    if (p) return [p.project?.name, p.venue?.name ?? p.venue_name ?? p.city].filter(Boolean).join(' · ') || t('perf.label', locale);
    const d = data?.dates.find((x) => x.id === id);
    if (d) return [d.project?.name, d.title ?? d.city].filter(Boolean).join(' · ') || t('perf.dates', locale);
    return '—';
  }
  let clashItems = $derived<ClashItem[]>(
    perf
      ? clashes.map((c) => {
          const key = clashKey(perf!.id, c);
          return {
            key,
            personId: c.personId,
            name: c.personId ? (teamNames.get(c.personId) ?? rosterNames.get(c.personId) ?? '—') : '',
            where: c.others.map(clashWhere),
            away: c.away,
            acknowledged: acknowledged.has(key),
          };
        })
      : [],
  );
  let clashOpen = $derived(clashItems.some((c) => !c.acknowledged));
  /** The open ones, for the strip over the tabs (A2): seen from any tab. */
  let openClashes = $derived(clashItems.filter((c) => !c.acknowledged));
  let clashBusy = $state<string | null>(null);
  /** «Retirar» (and «Sustituir», which then opens the team's picker): one «no voy» here. */
  async function retireFromClash(personId: string, replace = false) {
    if (!perf) return;
    clashBusy = personId;
    const name = teamNames.get(personId) ?? rosterNames.get(personId) ?? '—';
    try {
      await setCommitment(queryClient, 'performance', perf.id, personId, 'not_going');
      addToast({ tone: 'success', message: t(replace ? 'clash.replace_hint' : 'clash.retired', locale, { name }) });
      if (replace) {
        whoPickerOpen = true;
        void openTab('equipo');
      }
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('clash.not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      clashBusy = null;
    }
  }
  /** «Mover fecha»: the date opens in place, on the head. */
  function moveFromClash() {
    editingDate = true;
  }

  let tabItems = $derived<PerfTabItem[]>(
    PERF_TABS.map((id) => ({
      id,
      label: t(PERF_TAB_WORD[id], locale),
      count: id === 'gestion' ? fichaMaterials.length : null,
      flag: id === 'equipo' && clashOpen ? t('perf_tabs.clash_flag', locale) : null,
    })),
  );

  // Anti-cascade attention line (Opus + Marco 01-12): closed list of real
  // actionable blockers captured when the Ficha opens; resolving one only
  // makes the count go down — never pops a surprise next warning.
  interface AttnItem {
    id: string;
    text: string;
    verb: string;
    onclick?: () => void;
    href?: string;
  }
  let rawAttnItems = $derived.by<AttnItem[]>(() => {
    if (!perf || gigMode) return [];
    const out: AttnItem[] = [];
    if (perfRider?.diff?.status === 'outdated' && perfRider.diff.sentVersion != null && perfRider.diff.latestVersion != null) {
      out.push({
        id: 'rider_outdated',
        text: t('ficha.rider_outdated_short', locale, {
          sent: perfRider.diff.sentVersion,
          latest: perfRider.diff.latestVersion,
        }),
        verb: t('ficha.papers', locale),
        onclick: () => void openTab('gestion'),
      });
    }
    const holdLine = prepLines.find((l) => l.id === 'hold_deadline');
    if (holdLine) {
      out.push({
        id: 'hold_deadline',
        text: holdLine.text,
        verb: holdLine.verbs[0]?.label ?? t('pass.done', locale),
        onclick: holdLine.verbs[0]?.onclick,
        href: holdLine.verbs[0]?.href,
      });
    }
    return out;
  });
  let attnPerfId = $state<string | null>(null);
  let attnSeenIds = $state<Set<string>>(new Set());
  let attnLocked = $state(false);
  $effect(() => {
    const pid = perf?.id ?? null;
    if (pid !== attnPerfId) {
      attnPerfId = pid;
      attnSeenIds = new Set();
      attnLocked = false;
    }
    if (!pid) return;
    if (!attnLocked) {
      const next = new Set(attnSeenIds);
      for (const item of rawAttnItems) next.add(item.id);
      if (next.size !== attnSeenIds.size) attnSeenIds = next;
      if (!$perfRiderQuery.isPending) attnLocked = true;
    }
  });
  let visibleAttnItems = $derived(
    attnLocked ? rawAttnItems.filter((item) => attnSeenIds.has(item.id)) : rawAttnItems,
  );
  let activeShareCount = $derived(sheetLinksLive($sharesQuery.data?.items ?? []));

  let sheetShared = $derived(activeShareCount > 0);
  let shareHint = $derived.by(() => {
    if (!canEdit) return t('pass.public_sheet', locale);
    if ($sharesQuery.isSuccess && !sheetShared) return `${t('pass.rail_sheet_unshared', locale)} · ${t('record.verb_share', locale)}`;
    if (sheetShared && deviceCacheActive()) return t('pass.rail_sheet_shared', locale);
    return t('pass.share_title', locale);
  });
  let dossierCells = $derived.by<DossierCell[]>(() => {
    if (!perf) return [];
    const rsUnshared = missing.some((m) => m.kind === 'roadsheet_unshared');
    const rsSub =
      activeShareCount === 1
        ? t('ficha.roadsheet_shared_one', locale)
        : activeShareCount > 1
          ? t('ficha.roadsheet_shared_count', locale, { n: activeShareCount })
          : perf.shared_note?.trim()
            ? perf.shared_note.trim()
            : t('ficha.roadsheet_summary_empty', locale);

    const venueBits = [
      logistics.load_access,
      perf.venue?.address,
      venueCallRow?.name,
    ].filter((x): x is string => Boolean(x?.trim()));
    const venueHas = venueBits.length > 0 || Boolean(perf.venue?.capacity);
    // In the open air the cell says so first: the sun lives in its detail.
    const outdoorWord = perf.project && isOutdoor(perf, perf.project) ? t('sun.outdoor', locale) : null;
    const venueSub = venueHas
      ? [outdoorWord, ...venueBits].filter(Boolean).slice(0, 2).join(' · ')
      : (outdoorWord ?? t('ficha.venue_summary_empty', locale));

    const riderDiff = perfRider?.diff;
    const riderBit =
      riderDiff?.status === 'current' && riderDiff.sentVersion != null
        ? `${t('rider.title', locale)} v${riderDiff.sentVersion}`
        : riderDiff?.status === 'outdated' && riderDiff.sentVersion != null
          ? `${t('rider.title', locale)} v${riderDiff.sentVersion}`
          : null;
    const papersBits = [
      riderBit,
      fichaMaterials.length > 0 ? `${fichaMaterials.length} ${t('books.documents', locale).toLocaleLowerCase()}` : null,
    ].filter(Boolean);
    const papersHas = papersBits.length > 0;
    const papersSub = papersHas ? papersBits.join(' · ') : t('ficha.papers_summary_empty', locale);

    const boloShort = boloHead?.text ?? (currentBolo && perf.project ? boloOf(currentBolo, locale, tradeFor(workspaceSlug)) : null);
    const expShort = perfExpenseTotals.length > 0 ? perfExpenseTotals.join(' + ') : null;
    const moneySub = [boloShort, expShort].filter(Boolean).join(' · ') || t('ficha.money_summary_empty', locale);

    return [
      {
        key: 'roadsheet',
        title: t('roadsheet.title', locale),
        door: t('ficha.door_roadsheet', locale),
        subtitle: rsSub,
        quiet: rsUnshared && activeShareCount === 0 && !perf.shared_note?.trim(),
        pill: null,
      },
      {
        key: 'venue',
        title: t('ficha.venue_title', locale),
        subtitle: venueSub,
        quiet: !venueHas,
        pill: venueCallRow?.phone
          ? {
              label: t('stay.call', locale),
              ariaLabel: venueCallRow.name ? t('ahora.call_aria', locale, { name: venueCallRow.name }) : t('stay.call', locale),
              href: telHref(venueCallRow.phone),
              accent: true,
              testid: 'ficha-venue-call-direct',
            }
          : null,
      },
      {
        key: 'papers',
        title: t('ficha.papers', locale),
        subtitle: papersSub,
        quiet: !papersHas,
        pill: canEdit
          ? {
              label: t('ficha.upload_short', locale),
              ariaLabel: t('ficha.add_material', locale).replace(/^\+\s*/, ''),
              onclick: () => {
                papersAutoAdd = true;
                void openTab('gestion');
              },
              testid: 'ficha-papers-upload-direct',
            }
          : null,
      },
      {
        key: 'money',
        title: t('ficha.money', locale),
        subtitle: moneySub,
        quiet: !boloShort && !expShort,
        pill: {
          label: t('books.add_expense_short', locale),
          ariaLabel: t('books.add_expense', locale),
          onclick: () => (directExpenseOpen = true),
          testid: 'ficha-money-add-direct',
        },
      },
    ];
  });

  let peekFocusSlot = $derived(
    peekSheet.focus && peekSheet.focus.key === `performance/${workspaceSlug}/${slug}` ? peekSheet.focus.row : null,
  );
  let showDateText = $derived(perf ? formatDay(perf.performed_at.slice(0, 10), { locale: LOCALE_TAG[locale] }) : '');
  async function saveSharedNoteValue(next: string | null) {
    if (!perf) return;
    await $patchMutation.mutateAsync({ shared_note: next });
  }
  /** The role being previewed inside «Compartir». */
  let shareRole = $state<RoadsheetRole>('full');
  /** The preview in place of the links. */
  let shareView = $state(false);
  /** Whoever cannot edit has no links to manage: the preview is all there is. */
  let sharePreviewing = $derived(!canEdit || shareView);
  /** The word for a road sheet role; the raw value with spaces if unknown. */
  function shareRoleWord(r: string): string {
    const key = `roadsheet.role_${r}`;
    const word = t(key, locale);
    return word === key ? r.replace(/_/g, ' ') : word;
  }
  // `?share=1` (the old road sheet page's redirect, a link to «Compartir»)
  // opens the dialog once the pass is there. The param stays, like `#board`.
  let shareFromUrl = false;
  $effect(() => {
    if (shareFromUrl || !perf || inPeek) return;
    shareFromUrl = true;
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('share') === '1') shareOpen = true;
  });
  // A link to the board (`#board`: Hoy's «Tablón», a thread row, an
  // invitation's landing) opens the sheet once the board is there.
  let talkFromHash = false;
  $effect(() => {
    if (talkFromHash || !boardView?.bolo) return;
    talkFromHash = true;
    if (typeof location !== 'undefined' && location.hash === '#board') talkOpen = true;
  });

  let copyOpen = $state(false);
</script>

<!-- Same attendance controls in Team and in chat Info, on all screen sizes. -->
{#snippet teamWho()}
  <div class="perf__team-head">
    <h2 class="block-title block-title--s perf__team-title">
      <svg class="perf__team-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="4.65" cy="5.25" r="2" />
        <circle cx="11.35" cy="5.25" r="2" />
        <path d="M1.3 12.65a3.35 3.35 0 0 1 6.7 0 3.35 3.35 0 0 1 6.7 0" />
      </svg>
      <span>{t('ficha.team_of_gig', locale)}</span>
    </h2>
    {#if canEdit}
      <button
        type="button"
        class="perf__team-add hit"
        aria-expanded={whoPickerOpen}
        onclick={() => (whoPickerOpen = !whoPickerOpen)}
      >{whoPickerOpen ? t('peek.close', locale) : '+ ' + t('prep.add', locale)}</button>
    {/if}
  </div>
  {#if hasTeam || (perf?.commitments?.length ?? 0) > 0 || teamNotes.length > 0 || whoPickerOpen}
    <div class="perf__team-body">
      <WhoGoes
        target="performance"
        id={perf?.id ?? ''}
        workspaceId={perf?.workspace_id ?? ''}
        commitments={perf?.commitments}
        roster={bundle ? performanceRoster(bundle) : null}
        showRoster={true}
        roles={rosterRoles}
        fallbackNames={rosterNames}
        collapseOver={4}
        hideInlineAdd
        projectId={perf?.project?.id}
        pickerPlaceholder={t('ficha.find_team', locale)}
        bind:pickerOpen={whoPickerOpen}
        compact
        editable={canEdit}
        {locale}
      />
      {#if teamNotes.length > 0}
        <div class="perf__team-notes">
          {#each teamNotes as note (note.id)}
            <p class="ficha-kv">
              <span class="ficha-kv__key">{note.who}</span>
              <span class="ficha-kv__val ficha-kv__val--quiet">{note.note}</span>
            </p>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <p class="perf__empty perf__team-empty">{t('planner.no_cast', locale)}</p>
  {/if}
{/snippet}


<svelte:head>
  {#if !inPeek}<title>{docTitle(title, t('perf.label', locale))}</title>{/if}
</svelte:head>

{#snippet record()}
<article class="record perf" aria-busy={loading}>
  {#if offlineUnsaved}
    <p class="perf__pocket perf__pocket--miss" role="status" data-testid="perf-pocket-miss">{t('pocket.not_saved', locale)}</p>
    <p class="perf__pocket-back"><a class="link-arrow hit" href="/app/today" onclick={backThroughHistory}>{t('perf.back', locale)}</a></p>
  {:else if loading || ($query.isError && !perf)}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('perf.not_found', locale)}
      failedText={t('perf.load_error', locale)}
      onretry={() => void $query.refetch()}
      back={{ href: '/app/today', label: t('perf.back', locale), history: true }}
      {locale}
    />
  {:else if perf}
    {#snippet statusTag()}
        {#if canEdit}
          <Menu
            label={t('perf.status_menu', locale, { status: performanceStatusLabel(perf!.status, locale) })}
            align="start"
            triggerClass="pass__tag hit"
            triggerAttrs={{ 'data-testid': 'perf-status', style: `--pass-tone: ${statusDotVar(perf!.status)}` }}
          >
            {#snippet trigger()}
              {performanceStatusLabel(perf!.status, locale)}
              <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m4 6 4 4 4-4" />
              </svg>
            {/snippet}
            {#snippet children({ close })}
              <!-- «Facturado» y «cobrado» son del bolo: se leen en el trigger si
                   la función ya los tiene, no se ofrecen (Marco, 2026-10-20). -->
              {#each PERFORMANCE_MENU_STATUSES as s (s)}
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    class="menu__item{s === perf!.status ? ' menu__item--active' : ''}"
                    onclick={() => {
                      close();
                      changeStatus(s);
                    }}
                  >
                    {performanceStatusLabel(s, locale)}
                  </button>
                </li>
              {/each}
            {/snippet}
          </Menu>
        {:else}
          <span
            class="pass__tag"
            data-testid="perf-status"
            style={`--pass-tone: ${statusDotVar(perf!.status)}`}>{performanceStatusLabel(perf!.status, locale)}</span
          >
        {/if}
    {/snippet}

    {#snippet placesBlock()}
    <PlacesHere workspaceId={perf?.workspace_id ?? ''} venueId={perf?.venue?.id ?? perf?.venue_id} city={perf?.venue?.city ?? perf?.city} {locale} />
    {/snippet}

    {#snippet outdoorToggle()}
      {#if canEdit && perf!.project}
        <!-- 217 (ADR-328): «al aire libre», the show's unless this performance says otherwise. -->
        {@const outdoorNow = isOutdoor(perf, perf!.project)}
        <div class="perf__outdoor" data-testid="perf-outdoor">
          <Switch
            checked={outdoorNow}
            label={t('sun.outdoor', locale)}
            disabled={$patchMutation.isPending}
            onchange={(next) => $patchMutation.mutate({ outdoor: outdoorPatch(next, perf!.project) })}
          />
          <span class="perf__outdoor-word">{t('sun.outdoor', locale)}</span>
          <span class="perf__outdoor-hint"
            >{perf!.outdoor == null
              ? t('sun.outdoor_follow', locale)
              : t(perf!.outdoor ? 'sun.outdoor_on_here' : 'sun.outdoor_off_here', locale)}</span
          >
        </div>
      {/if}
    {/snippet}

    {#snippet sunBlock()}
      <!-- 217 (ADR-328): the sun over the site, only for a performance in the open air. -->
      {#if isOutdoor(perf, perf.project)}
        <div class="perf__section" data-slot="sun">
          <SunView
            performanceId={perf.id}
            placeKey={[perf.venue_id, perf.venue?.address, perf.venue?.city, perf.venue?.country, perf.city, perf.country].join('|')}
            day={perf.performed_at.slice(0, 10)}
            tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
            loadInAt={perf.load_in_at}
            startAt={effectiveStart}
            startsAt={effectiveStarts}
            loadOutAt={perf.loadout_at}
            facing={perf.audience_facing ?? null}
            {canEdit}
            onfacing={(deg) => $patchMutation.mutateAsync({ audience_facing: deg })}
            {locale}
          />
        </div>
      {/if}
    {/snippet}

    {#snippet fichaSubline()}
      {@const rawRoom = heroVenue || placeLine || passPlace}
      {@const room = rawRoom && rawRoom !== heroTitle ? rawRoom : ''}
      {#if editingDate}
        {@render dateEdit()}
      {:else if canEdit}
        <button
          type="button"
          class="ficha__door hit"
          aria-label={t('ficha.edit_date', locale)}
          data-testid="perf-date-door"
          onclick={() => (editingDate = true)}>{showDateText}</button
        >
      {:else}
        <span>{showDateText}</span>
      {/if}
      {#if room && !editingPlace}
        <span aria-hidden="true"> · </span>
        {#if canEdit}
          <button
            type="button"
            class="ficha__door hit"
            aria-label={t('record.edit_where', locale)}
            data-testid="perf-where"
            onclick={() => (editingPlace = true)}>{room}</button
          >
        {:else if perf!.venue}
          <a class="ficha__door hit" href={`/app/${workspaceSlug}/venue/${encodeURIComponent(perf!.venue.slug ?? perf!.venue.id)}`}>{room}</a>
        {:else}
          {room}
        {/if}
      {:else if !room && !editingPlace && canEdit}
        <span aria-hidden="true"> · </span>
        <button type="button" class="ficha__door hit" data-testid="pass-put-place" onclick={() => (editingPlace = true)}>{t('ficha.add_place', locale)}</button>
      {/if}
      {#if editingPlace}<div class="ficha__place-edit" data-testid="pass-place-edit">{@render placeEdit()}</div>{/if}
    {/snippet}

    {#snippet tripArrow(returning: boolean)}
      <svg class="perf__bookend-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#if returning}
          <path d="M3 5v14M21 12H7m5.5-5.5L7 12l5.5 5.5" />
        {:else}
          <path d="M3 5v14M7 12h14M15.5 6.5 21 12l-5.5 5.5" />
        {/if}
      </svg>
    {/snippet}

    {#snippet fichaBookendTop()}
      {#if canBindTrips && !hasBoloOutbound}
        <button
          type="button"
          class="perf__bookend-btn hit"
          data-testid="perf-trip-add-outbound"
          disabled={$addTripMutation.isPending}
          onclick={() => $addTripMutation.mutate('outbound')}
        >
          {@render tripArrow(false)}
          <span>+ {t('trip.add_outbound', locale)}</span>
        </button>
      {/if}
    {/snippet}

    {#snippet fichaBookendBottom()}
      {#if stayAddQuiet}
        <button type="button" class="perf__bookend-btn hit" data-testid="perf-stay-add" onclick={openStayDraft}>
          <svg class="perf__bookend-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M1.5 3.5v9M1.5 10.4h13v2.1M7.75 10.4v-4h4.5a2.25 2.25 0 0 1 2.25 2.25v1.75" />
            <circle cx="4.65" cy="7.45" r="1.5" stroke="none" fill="currentColor" />
          </svg>
          <span>{t('stay.add', locale)}</span>
        </button>
      {/if}
      {#if canBindTrips && !hasBoloReturn}
        <button
          type="button"
          class="perf__bookend-btn hit"
          data-testid="perf-trip-add-return"
          disabled={$addTripMutation.isPending}
          onclick={() => $addTripMutation.mutate('return')}
        >
          {@render tripArrow(true)}
          <span>+ {t('trip.add_return', locale)}</span>
        </button>
      {/if}
    {/snippet}

    {#snippet tripRows()}
      {#if asideTrips.length}
        <ul class="perf__other-trips" role="list" aria-label={t('pass.trips_other_days', locale)} data-testid="perf-other-trips">
          {#each asideTrips as { trip, day } (trip.id)}
            {@const line = tripLine(trip, day)}
            <li class="perf__other-trip">
              <a class="perf__trip-link" href={`/app/planner?peek=date/${trip.id}`}>
                {@render tripArrow(trip.travel_direction === 'return')}
                <strong>{line.dir}</strong>
                <time datetime={day}>{line.when}</time>
                <span>{line.detail}</span>
              </a>
              {#if trip.link_source === 'suggested'}
                {#if canBindTrips}
                  <Proposal what={t('trip.bolo_confirm', locale)} {locale} tone="paper" data-testid="perf-trip-bind"
                    disabled={$bindTripMutation.isPending} onclick={() => $bindTripMutation.mutate(trip.id)} />
                {:else}
                  <span class="perf__trip-tag">{t('pass.trip_suggested', locale)}</span>
                {/if}
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/snippet}

    {#snippet fichaTimeline()}
      <!-- A blank day starts with the show time, venue and team. All trip actions
           remain available in Viaje, even before a time is set. -->
      {@const started = Boolean(effectiveStart || perf!.schedule?.length || dayTrips.length || asideTrips.length || perfStops.length || dayStays.length)}
      {@const hasTopBookend = started && canBindTrips && !hasBoloOutbound}
      {@const hasBottomBookend = started && (stayAddQuiet || (canBindTrips && !hasBoloReturn))}
      <div class="perf__day" id="running-order" data-slot="day">
        <RunningOrder
          target="performance"
          id={perf!.id}
          dayIso={perf!.performed_at.slice(0, 10)}
          tz={perf!.venue?.timezone ?? workspaceTz ?? viewerTz}
          {viewerTz}
          {locale}
          placing="stops"
          surface="paper"
          focusSlot={peekFocusSlot}
          {editStartNonce}
          onEat={eatTargets.length > 0 ? (m, at) => void openEat(m, at) : null}
          title={t(effectiveStart ? 'planner.ro_title' : 'pass.day_title_open', locale)}
          extras={dayExtras}
          today={gigMode}
          footAdd
          onstart={(at) => (orderStart = at)}
          onstarts={(ats) => (orderStarts = ats)}
          extra={dayStop}
          hangs={{ address: dayAddress ? addressHang : undefined, contact: dayContact ? contactHang : undefined, venue: venueHang }}
          bookendTop={hasTopBookend ? fichaBookendTop : undefined}
          bookendBottom={hasBottomBookend ? fichaBookendBottom : undefined}
        />
      </div>
    {/snippet}

    <!-- Native dialogs block the entire document even under a hidden tab. -->
    {#snippet stayEditor(onTimeline: boolean)}
      <StayBlock
        compact={onTimeline}
        projectId={perf!.project!.id}
        workspaceId={perf!.workspace_id}
        dayIso={perf!.performed_at.slice(0, 10)}
        performanceId={perf!.id}
        city={perf!.venue?.city ?? perf!.city}
        country={perf!.venue?.country ?? perf!.country}
        {canEdit}
        autoOpen={onTimeline && stayDraftOpen && dayStays.length === 0}
        onempty={() => (stayDraftFor = null)}
        {locale}
      />
    {/snippet}

    {#snippet dayStop(stop: ExtraStop)}
      {#if stop.kind === 'show'}
        <span class="hours__w perf__stop-show">{t('desk.anchor_show', locale)}</span>
      {:else if stop.kind === 'night' && staySuggest}
        {@const city = perf!.venue?.city ?? perf!.city}
        <!-- A proposal (ADR-326): the whole stop is the button, the line draws its mark. -->
        <button
          type="button"
          class="perf__stop-suggest"
          aria-label={t('proposal.aria', locale, { what: t('ficha.stay_suggest', locale) })}
          data-testid="perf-stay-suggest"
          onclick={openStayDraft}
        >
          <span class="hours__w">{city ? t('ficha.stay_suggest_in', locale, { city }) : t('pass.stop_hotel', locale)}</span>
          <span class="hours__n">{t('ficha.stay_suggest_why', locale)}</span>
        </button>
      {:else if stop.kind === 'night'}
        {#if dayStays.length === 0}<span class="hours__w">{t('pass.stop_hotel', locale)}</span>{/if}
        {#if perf!.project && tab === 'hoja'}
          {@render stayEditor(true)}
        {/if}
      {:else if stop.kind === 'out' || stop.kind === 'back'}
        {@const aside = stop as AsideStop}
        {@const line = tripLine(aside.trip, aside.day)}
        <span class="perf__stop-ico">{@render tripArrow(stop.kind === 'back')}</span>
        <a class="hours__w perf__stop-trip" href={`/app/planner?peek=date/${aside.trip.id}`} data-testid="perf-other-trip"
          ><strong>{line.dir}</strong>{#if line.detail}{' · '}{line.detail}{/if}</a
        >
        {#if aside.trip.link_source === 'suggested'}
          {#if canBindTrips}
            <Proposal what={t('trip.bolo_confirm', locale)} {locale} data-testid="perf-trip-bind"
              disabled={$bindTripMutation.isPending} onclick={() => $bindTripMutation.mutate(aside.trip.id)} />
          {:else}
            <span class="hours__n">{t('pass.trip_suggested', locale)}</span>
          {/if}
        {/if}
      {:else}
        {@const trip = stop as TripStop}
        <span class="hours__w"
          >{trip.place
            ? t(trip.kind === 'depart' ? 'pass.stop_depart' : 'pass.stop_arrive', locale, { place: trip.place })
            : t(trip.kind === 'depart' ? 'pass.stop_depart_bare' : 'pass.stop_arrive_bare', locale)}</span
        >
        <a class="hours__n perf__stop-link" href={`/app/planner?peek=date/${trip.tripId}`}>{t('pass.stop_trip', locale)}</a>
      {/if}
    {/snippet}

    {#snippet fichaHoldNotice()}
      <Field
        id="f-hold-notice-peek"
        label={t('perf.hold_notice', locale)}
        helper={fHoldNotice === 0 ? t('perf.hold_notice_none', locale) : undefined}
        error={holdNoticeBad ? t('perf.hold_notice_invalid', locale) : undefined}
      >
        <input
          id="f-hold-notice-peek"
          type="number"
          min="0"
          max="365"
          step="1"
          inputmode="numeric"
          bind:value={fHoldNotice}
          onchange={onHoldNoticeChange}
          placeholder={String(HOLD_NOTICE_DEFAULT)}
        />
        {#snippet suffix()}{t('perf.hold_notice_suffix', locale)}{/snippet}
      </Field>
    {/snippet}

    {#snippet fichaMore()}
      <Menu
        label={t('ficha.more_actions', locale)}
        align="end"
        triggerClass="peek__x"
        triggerAttrs={{ 'data-testid': 'ficha-more' }}
      >
        {#snippet trigger()}<MoreGlyph />{/snippet}
        {#snippet children({ close })}
          {#if inPeek}
            <li role="none">
              <a role="menuitem" class="menu__item" href={directUrl} target="_blank" rel="noopener" data-peek="off" onclick={() => close()}>
                {t('peek.open_full', locale)} ↗
              </a>
            </li>
          {/if}
          <li role="none">
            <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); void copyDirectLink(); }}>
              {t('roadsheet.copy_link', locale)}
            </button>
          </li>
          <li role="none">
            <a role="menuitem" class="menu__item" href={`${directPath}?print=1`} target="_blank" rel="noopener" onclick={() => close()}>
              {t('proforma.print', locale)}
            </a>
          </li>
          <li role="none">
            <a role="menuitem" class="menu__item" href={`${directPath}?pared=1`} target="_blank" rel="noopener" onclick={() => close()}>
              {t('wall.open', locale)}
            </a>
          </li>
          {#if canInvite && !gigMode}
            <li role="none">
              <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); $invite.mutate(); }}>
                {t('audience.invite_from_performance', locale)}
              </button>
            </li>
          {/if}
          {#if canEdit}
            <li class="menu-separator" role="separator"></li>
            {#if perf!.project}
              <li role="none">
                <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); copyOpen = true; }}>
                  {t('perf_copy.open', locale)}
                </button>
              </li>
            {/if}
            <li role="none">
              <button type="button" role="menuitem" class="menu__item" data-testid="perf-change-venue" onclick={() => { close(); openVenueDialog(); }}>
                {t('pass.change_venue', locale)}
              </button>
            </li>
            <li class="menu-separator" role="separator"></li>
            <li role="none">
              <button type="button" role="menuitem" class="menu__item" data-testid="perf-delete" onclick={() => { close(); confirmDeleteOpen = true; }}>
                {t('perf.delete', locale)}
              </button>
            </li>
          {/if}
        {/snippet}
      </Menu>
    {/snippet}

    {#snippet footIcon(key: FootKey)}
      {#if key === 'call'}
        <svg class="piece__icon" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3Q4 1 5 3l.8 1.8-1 1.4a9 9 0 0 0 3 3l1.4-1 1.8.8q2 1 0 3C6.5 12 2 7.5 2 3Z" /></svg>
      {:else if key === 'map'}
        <svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.82" y="2.82" width="10.36" height="10.36" rx="1.32" transform="rotate(45 8 8)" stroke-width="1.25" /><path d="M5.95 9.85V8a.7.7 0 0 1 .7-.7h4.1M8.9 5.4l1.9 1.9-1.9 1.9" stroke-width="1.4" /></svg>
      {:else if key === 'stay'}
        <svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 3.5v9M1.5 10.4h13v2.1M7.75 10.4v-4h4.5a2.25 2.25 0 0 1 2.25 2.25v1.75" /><circle cx="4.65" cy="7.45" r="1.5" stroke="none" fill="currentColor" /></svg>
      {:else if key === 'eat'}
        <svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2v3.8a2.25 2.25 0 0 0 4.5 0V2M4.25 2v12M12.9 14V2C11 2.8 10 5 10 8.5h2.9" /></svg>
      {/if}
    {/snippet}

    <!-- HOY CARDS v4 FOOTER: max 2 quiet 2-line utility links + circular team
         chat button with unread badge (no retired v3 `.piece__big`). -->
    {#snippet ownActs()}
      {#if footKeys.length > 0 || boardView?.bolo}
        <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('pass.on_tour', locale)} data-testid="sheet-acts">
          {#each footKeys as k (k)}
            {#if k === 'call' && footCall?.phone}
              {@const callWho = [footCall.name ? footCall.name.split(' ')[0] : '', footCall.role || t(`ahora.contact_${footCall.by}`, locale)].filter(Boolean).join(' · ')}
              <a class="piece__act" href={telHref(footCall.phone)} aria-label={footCall.name ? t('ahora.call_aria', locale, { name: footCall.name }) : t('ahora.call', locale)}
                >{@render footIcon('call')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.call', locale)}</span>{#if callWho}<span class="piece__act-sub">{callWho}</span>{/if}</span
                ></a
              >
            {:else if k === 'map'}
              <MapLink class="piece__act" parts={venueMapParts} route changeIn="settings" ariaLabel={footMapSub ? t('stops.map_aria', locale, { name: footMapSub }) : t('stay.venue_map', locale)} testid="pass-load"
                >{@render footIcon('map')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.directions', locale)}</span>{#if footMapSub}<span class="piece__act-sub">{footMapSub}</span>{/if}</span
                ></MapLink
              >
            {:else if k === 'stay' && nightStay}
              <MapLink class="piece__act" parts={stayMapParts(nightStay)} route changeIn="settings" testid="pass-hotel"
                >{@render footIcon('stay')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.directions', locale)}</span><span class="piece__act-sub">{nightStay.name}</span></span
                ></MapLink
              >
            {:else if k === 'eat'}
              <button type="button" class="piece__act" data-testid="sheet-eat" aria-haspopup="dialog" onclick={() => void openEat()}
                >{@render footIcon('eat')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('eat.act', locale)}</span>{#if footEatSub}<span class="piece__act-sub">{footEatSub}</span>{/if}</span
                ></button
              >
            {/if}
          {/each}
          {#if boardView?.bolo}
            <button
              type="button"
              class="piece__chat piece__chat--labeled"
              class:piece__chat--unread={boardNew > 0}
              aria-haspopup="dialog"
              aria-label={boardNew > 0 ? t('pass.talk_new', locale, { n: boardNew }) : t('pass.talk', locale)}
              title={t('pass.rail_thread', locale)}
              data-testid={inPeek ? 'sheet-board' : 'pass-talk'}
              onclick={() => (talkOpen = true)}
            >
              <span class="piece__icon piece__icon--chat" aria-hidden="true"></span>
              <span class="piece__chat-word">{t('threads.team', locale)}</span>
              {#if boardNew > 0}<span class="piece__chat-n" data-testid="pass-talk-count">{boardNew}</span>{/if}
            </button>
          {/if}
        </nav>
      {/if}
    {/snippet}

    {#snippet fichaDoors()}
      <FichaDossier cells={dossierCells} doors activeSection={activeDoor} ondoor={openTab} {locale} />
    {/snippet}

    {#snippet preparation()}
      {#if visibleAttnItems.length > 0}
        <section class="perf__attn" aria-label={t('ficha.prep', locale)} data-testid="ficha-prep">
          {#if visibleAttnItems.length === 1}
            {@const item = visibleAttnItems[0]!}
            <span class="perf__attn-text"><span class="perf__attn-dot" aria-hidden="true"></span><span>{item.text}</span></span>
            {#if item.href}
              <a class="perf__attn-chip hit" href={item.href}>{item.verb}</a>
            {:else if item.onclick}
              <button type="button" class="perf__attn-chip hit" onclick={item.onclick}>{item.verb}</button>
            {/if}
          {:else}
            <span class="perf__attn-head">
              <span class="perf__attn-dot" aria-hidden="true"></span>
              <span>{t('ficha.pending_many', locale, { n: visibleAttnItems.length })}</span>
            </span>
            <div class="perf__attn-chips">
              {#each visibleAttnItems.slice(0, 2) as item (item.id)}
                {#if item.href}
                  <a class="perf__attn-chip hit" href={item.href}>{item.text}</a>
                {:else if item.onclick}
                  <button type="button" class="perf__attn-chip hit" onclick={item.onclick}>{item.text}</button>
                {/if}
              {/each}
            </div>
          {/if}
        </section>
      {/if}
    {/snippet}

    <!-- Hoja, Viaje, Equipo and Gestión share the same navigation everywhere. -->
    {#snippet tabsBlock()}
      <div class="perf__tabs" data-testid="perf-tabbed" bind:this={panels}>
        <PerfClashStrip
          count={openClashes.length}
          first={openClashes[0] ? clashSentence(openClashes[0], t, locale) : ''}
          onTeam={tab === 'equipo'}
          onopen={() => void openTab('equipo')}
          {locale}
        />
        <PerfTabs tabs={tabItems} active={tab} label={t('perf_tabs.label', locale)} onselect={(next) => void selectTab(next)} />
        {#each PERF_TABS as id (id)}
          <div
            class="perf__panel"
            role="tabpanel"
            id={perfPanelId(id)}
            aria-labelledby={perfTabId(id)}
            hidden={id !== tab}
            data-testid={`perf-panel-${id}`}
          >
            <!-- Keep schedule edits and live updates through tab changes. -->
            {#if id === 'hoja'}
              {@render fichaTimeline()}
              {@render preparation()}
            {/if}
            {#if id === tab}
              {#if id === 'hoja'}{@render panelHoja()}
              {:else if id === 'viaje'}{@render panelViaje()}
              {:else if id === 'equipo'}{@render panelEquipo()}
              {:else}{@render panelGestion()}{/if}
            {/if}
          </div>
        {/each}
      </div>
    {/snippet}

    {#snippet panelHoja()}
      {#if canEdit && !hasTeam && !perf!.commitments?.length}
        <button
          type="button"
          class="perf__add-card hit"
          onclick={() => { whoPickerOpen = true; void openTab('equipo'); }}
        >+ {t('ficha.add_team', locale)}</button>
      {/if}
      {#if boardView?.bolo || withWhom}
        <section class="perf__block perf__team-chat" aria-label={t('pass.talk', locale)}>
          <FichaTalk
            performanceId={perf!.id}
            project={fichaProject}
            venueName={perf!.venue?.name ?? perf!.venue_name ?? null}
            city={perf!.venue?.city ?? perf!.city ?? null}
            people={goingPeople}
            conversation={withWhom}
            onboard={boardView?.bolo ? (msgId) => { talkHighlight = msgId ?? null; talkOpen = true; } : null}
            onvenue={venueChat && boardView?.bolo ? () => { talkTab = 'venue'; talkOpen = true; } : null}
            inlineCompose
            {locale}
          />
        </section>
      {/if}
    {/snippet}

    <!-- Viaje owns an editable stay while this panel is visible. -->
    {#snippet panelViaje()}
      {@const hasTravel = dayTrips.length > 0 || perfStops.length > 0 || asideTrips.length > 0}
      {@const addTravel = canBindTrips && (!hasBoloOutbound || !hasBoloReturn)}
      {#if hasTravel || addTravel}
      <section class="perf__card" id="trips" aria-label={t('perf_tabs.trips_day', locale)}>
        <div class="perf__block-bar">
          <h3 class="block-title block-title--s">{t('perf_tabs.trips_day', locale)}</h3>
          {#if addTravel}
            <span class="perf__travel-acts">
              {#if !hasBoloOutbound}
                <button
                  type="button"
                  class="btn--secondary btn--s"
                  disabled={$addTripMutation.isPending}
                  onclick={() => $addTripMutation.mutate('outbound')}>+ {t('trip.add_outbound', locale)}</button
                >
              {/if}
              {#if !hasBoloReturn}
                <button
                  type="button"
                  class="btn--secondary btn--s"
                  disabled={$addTripMutation.isPending}
                  onclick={() => $addTripMutation.mutate('return')}>+ {t('trip.add_return', locale)}</button
                >
              {/if}
            </span>
          {/if}
        </div>
        {#if dayTrips.length > 0}
          <div class="perf__trips" data-testid="perf-trips">
            {#each dayTrips as tr (tr.id)}
              <TripGroup
                title={tr.title}
                legs={tr.stages.filter((st) => [st.depart_at, st.arrive_at].some((iso) => iso && dayOf(iso, dayTz) === dayIso))}
                people={tr.going}
                tz={tr.tz ?? dayTz}
                {viewerTz}
                {locale}
                href={`/app/planner?peek=date/${tr.id}`}
                route={[tr.origin_city, tr.destination_city].filter(Boolean).join(' → ') || null}
                tickets={{
                  me: myPerson,
                  names: teamNames,
                  workspaceId: perf!.workspace_id,
                  day: dayIso,
                  // Sure only once known (review M6): while it loads, nobody is production.
                  production: $editQuery.data?.can_edit === true,
                  canAdd: $editQuery.data?.can_edit === true || Boolean(myPerson && tr.going_ids?.includes(myPerson)),
                  going: tr.going_ids ?? [],
                }}
              />
            {/each}
          </div>
        {/if}
        {#if perfStops.length > 0}
          <div class="perf__stops" data-testid="perf-stops">
            <!-- Its own head (Neon M2): the show's stops, not the last leg's. -->
            <h4 class="block-title block-title--s">{t('stops.day_head', locale)}</h4>
            <TripStops stops={perfStops} workspaceId={perf!.workspace_id} names={teamNames} me={myPerson} edits={$editQuery.data?.can_edit === true} tz={dayTz} {viewerTz} city={perf!.venue?.city ?? perf!.city} {locale} />
          </div>
        {/if}
        {@render tripRows()}
      </section>
      {:else if !canEdit && !dayStays.length && !$staysQuery.isLoading && !$staysQuery.isError}
        <p class="perf__empty">{t('ficha.travel_empty', locale)}</p>
      {/if}
      {#if perf!.project && (canEdit || dayStays.length || $staysQuery.isError)}
        <section class="perf__card perf__stay-card" id="stay" aria-label={t('perf_tabs.stay', locale)}>
          <div class="perf__stay-row" class:perf__stay-row--empty={dayStays.length === 0}>
            <h3 class="block-title block-title--s">{t('perf_tabs.stay', locale)}</h3>
            {@render stayEditor(false)}
          </div>
        </section>
      {/if}
      {@render panelComidas()}
    {/snippet}

    <!-- 3 · Comidas: where to eat near the venue or the hotel, the space's
         own places here, and the catering and per diems the venue gives. -->
    {#snippet panelComidas()}
      <section class="perf__card" id="eat" aria-label={t('perf_tabs.comidas', locale)}>
        <div class="perf__block-bar">
          <h3 class="block-title block-title--s">{t('eat.title', locale)}</h3>
          {#if eatTargets.length > 0}
            <button type="button" class="btn--secondary btn--s" data-testid="perf-eat-open" aria-haspopup="dialog" onclick={() => void openEat()}
              >{t('perf_tabs.eat_open', locale)}</button
            >
          {/if}
        </div>
        {@render placesBlock()}
      </section>
      {#if hasJsonContent(perf!.hospitality)}
      <section class="perf__card" aria-label={t('perf_tabs.hospitality', locale)} data-testid="perf-meals-hospitality">
        <h3 class="block-title block-title--s">{t('perf_tabs.hospitality', locale)}</h3>
        <JsonKV value={perf!.hospitality} />
      </section>
      {/if}
    {/snippet}

    <!-- 3 · Equipo: the clash said once with its four ways out, then who
         goes (roster, «voy», roles and notes) with «+ Añadir». -->
    {#snippet panelEquipo()}
      {#if clashItems.length > 0}
        <PerfClash
          items={clashItems}
          {canEdit}
          busy={clashBusy}
          onretire={(pid) => void retireFromClash(pid)}
          onreplace={(pid) => void retireFromClash(pid, true)}
          onmove={moveFromClash}
          onkeep={keepClash}
          onunkeep={unkeepClash}
          {locale}
        />
      {/if}
      <section class="perf__team-card" id="who-goes" data-slot="who" aria-label={t('ficha.team_of_gig', locale)} data-testid="ficha-people">
        {@render teamWho()}
      </section>
    {/snippet}

    <!-- Materiales: technical sheets sent/received, rider and gig variations. -->
    {#snippet panelMateriales()}
      <section class="perf__card" id="papers" aria-label={t('perf_tabs.materiales', locale)}>
        <div class="perf__block-bar">
          <h3 class="block-title block-title--s">{t('perf_tabs.materiales', locale)}</h3>
        </div>
        <div class="perf__card-rows">
          <FichaPapers
            performanceId={perf!.id}
            workspaceId={perf!.workspace_id}
            materials={fichaMaterials}
            {canEdit}
            section="papers"
            hideHeading
            autoAdd={papersAutoAdd}
            {locale}
          />
          <!-- 236: the music rider (Backline · Input list · Stage plot) as this
               gig uses it, and its variations here. -->
          <div id="rider-tech">
            <PerfRiderTech performanceId={perf!.id} {canEdit} {locale} />
          </div>
        </div>
      </section>
    {/snippet}

    <!-- 4 · Gestión: structured into calm production cards — Money (deal +
         expenses), Materials & technical (documents + rider), Notes (team
         private + road sheet shared), related dates, and record actions. -->
    {#snippet panelGestion()}
      {#if canEdit && (handLines.length || passClosed.length)}
        <PerfReadyBand
          {locale}
          statusLabel={performanceStatusLabel(perf!.status, locale)}
          boxes={passBoxes.filter((box) => box.id !== 'sheet')}
          lines={prepLines}
          closed={passClosed}
        />
      {/if}
      {@const hasBoloFacts = boloHead || withWhom || (boloReadable && currentBolo && perf!.project)}
      <section class="perf__card" id="money" aria-label={t('ficha.money', locale)}>
        <div class="perf__block-bar">
          <h3 class="block-title block-title--s">{t('ficha.money', locale)}</h3>
          {#if boloHead?.href}
            <a class="btn--secondary btn--s" href={boloHead.href} data-testid="perf-bolo-money">{t('peek.open_books', locale)}</a>
          {/if}
        </div>
        <div class="perf__card-rows">
          {#if hasBoloFacts}
            <div class="ficha-kv perf__bolo-head" data-testid="perf-bolo-head">
              <span class="ficha-kv__key">{t('perf.bolo', locale)}</span>
              <span class="ficha-kv__val">{@render boloFacts()}</span>
            </div>
          {/if}
          <FichaExpenses
            anchorKind="performance"
            anchorId={perf!.id}
            anchorLabel={fichaTitle}
            workspaceId={perf!.workspace_id}
            canManageMoney={boloReadable}
            {locale}
          />
        </div>
      </section>
      {@render panelMateriales()}
      {#if canEdit || perf!.shared_note}
        <section class="perf__card" id="notes" aria-label={t('perf_tabs.notes_private', locale)} data-slot="notes">
          {#if canEdit}
            <div class="perf__block-bar">
              <h3 class="block-title block-title--s">{t('perf_tabs.notes_private', locale)}</h3>
            </div>
            <div class="perf__note-box">
              <YNotes targetTable="performance" targetId={perf!.id} bare rows={2} placeholder={t('perf.notes_placeholder', locale)} {locale} />
            </div>
          {/if}
          <div id="roadsheet" class="perf__card-rows" aria-label={t('roadsheet.title', locale)}>
            <FichaPapers
              performanceId={perf!.id}
              workspaceId={perf!.workspace_id}
              materials={fichaMaterials}
              {canEdit}
              section="roadsheet"
              hideHeading
              sharedNote={perf!.shared_note ?? null}
              onSaveSharedNote={canEdit ? saveSharedNoteValue : null}
              {locale}
            />
          </div>
        </section>
      {/if}
      {#if canEdit && showHoldNotice}
        <section class="perf__card" aria-label={t('perf.hold_notice', locale)}>{@render fichaHoldNotice()}</section>
      {/if}
      {#if perf!.date.length > 0}
        <section class="perf__card" id="details" aria-label={t('perf.related_dates', locale)}>
          <div class="perf__block-bar">
            <h3 class="block-title block-title--s">{t('perf.dates', locale)}</h3>
          </div>
          <ul class="perf__dates" role="list">
            {#each perf!.date as d (d.id)}
              <li>
                <span class="perf__date-when">{formatDateRow(d)}</span>
                <span class="perf__date-kind">{enumWord('perf.date_kind_', d.kind)}</span>
                <span class="perf__date-title">{d.title ?? ''}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      {#if canEdit}
        <div class="perf__admin-acts" role="group" aria-label={t('perf_tabs.admin_actions', locale)} data-testid="perf-admin-acts">
          {#if perf!.project}
            <button type="button" class="btn--secondary btn--s" data-testid="perf-copy-open" onclick={() => (copyOpen = true)}>{t('perf_copy.open', locale)}</button>
          {/if}
          <button type="button" class="btn--secondary btn--s" onclick={openVenueDialog}>{t('pass.change_venue', locale)}</button>
        </div>
      {/if}
    {/snippet}

    {#snippet sheetActions()}
      <div class="perf__actions">
        {@render ownActs()}
        <button
          type="button"
          class="btn--primary btn--s perf__share"
          aria-haspopup="dialog"
          title={shareHint}
          data-testid="pass-share"
          onclick={() => (shareOpen = true)}
        >
          {#if canEdit}
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10 12V2m-4 4 4-4 4 4M4 9H3v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9h-1" />
            </svg>
          {/if}
          {#if !canEdit}
            {t('pass.see_sheet', locale)}
          {:else if sheetShared}
            {activeShareCount === 1 ? t('ficha.roadsheet_shared_one', locale) : t('ficha.roadsheet_shared_count', locale, { n: activeShareCount })}
          {:else}
            {t('pass.share', locale)}
          {/if}
        </button>
      </div>
    {/snippet}

    <Ficha
      {locale}
      project={fichaProject}
      eye={gigMode ? '' : passWhen}
      title={heroTitle}
      at={startTime}
      atDoor={canEdit ? { label: t('ficha.edit_time', locale), onclick: async () => { await selectTab('hoja'); editStartNonce += 1; }, testid: 'perf-when' } : null}
      leans={isHoldStatus(perf!.status)}
      label={t('pass.label', locale)}
      saved={headSaved}
      tag={statusTag}
      more={fichaMore}
      subline={fichaSubline}
      acts={sheetActions}
      dock={phoneSheet && gigMode ? fichaDoors : undefined}
      dossier={tabsBlock}
    />
    {#if perf!.workspace_id && perf!.id}
      <ExpenseDialog bind:open={directExpenseOpen} anchors={expenseAnchors} anchor={`performance:${perf!.id}`} lockAnchor />
    {/if}
    {#if pocketLine}<p class="perf__pocket" data-testid="perf-pocket">{pocketLine}</p>{/if}

    {#if canEdit && perf.project}
      <PerformanceCopyDialog
        bind:open={copyOpen}
        perf={{ ...perf, project_id: perf.project.id }}
        {workspaceSlug}
        tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
        fallbackTz={workspaceTz ?? viewerTz}
        {locale}
        oncopied={() => {
          void queryClient.invalidateQueries({ queryKey: ['performance'] });
          void queryClient.invalidateQueries({ queryKey: ['schedule'] });
        }}
      />
    {/if}
    {#if Eat && eatOpen && eatTargets.length > 0}
      <Eat
        open={eatOpen}
        onclose={() => (eatOpen = false)}
        targets={eatTargets}
        workspaceId={perf.workspace_id}
        workspaceIds={[perf.workspace_id]}
        day={perf.performed_at.slice(0, 10)}
        performanceId={perf.id}
        meal={canEdit ? { target: 'performance', id: perf.id } : null}
        mealChoice={eatChoice}
        tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
        {viewerTz}
        now={new Date()}
        {locale}
      />
    {/if}

    {#snippet dateEdit()}
      <input
        class="pass__in"
        type="date"
        aria-label={t('perf.date', locale)}
        value={perf!.performed_at.slice(0, 10)}
        use:focusNow
        onchange={(e) => onDateChange(e.currentTarget.value)}
        onblur={() => (editingDate = false)}
        onkeydown={(e) => {
          if (e.key === 'Escape' || e.key === 'Enter') editingDate = false;
        }}
      />
    {/snippet}

    {#snippet placeEdit()}
      {#if perf!.venue}
        <span class="perf__place-linked">{passPlace}</span>
      {:else}
        <span class="perf__place-fields">
          <label class="perf__place-field"
            ><span>{t('perf.venue', locale)}</span><input
              class="pass__in"
              value={perf!.venue_name ?? ''}
              placeholder={t('perf.venue_placeholder', locale)}
              onchange={(e) => onPlaceChange('venue_name', e.currentTarget.value)}
            /></label
          >
          <label class="perf__place-field"
            ><span>{t('create.city', locale)}</span><input
              class="pass__in"
              value={perf!.city ?? ''}
              onchange={(e) => onPlaceChange('city', e.currentTarget.value)}
            /></label
          >
          <label class="perf__place-field perf__place-field--short"
            ><span>{t('perf.country', locale)}</span><input
              class="pass__in"
              value={perf!.country ?? ''}
              placeholder="ES"
              onchange={(e) => onPlaceChange('country', e.currentTarget.value)}
            /></label
          >
        </span>
      {/if}
      <span class="perf__place-acts">
        <button type="button" class="pass__btn" onclick={openVenueDialog}>{t('pass.change_venue', locale)}</button>
        <button type="button" class="pass__btn" onclick={() => (editingPlace = false)}>{t('pass.done', locale)}</button>
      </span>
    {/snippet}

    <!-- THE VENUE HANGS ON THE SHOW (Marco, 18-12-2026: the day is one thread):
         one quiet line under its stop that opens the room's details. It was a
         grey card of its own under the day. Mounted only while the sheet is
         the visible tab, as its panel was. -->
    {#snippet venueHang()}
      {@const hasVenueDetails = Boolean(
        perf!.venue?.address ||
        perf!.venue?.capacity ||
        venueCallRow ||
        hasJsonContent(perf!.logistics) ||
        hasJsonContent(perf!.hospitality) ||
        hasJsonContent(perf!.technical) ||
        perf!.outdoor,
      )}
      {#if tab === 'hoja' && (canEdit || hasVenueDetails)}
        <details class="perf__room" id="venue">
          <!-- `.hit`: the finger's 44 px on a phone (rule 21); the line is 22 px tall. -->
          <summary class="hit">
            <span class="perf__room-title"
              ><strong>{heroVenue || t('ficha.venue_title', locale)}</strong>{#if placeLine}{' · '}{placeLine}{/if}</span
            >
            <svg class="perf__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </summary>
          <div class="perf__room-content">
            <FichaVenue
              venue={perf!.venue}
              logistics={perf!.logistics}
              hospitality={perf!.hospitality}
              technical={perf!.technical}
              {canEdit}
              saveJson={canEdit ? saveJson : null}
              onChangeVenue={canEdit ? openVenueDialog : null}
              {locale}
            />
            <PerfPromoter performanceId={perf!.id} workspaceId={perf!.workspace_id} {canEdit} {locale} />
            <div class="perf__sheet-sun">
              {@render outdoorToggle()}
              {@render sunBlock()}
            </div>
          </div>
        </details>
      {/if}
    {/snippet}

    {#snippet addressHang()}
      <span class="hours__n">{#if logistics.load_access}<span class="visually-hidden">{t('pass.act_load', locale)} </span>{/if}{dayAddress}</span>
      {#if dayMap}
        <span class="perf__hang-acts"><MapLink class="verb hit" parts={dayMap} changeIn="settings">{t('ahora.map', locale)}</MapLink></span>
      {/if}
    {/snippet}

    {#snippet contactHang()}
      <span class="hours__n">{dayContact}</span>
      {#if dayCall?.phone}
        <span class="perf__hang-acts"
          ><a class="verb hit" href={telHref(dayCall.phone)}>{t('pass.call_name', locale, { name: dayCall.name })}</a></span
        >
      {/if}
    {/snippet}
  {/if}
</article>
{/snippet}

{#if inPeek}
  {@render record()}
{:else}
  <Peek open label={t('perf.label', locale)} where={title} closeLabel={t('ui.back', locale)}
    contentKey={directPath} phone={phone.current} onclose={closePage} testid="performance-page">
    {#snippet pageHead()}<RecordHead slim {crumbs} title="" />{/snippet}
    {@render record()}
  </Peek>
{/if}

{#snippet boloFacts()}
  {#if withWhom}
    <span data-testid="perf-with"
      >{t('perf.with', locale)} <a class="lenshead__frag" href={withWhom.href}>{withWhom.name}</a></span
    >
  {/if}
  {#if boloReadable && currentBolo && perf!.project}
    <span class="perf__bolo-fact">
      {#if showBoloSelect}
        <Menu label={t('record.bolo_menu', locale, { bolo: boloOf(currentBolo, locale, tradeFor(workspaceSlug)) })} triggerClass="fact-act">
          {#snippet trigger()}{boloOf(currentBolo, locale, tradeFor(workspaceSlug))}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
          {#snippet children({ close })}
            {#each bolosOptions as o (o.value)}
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  class="menu__item{o.value === (currentBoloId ?? '') ? ' menu__item--active' : ''}"
                  onclick={() => {
                    close();
                    const next = boloPatch(currentBoloId, o.value);
                    if ('bolo_id' in next) $patchMutation.mutate(next);
                  }}>{o.label}</button
                >
              </li>
            {/each}
            {#if lensOn('books')}
              <li class="menu-separator" role="separator"></li>
              <li role="none">
                <a role="menuitem" class="menu__item" href={booksHref(perf!.project!.id, { boloId: currentBolo!.id })}
                  >{t('record.bolo_in_books', locale)}</a
                >
              </li>
            {/if}
          {/snippet}
        </Menu>
      {:else if lensOn('books')}
        <a class="lenshead__frag" href={booksHref(perf!.project.id, { boloId: currentBolo.id })}>{boloOf(currentBolo, locale, tradeFor(workspaceSlug))}</a>
      {:else}
        {boloOf(currentBolo, locale, tradeFor(workspaceSlug))}
      {/if}
      <ConceptHint concept="bolo" />
    </span>
  {/if}
{/snippet}

{#snippet boloMessage()}
  {t('perf.bolo_helper_short', locale)}
  {#if perf?.project && lensOn('books')}
    <!-- Otra pestaña: la edición a medio escribir no se pierde (Marco, 2026-10-10). -->
    <a href={booksHref(perf.project.id, { newBolo: true, here: booksHere })} target="_blank" rel="noopener"
      >{t('perf.bolo_create_link', locale)}</a
    >
  {/if}
{/snippet}

<!-- «Cambiar de sala…» (ADR-213): only what does not fit a row, the linked
     venue and the directory. The date, the room's name and the city change
     in place on the piece. -->
<Dialog bind:open={dialogOpen} title={t('pass.change_venue_title', locale)} size="m">
  <div class="perf__venue-link">
    <Select id="f-venue-entity" label={t('perf.linked_venue', locale)} bind:value={fVenueId}>
      <option value="">{t('perf.linked_venue_none', locale)}</option>
      {#each venues as vn (vn.id)}
        <option value={vn.id}>{vn.name}{vn.city ? ` — ${vn.city}` : ''}</option>
      {/each}
    </Select>
    <!-- An intent, not an act (ADR-139 p7): the venue is created and linked
         by «Save», with everything else, and «Cancel» leaves nothing behind. -->
    {#if !fVenueId}
      <Checkbox label={t('perf.save_as_venue', locale)} bind:checked={fSaveAsVenue} disabled={!fVenue.trim()} />
    {/if}
    <Button variant="secondary" size="s" disabled={!fVenueId} onclick={openVenueEdit}>
      {t('perf.edit_venue', locale)}
    </Button>
  </div>
  <p class="perf__dialog-hint">{t('perf.linked_venue_hint', locale)}</p>
  {#if perf?.workspace_id}
    <!-- Directorio global de salas: adopt a venue instead of typing it. -->
    <DirectoryPicker workspaceId={perf.workspace_id} {locale} onadopt={onDirectoryAdopt} />
    <p class="perf__dialog-hint">{t('directory.hint', locale)}</p>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (dialogOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={saveVenue} loading={$patchMutation.isPending || $promoteVenue.isPending}>{t('edit.save', locale)}</Button>
  {/snippet}
</Dialog>

<!-- «Equipo» (Task 201): hilo de equipo unificado estilo WhatsApp/Telegram. -->
{#if perf}
  <TeamChatSheet
    bind:open={talkOpen}
    performanceId={perf.id}
    {workspaceSlug}
    tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
    workspaceTz={workspaceTz ?? viewerTz}
    going={goingPeople}
    highlightMessageId={talkHighlight}
    info={teamWho}
    onshow={(section) => { talkOpen = false; void openTab(section); }}
    venue={venueChat}
    startTab={talkTab}
    {locale}
  />
{/if}

<!-- «Compartir» (ADR-222, ADR-230): los enlaces de la hoja de ruta y la vista
     previa por rol, sin salir del pase. Quien no puede editar sólo ve la vista
     previa (gestionar enlaces le daría 403). -->
{#if perf}
  <!-- keepsDraft: nothing here is a draft (links act at once, the role is a
       view), so a role picked must not raise the «discard?» guard. -->
  <Dialog
    keepsDraft
    bind:open={shareOpen}
    title={sharePreviewing && !canEdit ? t('pass.see_sheet', locale) : t('pass.share_title', locale)}
    size={sharePreviewing ? 'm' : 's'}
    onclose={() => ((shareView = false), (shareRole = 'full'))}
  >
    {#if shareOpen}
      {#if sharePreviewing}
        {#if canEdit}
          <p class="perf__share-back">
            <button type="button" class="link-arrow" data-testid="pass-share-links" onclick={() => (shareView = false)}>
              {t('pass.share_back', locale)}
            </button>
          </p>
        {/if}
        <RoadsheetPreview {workspaceSlug} {slug} {locale} bind:role={shareRole} />
      {:else}
        <p class="perf__share-hint">{t('pass.share_hint', locale)}</p>
        <RoadsheetShareList
          {workspaceSlug}
          {slug}
          {locale}
          context={[perf?.project?.name, title, perf && dayLabel(perf.performed_at, 'short'), startTime].filter(Boolean).join(' · ')}
        />
        <div class="perf__share-view">
          <span class="perf__share-view-label">{t('roadsheet.view_as', locale)}</span>
          <Segmented
            options={ROADSHEET_ROLES.map((r) => ({ value: r, label: shareRoleWord(r) }))}
            ariaLabel={t('roadsheet.preview_as', locale)}
            onchange={(r) => ((shareRole = r), (shareView = true))}
            optionTestid={(r) => `pass-share-role-${r}`}
          />
        </div>
      {/if}
    {/if}
  </Dialog>
{/if}

<!-- ADR-087 · § 36: el bolo del que cuelga, elegido desde «Falta» cuando no
     cuelga de ninguno (con uno, se cambia desde su dato en la cabecera). -->
<Dialog bind:open={boloDialogOpen} title={t('perf.bolo', locale)} size="s">
  {#if showBoloSelect}
    <Select label={t('perf.bolo', locale)} options={bolosOptions} bind:value={fBolo} message={boloMessage} />
  {:else if showBoloEmpty}
    <Select
      label={t('perf.bolo', locale)}
      options={[{ value: '', label: t('perf.bolo_empty', locale) }]}
      disabled
      message={boloMessage}
    />
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (boloDialogOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={saveBolo} loading={$patchMutation.isPending}>{t('edit.save', locale)}</Button>
  {/snippet}
</Dialog>

<VenueEditDialog bind:open={venueEditOpen} venue={editingVenue} workspaceId={perf?.workspace_id ?? ''} />

<Dialog bind:open={confirmCancelOpen} title={t('perf.cancel_title', locale)} size="s">
  <p>
    {t('perf.cancel_body', locale, {
      what: title,
      when: perf ? dayLabel(perf.performed_at, 'short') : '',
    })}
  </p>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (confirmCancelOpen = false)}>{t('perf.keep', locale)}</Button>
    <Button
      variant="secondary"
      tone="warn"
      onclick={() => {
        confirmCancelOpen = false;
        $patchMutation.mutate({ status: 'cancelled' });
      }}
      loading={$patchMutation.isPending}
    >
      {t('perf.cancel_confirm', locale)}
    </Button>
  {/snippet}
</Dialog>

<Dialog bind:open={confirmDeleteOpen} title={t('perf.delete_title', locale)} size="s">
  <p>
    {t('perf.delete_body', locale, {
      what: title,
      when: perf ? dayLabel(perf.performed_at, 'short') : '',
    })}
  </p>
  <p class="perf__dialog-hint">{t('perf.delete_no_undo', locale)}</p>
  <p class="perf__dialog-hint">{t('perf.delete_hint', locale)}</p>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (confirmDeleteOpen = false)}>{t('perf.keep', locale)}</Button>
    <Button variant="secondary" tone="warn" onclick={() => $deleteMutation.mutate()} loading={$deleteMutation.isPending}>
      {t('edit.delete', locale)}
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .perf {
      flex: 1;
      min-block-size: 0;
      gap: 0;
    }
    /* G5: the pocket's quiet word, under the crumbs. Never amber: without a
       network nothing is wrong, the page is what was kept. */
    .perf__pocket {
      margin: 0 0 var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .perf__pocket-back a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
    }
    .perf__pocket--miss {
      margin-block: var(--space-l);
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    .perf__bolo-fact {
      display: inline-flex;
      align-items: baseline;
    }


    .perf__dialog-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }


    /* Wraps: at phone width the select was squeezed to its caret by the
       two buttons beside it. */
    .perf__venue-link {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s) var(--space-m);
      margin-block-start: var(--space-s);
    }
    .perf__venue-link > :global(.field) {
      flex: 1 1 100%;
    }



    /* The place, changed in place on the piece. */
    .perf__place-fields {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-m);
    }
    .perf__place-field {
      display: grid;
      flex: 1 1 10rem;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .perf__place-field--short {
      flex: 0 1 4rem;
    }
    .perf__place-field :global(input) {
      font-size: var(--text-m);
      color: var(--surface-focus-ink);
    }
    .perf__place-linked {
      font-size: var(--text-m);
    }
    .perf__share-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
      margin-block-end: var(--space-s);
    }

    .perf__share-view {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin-block-start: var(--space-m);
    }

    .perf__share-view-label {
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
    }

    .perf__share-back {
      font-size: var(--text-xs);
    }

    .perf__share-back button {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: var(--text-muted);
      cursor: pointer;
    }

    .perf__place-acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }
    @media (pointer: coarse) {
      .perf__place-acts :global(.pass__btn) {
        min-block-size: var(--touch-target);
        min-inline-size: var(--touch-target);
      }
    }

    /* What hangs on a stop: a line of text and, when there is data, a verb. */
    /* The stop's verbs are words beside its datum (ADR-319), not boxes. */
    .perf__hang-acts {
      display: flex;
      gap: var(--space-s);
    }
    .perf__stop-show {
      font-family: var(--font-sans);
      font-size: var(--text-m);
      font-weight: 600;
      color: var(--heading-color);
    }
    .perf__stop-link {
      color: var(--text-muted);
    }
    /* A trip of another day, on the day's line: its arrow where the dot
       would be, its day in the hour's column. */
    .perf__stop-ico {
      position: absolute;
      inset-inline-start: -0.125rem;
      inset-block-start: 0.2rem;
      display: flex;
      color: var(--text-muted);
      background: var(--ground, var(--bg));
    }
    .perf__stop-suggest {
      appearance: none;
      display: grid;
      gap: var(--line-hairline);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .perf__stop-suggest .hours__w {
      color: var(--suggest-ink);
    }
    .perf__stop-suggest .hours__n {
      color: color-mix(in oklab, var(--suggest-ink) 72%, transparent);
    }
    .perf__stop-trip {
      color: var(--text-muted);
      text-decoration: none;
    }
    .perf__stop-trip strong {
      color: var(--heading-color);
      font-weight: 600;
    }
    @media (hover: hover) {
      .perf__stop-trip:hover {
        color: var(--heading-color);
      }
    }

    /* P3: the day's trips, one group each, above the running order. */
    .perf__trips {
      display: grid;
      gap: var(--space-s);
      margin-block-end: var(--space-m);
    }
    .perf__stops {
      display: grid;
      gap: var(--space-2xs);
      margin-block-end: var(--space-m);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__day {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-m);
    }
    .perf__bookend-btn {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      max-inline-size: 100%;
      color: var(--text-muted);
      appearance: none;
      padding: var(--space-2xs) 0;
      border: 0;
      background: none;
      font: inherit;
      cursor: pointer;
      transition: color var(--transition);
    }
    @media (hover: hover) {
      .perf__bookend-btn:hover:not(:disabled) {
        color: var(--heading-color);
      }
    }
    .perf__bookend-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .perf__bookend-ico {
      inline-size: 0.85rem;
      block-size: 0.85rem;
      flex: none;
    }

    .perf__actions, .perf__actions :global(.piece__acts) {
      display: flex;
      align-items: center;
      gap: var(--space-m);
      flex-wrap: wrap;
    }
    .perf__actions {
      min-inline-size: 0;
    }
    .perf__actions :global(.piece__acts) {
      flex: 1 1 auto;
      min-inline-size: 0;
      flex-wrap: nowrap;
    }
    .perf__actions :global(.piece__act) {
      align-items: center;
      text-align: start;
      color: var(--heading-color);
      font-size: var(--text-s);
      min-block-size: var(--piece-control);
    }
    .perf__actions :global(.piece__icon) {
      inline-size: 1.25em;
      block-size: 1.25em;
    }
    .perf__actions :global(.piece__act-sub) {
      color: var(--text-muted);
    }
    .perf__actions :global(.piece__chat) {
      min-inline-size: max(var(--touch-target), var(--control-size-s));
      min-block-size: max(var(--touch-target), var(--control-size-s));
      color: var(--heading-color);
      background: var(--bg-light);
      border: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__actions :global(.piece__chat--labeled) {
      gap: var(--space-xs);
      padding-inline: var(--space-s);
      border-radius: var(--radius-l);
      font-size: var(--text-s);
      font-weight: 500;
    }
    .perf__actions :global(.piece__chat-word) {
      line-height: 1;
    }
    .perf__share {
      margin-inline-start: auto;
      min-block-size: max(var(--piece-control), var(--touch-target));
      padding-inline: var(--space-m);
      white-space: normal;
    }
    .perf__share svg {
      flex: none;
      inline-size: 1em;
      block-size: 1em;
    }
    .perf :global(.ftabs) {
      justify-content: space-between;
    }
    .perf :global(.ro__label::first-letter) {
      text-transform: uppercase;
    }
    .perf :global(.hours__line),
    .perf :global(.ro__xline) {
      min-block-size: var(--control-size-m);
    }
    .perf :global(.ro__bookend--bottom) {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__room-content :global(.ficha-kv.prom),
    .perf :global(.ficha-kv.perf__bolo-head) {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-s);
    }
    .perf :global(.ficha-kv.perf__bolo-head .ficha-kv__val) {
      flex: 1 1 14rem;
      min-inline-size: 0;
    }
    .perf__room-content :global(.prom .ficha-kv__act),
    .perf :global(.ficha-kv.perf__bolo-head .ficha-kv__act) {
      margin-inline-start: auto;
    }
    .perf__travel-acts {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    .perf__team-empty {
      margin: 0;
      padding: 0 var(--space-m) var(--space-m);
    }
    .perf__attn, .perf__team-chat {
      border-radius: var(--radius-l);
      background: var(--bg-light);
      padding: var(--space-s) var(--space-m);
      font-size: var(--text-s);
      min-inline-size: 0;
    }
    .perf__attn, .perf__attn-head,
    .perf__attn-text, .perf__attn-chips {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    /* The room, a line hung on the show's stop that opens its details. */
    .perf__room {
      min-inline-size: 0;
      font-size: var(--text-s);
    }
    .perf__room summary {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      max-inline-size: 100%;
      cursor: pointer;
      list-style: none;
      color: var(--text-muted);
    }
    .perf__room summary::-webkit-details-marker {
      display: none;
    }
    .perf__room-title {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .perf__room-title strong {
      font-weight: 500;
      color: var(--text-color);
    }
    .perf__room-content .perf__sheet-sun {
      margin-block-start: var(--space-xs);
    }
    .perf__chevron {
      flex: none;
      inline-size: 1em;
      block-size: 1em;
      transition: rotate var(--transition);
    }
    .perf__room[open] .perf__chevron {
      rotate: 90deg;
    }
    .perf__room-content {
      display: grid;
      gap: var(--space-s);
      padding-block: var(--space-s) var(--space-xs);
    }
    .perf__attn {
      min-block-size: calc(var(--piece-control) + 2 * var(--space-s));
    }
    .perf__attn-text {
      padding-inline-start: var(--space-xs);
    }
    .perf__attn, .perf__attn-chips {
      flex-direction: row;
      flex-wrap: wrap;
      justify-content: space-between;
    }
    .perf__attn-dot {
      inline-size: 1em;
      block-size: 1em;
      border-radius: var(--radius-circle);
      border: var(--line) dotted var(--text-muted);
      flex: none;
    }
    .perf__attn-chip {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
    }
    @media (hover: hover) {
      .perf__attn-chip:hover {
        background: var(--bg-box-hover);
      }
    }
    @media (max-width: 47.999rem) {
      .perf :global(.hours__line) {
        min-block-size: var(--control-size-s);
      }
      .perf__actions {
        gap: var(--space-xs);
      }
      .perf__actions :global(.piece__acts) {
        gap: var(--space-s);
        justify-content: space-between;
      }
      .perf__actions :global(.piece__act) {
        flex: 1 1 0;
        min-inline-size: 0;
      }
      .perf__actions :global(.piece__act .piece__big-word) {
        max-inline-size: 100%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .perf__actions :global(.piece__chat--labeled) {
        padding-inline: var(--space-xs);
        gap: var(--space-2xs);
      }
      .perf__share {
        inline-size: 100%;
      }
    }

    /* Dossier Sereno (5++): unified white card for «Equipo de este bolo» + chat */
    .perf__team-card {
      min-inline-size: 0;
      padding: 0;
      gap: 0;
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
    }
    .perf__team-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
    }
    .perf__team-head:has(+ .perf__team-body) {
      padding-block-end: var(--space-xs);
    }
    /* The card's title in the cards' one voice (`.block-title--s`), like
       «Alojamiento» and «Dinero»: it was smaller than its own content. */
    .perf__team-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .perf__team-ico {
      inline-size: 1rem;
      block-size: 1rem;
      flex: none;
      color: var(--text-muted);
    }
    .perf__team-add {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      /* The secondary button's fill, which is mixed on the paper: `--bg` is
         the canvas, and on the sheet it was a hole in dark. */
      background: color-mix(in oklch, var(--text-color) 6%, var(--bg-ultra-light));
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .perf__team-add:hover {
        background: color-mix(in oklch, var(--text-color) 11%, var(--bg-ultra-light));
        border-color: var(--border-color-dark);
        color: var(--heading-color);
      }
    }
    .perf__team-body {
      min-inline-size: 0;
      padding: 0 var(--space-m) var(--space-s);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .perf__team-notes {
      display: flex;
      flex-direction: column;
    }
    /* Speech bubble with message lines on the dock (unmistakably messages, never a clipboard/note). */
    .piece__icon--chat {
      background: currentColor;
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4.2A1.7 1.7 0 0 1 4.2 2.5h7.6a1.7 1.7 0 0 1 1.7 1.7v5.6a1.7 1.7 0 0 1-1.7 1.7H6.6L3.4 14v-2.5H4.2a1.7 1.7 0 0 1-1.7-1.7V4.2Z'/%3E%3Cpath d='M5.5 6h5M5.5 8.5h3.2'/%3E%3C/svg%3E") center / contain no-repeat;
    }
    .perf__team-chat :global(.talk__row) {
      padding-block: 0;
    }
    /* ADR-344 § 8: in the chat's Info the team takes the panel's own margins. */
    :global(.group__info-section > .perf__team-head),
    :global(.group__info-section > .perf__team-body) {
      padding-inline: 0;
    }
    .perf__other-trips {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      list-style: none;
      margin: 0;
      padding: 0 var(--space-m);
      border-radius: var(--radius-l);
      background: var(--bg-light);
    }
    .perf__other-trip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-xs);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .perf__other-trip + .perf__other-trip {
      border-block-start: var(--divider-light);
    }
    /* «suggested» is a state of the row, not the end of its route: in the
       route's own voice it read «Chalon-sur-Saône suggested» (sweep of 18-12). */
    .perf__trip-tag {
      flex: none;
      padding-inline-start: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .perf__trip-link {
      display: grid;
      grid-template-columns: auto minmax(6em, auto) auto minmax(0, 1fr);
      align-items: center;
      gap: var(--space-xs);
      flex: 1 1 18rem;
      min-inline-size: 0;
      min-block-size: var(--touch-target);
      padding-block: var(--space-xs);
      overflow-wrap: anywhere;
      color: inherit;
      text-decoration: none;
    }
    .perf__trip-link strong {
      color: var(--heading-color);
      font-weight: 600;
    }
    .perf__trip-link span {
      text-align: end;
    }
    @media (hover: hover) {
      .perf__trip-link:hover {
        color: var(--heading-color);
      }
    }
    @media (max-width: 47.999rem) {
      .perf__trip-link {
        grid-template-columns: auto minmax(0, 1fr) auto;
        row-gap: 0;
        /* Narrow enough to keep the row's tag beside it on a phone. */
        flex-basis: 12rem;
      }
      .perf__trip-link span:not(:empty) {
        grid-column: 2 / -1;
        text-align: start;
        font-size: var(--text-xs);
      }
      .perf :global(.cstrip__text) {
        white-space: normal;
      }
    }

    .perf__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }

    /* THE TABS (ADR-349, block 4): directly below the clean hero header. */
    .perf__tabs {
      display: grid;
      gap: var(--space-m);
      min-inline-size: 0;
      margin-block-start: 0;
    }
    .perf__panel {
      display: grid;
      gap: var(--space-m);
      min-inline-size: 0;
      padding-block-end: var(--space-l);
    }
    .perf__panel[hidden] {
      display: none;
    }
    .perf__block {
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    /* Calm production card for grouped Admin & Travel sections. */
    .perf__card {
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
      padding: var(--space-m);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
    }
    .perf__card-rows {
      display: grid;
      gap: 0;
      min-inline-size: 0;
    }
    .perf__card-rows :global(.ficha-kv) {
      align-items: center;
      padding-block: var(--space-s);
    }
    /* `:first-child` / `:last-child` go inside `:global()`: a bare one is
       scoped to this component, and the first child here is another
       component's root (the expenses), so the card kept a rule under its
       title and a row's padding at its foot (sweep of 18-12). */
    :global(.ficha) .perf__card-rows > :global(:first-child) :global(.ficha-kv:first-child),
    :global(.ficha) .perf__card-rows > :global(.ficha-kv:first-child),
    :global(.ficha) .perf__card-rows :global(.papers__group:first-child > .ficha-kv:first-child) {
      border-block-start: 0;
      padding-block-start: 0;
    }
    .perf__card-rows > :global(:last-child) :global(.ficha-kv:last-child),
    .perf__card-rows > :global(.ficha-kv:last-child) {
      padding-block-end: 0;
    }
    .perf__note-box {
      padding: var(--space-s) var(--space-m);
      border-radius: var(--radius-m);
      background: var(--bg-light);
      min-inline-size: 0;
    }
    .perf__stay-row {
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .perf__stay-row--empty {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-m);
    }
    .perf__stay-row > .block-title {
      margin: 0;
    }
    /* The same button as «Find where to eat» in the card under it: its
       measures and its fill. On `--bg-box` it was shorter, and in dark a
       hole in the sheet beside a raised sibling (sweep of 18-12). */
    .perf__stay-card :global(.stay__add) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: 0;
      padding: var(--btn-padding-block) var(--btn-padding-inline);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: color-mix(in oklch, var(--text-color) 6%, var(--bg-ultra-light));
      color: var(--text-color);
      font-size: var(--text-s);
      font-weight: var(--btn-font-weight);
      line-height: var(--btn-line-height);
    }
    @media (hover: hover) {
      .perf__stay-card :global(.stay__add:hover) {
        background: color-mix(in oklch, var(--text-color) 11%, var(--bg-ultra-light));
        border-color: var(--border-color-dark);
        color: var(--heading-color);
      }
    }
    .perf__add-card {
      appearance: none;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: var(--space-xs);
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--radius-l);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .perf__add-card:hover {
        background: var(--bg-light);
        color: var(--heading-color);
        border-color: var(--border-color-hover);
      }
    }
    .perf__block-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-m);
    }
    .perf__block-bar > .block-title {
      margin: 0;
    }
    .perf__empty {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* The record's acts, as buttons you recognise (never grey loose links). */
    .perf__admin-acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
      padding-block-start: var(--space-s);
    }
    .perf__admin-acts > button,
    .perf__block-bar > button,
    .perf__block-bar > a {
      min-block-size: var(--control-size-s);
    }
    .perf__dates {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
    }
    .perf__dates li {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs) var(--space-s);
      align-items: baseline;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__dates li:first-child {
      padding-block-start: 0;
    }
    .perf__dates li:last-child {
      border-block-end: 0;
      padding-block-end: 0;
    }

    .perf__date-kind {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-muted);
      padding: var(--space-2xs) var(--space-xs);
      border-radius: var(--radius-s);
      background: var(--bg-light);
    }

    .perf__date-title {
      font-size: var(--text-s);
      color: var(--heading-color);
      font-weight: 500;
    }

    .perf__date-when {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      min-inline-size: 5.5rem;
    }


  }
  @layer components {
    .perf__outdoor {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }

    .perf__outdoor-hint {
      margin-inline-start: auto;
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    /* 217 in the sheet: the switch and the sun stand apart from the card above. */
    .perf__sheet-sun {
      display: grid;
      gap: var(--space-l);
      margin-block-start: var(--space-l);
    }
  }
</style>
