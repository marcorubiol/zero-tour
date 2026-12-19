<script lang="ts">
  /**
   * Conversations lens (ADR-044; with the shape of a messaging app since
   * ADR-176). Two views in the header, by the verb: Conversaciones (what goes
   * and comes back) and Envíos (`?view=envios`, what goes out to many:
   * MailoutsView, with the Difusión season on top and the audience lists
   * beside; the old Público chip, `?etiqueta=audience`, redirects there).
   *
   * Conversaciones is a list of chats: one row per conversation or bolo
   * thread (ChatRow), with who, the last word, when, how many unread and
   * whose turn. Beside search, one menu switches stages and quick views
   * (Todo, Te toca, Se enfría, En opción, Equipo). Their links filter the
   * same list without changing the screen (`?turno=nuestro`,
   * `?temp=fria`, `?etiqueta=team`). «Filtrar ▾» holds the tag, the relation,
   * the line, the temperature, a mailout and the order, all in the URL. The
   * order by default is «lo que pide». Equipo reads the thread feed. The
   * commercial views read the filtered list, including «En opción», which
   * combines the open options from Bolo with active talks.
   *
   * On a wide screen two panes: the list and the open conversation beside it
   * (`?abierta=<space>/<id>`, its record as the vistazo draws it; a bolo's
   * thread as a group, `?grupo=<space>/<performance>[/<facet>]`). Narrower,
   * a row opens the conversation's page: on a phone, the list is the whole
   * screen and the conversation opens over it. No swiping rows (decided).
   *
   * Selection («Seleccionar» in the header): checkboxes over the filtered
   * list and a bar with what is done ten at a time (No esta vez, Etiquetar,
   * Mover a la línea, Siguiente paso, No pide respuesta) through
   * `POST /api/conversations/bulk`, with «Deshacer». With the Difusión tag,
   * also «Escribir a N» (a mailout draft, one project) and «Invitar a N» (an
   * invitation draft, one space). `?invitacion=<id>` opens the selection to
   * add professionals to that draft; `?seleccionar=1` opens it plain («Nuevo
   * envío › Difusión»). «Añadir conversación» (ADR-051) is the shell's dialog,
   * born with the tag filter. The tag never decides who sees what.
   */

  import { TWO_PANES_QUERY } from '$lib/breakpoints';
  import { docTitle } from '$lib/doc-title';
  import { answerCount } from '$lib/ours-to-answer';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { afterNavigate, goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import { chatProject, type ProjectMark } from '$lib/components/ChatRow.svelte';
  import ConversationTable from '$lib/components/ConversationTable.svelte';
  import MailoutsView from '$lib/components/MailoutsView.svelte';
  import { rememberConversationsList } from '$lib/conversations-return.svelte';
  import { parseMailoutType } from '$lib/mailout-list';
  import type { MailoutDetail } from '$lib/mailout';
  import Chip from '$lib/components/Chip.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import { tick, untrack } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { STAGES, STAGE_SLUG, defaultStage, type Stage } from '$lib/conversation-stage';
  import { conversationOverviewQueryOptions } from '$lib/conversation-list-query';
  import { ZONE_NAMES } from '$lib/zones';
  import { MAILOUT_PICKS, NO_LINE, ORG_CLASSES, ZONA_MAX, parseListFilter, stageFigures, type MailoutPick, type OverviewResponse } from '$lib/conversation-overview';
  import type { ConversationFeedView, FeedConversationView, FeedThreadRow } from '$lib/conversation-feed';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { DEFAULT_ORDER, ORDERS, parseOrden, type Orden } from '$lib/conversation-order';
  import { dayMonth } from '$lib/datetime';
  import ConversationFeed from '$lib/components/ConversationFeed.svelte';
  import TeamRoomsList from '$lib/components/TeamRoomsList.svelte';
  import type { WorkspaceRoom } from '$lib/threads';
  import { conversationFeedQueryOptions } from '$lib/conversation-feed-query';
  import WhatsAppImportDialog from '$lib/components/WhatsAppImportDialog.svelte';
  import ChatDoneLine from '$lib/components/ChatDoneLine.svelte';
  import FirstVisitCard from '$lib/components/FirstVisitCard.svelte';
  import Input from '$lib/components/Input.svelte';
  import Select from '$lib/components/Select.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import NextActionDialog from '$lib/components/NextActionDialog.svelte';
  import NotNowDialog from '$lib/components/NotNowDialog.svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import { refreshAfterWrite } from '$lib/query-refresh';
  import {
    MATCHING_MAX,
    bulkBodies,
    bulkDoneTitle,
    bulkFailedLine,
    restoreBodies,
    runBulk,
    type BulkArgs,
    type BulkRequest,
    type BulkResult,
  } from '$lib/conversation-bulk';
  import type { ConversationItem } from '$lib/conversation';
  import { ASKED_KINDS } from '$lib/organization-record';
  import { RELATIONS, relationLabel, type Relation } from '$lib/conversation-relation';
  import { appLocale, t } from '$lib/i18n';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import {
    ALL,
    TEAM,
    addTagKey,
    canBulkSend,
    isAudienceLink,
    lensChip,
    lensChips,
    scopeTags,
    tagLabel,
  } from '$lib/conversation-tags';
  import { conversationTagsQueryOptions } from '$lib/conversation-tags-query';
  import { usePins } from '$lib/stores/pins.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { shows } from '$lib/calm';
  import CalmLine from '$lib/components/CalmLine.svelte';
  import {
    buildLineIndex,
    buildProjectIndex,
    resolveScope,
    inScope,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import {
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
  } from '$lib/nav-queries';

  const pins = usePins();
  // Calm (ADR-139 § 5): «Te toca» and «Añadir conversación»; the rest of the
  // overview, the list and the threads fold into one line that leaves calm.
  // Without commercial read access, Equipo remains available in calm.
  const calm = useCalm();
  const locale = appLocale();

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  // ADR-124: without `read` in any project the lens says so; without `edit`
  // it offers no add, select or import, and never asks for the directory (the
  // autocomplete of «Añadir», which RLS no longer gives without Converses).
  // Only an explicit «no» hides: while pending or on failure it shows.
  const accessQuery = createQuery(conversationAccessQueryOptions());
  let noAccess = $derived($accessQuery.data?.read === false);
  let canEdit = $derived($accessQuery.data?.edit !== false);


  /** The chip travels in the URL, so a link says which one it shows. Without
   *  Converses there is no conversation to show: the lens is Equipo (ADR-134 § 4). */
  let chip = $derived(lensChip(page.url.searchParams, !noAccess));

  // A record opened from here goes back to the list as it was left (chip, view, filters).
  $effect(() => rememberConversationsList(page.url));

  // ── The two views (ADR-176): in the URL, so a link says which one it shows ──
  let envios = $derived(page.url.searchParams.get('view') === 'envios');
  // The audience left Conversaciones (C9, ADR-269): its lists and invitations
  // live in their show's record («Público»). An old link (the Público chip,
  // Envíos › Invitaciones) lands there: the show of the scope, or the first.
  let audienceLink = $derived(
    isAudienceLink(page.url.searchParams) || (page.url.searchParams.get('view') === 'envios' && parseMailoutType(page.url.searchParams.get('tipo')) === 'invitaciones'),
  );
  let audienceHome = $derived.by(() => {
    // A show of the scope; else one of the spaces on screen (never another space's).
    const p = scope.projects[0] ?? projectIndex.find((x) => scopeWorkspaceIds.includes(x.workspaceId));
    const ws = p ? workspaceSlugById.get(p.workspaceId) : null;
    const slug = p ? ($projectsQuery.data?.items ?? []).find((x) => x.id === p.id)?.slug : null;
    return ws && slug ? `/app/${ws}/project/${slug}#publico` : null;
  });
  $effect(() => {
    if (!audienceLink || $projectsQuery.isPending || $workspacesQuery.isPending) return;
    const to = audienceHome ?? viewHref('envios');
    untrack(() => void goto(to, { replaceState: true, noScroll: true }));
  });
  /** A view's link: the scope stays, the other view's filters go. */
  function viewHref(view: 'conversations' | 'envios'): string {
    const scopeParam = page.url.searchParams.get('scope');
    const next = new URLSearchParams();
    if (scopeParam) next.set('scope', scopeParam);
    if (view === 'envios') next.set('view', 'envios');
    const qs = next.toString();
    return `/app/conversations${qs ? `?${qs}` : ''}`;
  }
  /** A link into Conversaciones with these filters, from Envíos (the season, a mailout's replies). */
  function conversationsHref(qs: string): string {
    const base = viewHref('conversations');
    return `${base}${base.includes('?') ? '&' : '?'}${qs}`;
  }
  // The vocabulary is names, not data; it is asked only by who reads conversations.
  const tagsQuery = createQuery(ownedStore(() => conversationTagsQueryOptions($accessQuery.data?.read !== false)));

  let workspaces = $derived<NavWorkspace[]>($workspacesQuery.data?.items ?? []);
  let workspaceSlugById = $derived(new Map(workspaces.map((w) => [w.id, w.slug])));
  let projectNameById = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, p.name ?? p.slug])),
  );
  let projectMarkById = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, chatProject(p)])),
  );
  const projectMark: ProjectMark = (id, fallback) =>
    projectMarkById.get(id) ?? (fallback ? chatProject(fallback) : null);

  function personHref(item: ConversationItem): string | null {
    const workspaceSlug = workspaceSlugById.get(item.workspace_id);
    return workspaceSlug && item.person?.slug
      ? `/app/${workspaceSlug}/person/${item.person.slug}`
      : null;
  }

  /** ADR-102: the file of a conversation, also one without a person. */
  function conversationHref(item: ConversationItem): string | null {
    const workspaceSlug = workspaceSlugById.get(item.workspace_id);
    // What is new is only the team's: the conversation opens on its team thread.
    const team = (item.thread_unread ?? 0) > 0 && (item.event_unread ?? 0) === 0 ? '#team' : '';
    if (!workspaceSlug) return null;
    return `/app/${workspaceSlug}/conversation/${item.id}${team}`;
  }

  // ── Pins → scope (Adaptive Digest) ────────────────────────────────────
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, workspaces, lineIndex, projectIndex));
  // The chips speak for the spaces on screen: the pinned ones, or all (as `workspacesOnScreen`).
  let scopeWorkspaceIds = $derived(
    scope.isEmpty
      ? workspaces.map((w) => w.id)
      : [...new Set([...scope.workspaceIds, ...scope.projects.map((p) => p.workspaceId), ...scope.lines.map((l) => l.workspaceId)])],
  );
  let tagNames = $derived($tagsQuery.data ? scopeTags($tagsQuery.data, scopeWorkspaceIds) : []);
  // The tag filter (ADR-176): a tag is a filter of the list, in «Filtrar ▾»; `team` is the Equipo chip.
  let tagFilter = $derived(chip === ALL || chip === TEAM ? null : chip);
  let tagOptions = $derived([
    { value: 'any', label: t('conversations.tag_all', locale) },
    ...lensChips(true, tagNames, locale)
      .filter((c) => c.chip !== ALL && c.chip !== TEAM)
      .map((c) => ({ value: c.chip, label: c.label })),
  ]);
  function setTag(next: string) {
    setParams({ etiqueta: next === 'any' ? null : next, envio: null, r: null });
  }
  // Project pins scope directly; a line pin scopes conversations through its
  // project. The endpoint filters by project_ids ∪ workspace_ids.
  let filterIds = $derived({
    projectIds: scope.projectIds,
    workspaceIds: scope.workspaceIds,
  });
  // Hold the feed while project/line pins exist but their caches haven't
  // resolved them yet (avoids flashing the unscoped everything-view).
  let scopeUnresolved = $derived(
    (pins.lineIds().length > 0 && scope.lines.length !== pins.lineIds().length) ||
      (pins.projectIds().length > 0 && scope.projects.length !== pins.projectIds().length),
  );

  // Debounced search — the raw input updates instantly, the query key
  // only after the pause.
  // Selection mode (below): declared first, the common list gives way to it.
  let picking = $state(false);
  let qRaw = $state('');
  // `?q=` lleva una búsqueda hecha en otro sitio: una organización del ⌘K con
  // varias conversaciones (o ninguna) abre la lente buscando su nombre.
  // Derived first: the effect runs when `?q=` changes, not on every navigation
  // (opening a row beside rewrites the URL, and must not overwrite what is typed).
  let qFromUrl = $derived(page.url.searchParams.get('q'));
  $effect(() => {
    const fromUrl = qFromUrl;
    if (fromUrl !== null) untrack(() => (qRaw = fromUrl));
  });
  let q = $state('');
  $effect(() => {
    const next = qRaw;
    const timer = setTimeout(() => {
      q = next.trim();
    }, 300);
    return () => clearTimeout(timer);
  });

  // The relation travels in the URL (`?relacion=`, ADR-138; it was the status,
  // `?estado=`, ADR-126 § 4): a block's link carries only its own filter, so
  // following one clears the relation and the list counts what the block
  // counts; a season segment carries both. Derived, like the blocks.
  let listFilter = $derived(parseListFilter(page.url.searchParams));

  /** A filter of the list's row (plan de la lista § 5): one URL param; its «any» clears it. */
  function setParams(next: Record<string, string | null>) {
    const params = new URLSearchParams(page.url.searchParams);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    const qs = params.toString();
    void goto(`${page.url.pathname}${qs ? `?${qs}` : ''}`, { noScroll: true, keepFocus: true, replaceState: true });
  }
  function setRelation(next: string) {
    setParams({ relacion: next === 'any' ? null : next });
  }

  // The order (plan § 4): in the URL, never remembered by the browser (ADR-120 § 2).
  let orden = $derived<Orden>(parseOrden(page.url.searchParams.get('orden')));
  function setOrden(next: string) {
    setParams({ orden: next === DEFAULT_ORDER ? null : next });
  }
  const ORDER_WORD: Record<Orden, string> = {
    pide: 'conversations.order_pide',
    movimiento: 'conversations.order_movimiento',
    paso: 'conversations.order_paso',
    nombre: 'conversations.order_nombre',
    ciudad: 'chat.order_city',
  };
  let orderOptions = ORDERS.map((o) => ({ value: o, label: t(ORDER_WORD[o], locale) }));

  // Zona y Tipo (ADR-177): a city, and a kind of organization or «por libre».
  // The city is typed (a list of every city of the scope does not exist yet)
  // and applies on change; the type is a select of the kinds, never «other».
  let zonaDraft = $state('');
  $effect(() => {
    zonaDraft = listFilter.zona ?? '';
  });
  function setZona(next: string) {
    const v = next.trim();
    if (v !== (listFilter.zona ?? '')) setParams({ zona: v || null });
  }
  let claseOptions = $derived([
    { value: 'any', label: t('chat.any', locale) },
    ...ORG_CLASSES.map((c) => ({ value: c, label: c === 'solo' ? t('chat.solo', locale) : t(`organization.kind_${c}`, locale) })),
  ]);
  function setClase(next: string) {
    setParams({ clase: next === 'any' ? null : next });
  }

  // The line (plan § 5): alone now, not only with the season.
  let lineFilter = $derived(listFilter.linea ?? 'any');
  function setLine(next: string) {
    setParams({ linea: next === 'any' ? null : next });
  }

  // The mailout batch (plan § 5): one of the scope's last ten, and who of it.
  let mailoutFilter = $derived(listFilter.envio ?? 'none');
  let mailoutPick = $derived<MailoutPick>(listFilter.r ?? 'todos');
  function setMailout(next: string) {
    setParams(next === 'none' ? { envio: null, r: null } : { envio: next, r: null });
  }
  function setMailoutPick(next: string) {
    setParams({ r: next === 'todos' ? null : next });
  }
  const PICK_WORD: Record<MailoutPick, string> = {
    todos: 'conversations.mailout_pick_all',
    respuestas: 'conversations.mailout_pick_replied',
    'sin-respuesta': 'conversations.mailout_pick_silent',
    rebotes: 'conversations.mailout_pick_bounced',
  };
  let mailoutPickOptions = MAILOUT_PICKS.map((p) => ({ value: p, label: t(PICK_WORD[p], locale) }));

  // ── Dashboard filters (ADR-117): in the URL, so a block's link is the filter ──
  let lineIds = $derived(scope.lines.map((l) => l.id));

  function lineLabel(linea: string): string {
    if (linea === NO_LINE) return t('overview.no_line', locale);
    return lineIndex.find((l) => l.id === linea)?.name ?? t('overview.unnamed_line', locale);
  }
  /** The lines of the scope, for the Línea filter and the rows' meta. */
  let scopeLines = $derived(lineIndex.filter((l) => inScope(scope, { workspaceId: l.workspaceId, projectId: l.projectId, lineId: l.id })));
  let lineOptions = $derived([
    { value: 'any', label: t('conversations.all_lines', locale) },
    ...scopeLines.map((l) => ({ value: l.id, label: l.name })),
    { value: NO_LINE, label: t('overview.no_line', locale) },
  ]);
  let scopeProjects = $derived(projectIndex.filter((p) => inScope(scope, { workspaceId: p.workspaceId, projectId: p.id })));
  let lineNameById = $derived(new Map(lineIndex.map((l) => [l.id, l.name])));

  const mailoutsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['mailout-options', filterIds.projectIds, filterIds.workspaceIds] as const,
      enabled: !scopeUnresolved && !noAccess && canBulkSend(chip),
      queryFn: ({ signal }: { signal: AbortSignal }) => {
        const p = new URLSearchParams();
        if (filterIds.projectIds.length > 0) p.set('project_ids', filterIds.projectIds.join(','));
        if (filterIds.workspaceIds.length > 0) p.set('workspace_ids', filterIds.workspaceIds.join(','));
        return fetchJSON<{ items: { id: string; subject: string | null; queued_at: string | null }[] }>(`/api/mailout?${p}`, signal);
      },
    })),
  );
  let mailoutOptions = $derived([
    { value: 'none', label: t('conversations.no_mailout', locale) },
    ...($mailoutsQuery.data?.items ?? []).map((m) => ({
      value: m.id,
      label: [m.queued_at ? dayMonth(m.queued_at) : null, m.subject || t('overview.no_subject', locale)].filter(Boolean).join(' · '),
    })),
    // A mailout from the panel's link that is not among the ten still names itself.
    ...(listFilter.envio && !($mailoutsQuery.data?.items ?? []).some((m) => m.id === listFilter.envio)
      ? [{ value: listFilter.envio, label: t('chat.this_mailout', locale) }]
      : []),
  ]);

  const TEMP_CHIP: Record<string, string> = {
    caliente: 'overview.hot',
    fria: 'overview.cold',
    ronda: 'overview.cold_round_chip',
    parada: 'overview.cold_stalled_chip',
    'sin-fecha': 'overview.undated_chip',
  };
  /** The chip names the block filter the list wears; a season segment, with its relation. */
  function chipLabel(f: typeof listFilter): string | null {
    if (f.temporada && (f.relacion || f.linea)) {
      return [
        f.relacion ? relationLabel(f.relacion, locale) : null,
        f.linea ? lineLabel(f.linea) : null,
        t('overview.this_season', locale).toLowerCase(),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    // The temperature is a filter of the sheet (its own chip below); te toca and se enfría, chips of the list.
    if (f.turno === 'suyo') return t('overview.turn_theirs_cap', locale);
    return f.temporada ? t('overview.this_season', locale) : null;
  }
  let filterChip = $derived(chipLabel(listFilter));

  // ── The season in stages (ADR-261, replacing the chips of ADR-176 § 4):
  //    Por escribir · Esperando · Hablando · Bolo · No esta vez, each with its
  //    figure, and a dot where something is ours to do. A conversation is in
  //    one stage. `?etapa=` says which; without it the lens opens Hablando
  //    (`defaultStage`). A search, and the links of Hoy and Envíos (`?turno=`,
  //    `?temp=`, `?envio=`, a season segment), cut across the stages: no tab
  //    is on and each row names its stage. Equipo (the bolos' threads, ADR-142)
  //    is a quiet tab apart: they are not salas. ──
  type ListChip = 'stage' | 'equipo';
  let listChip = $derived<ListChip>(chip === TEAM ? 'equipo' : 'stage');
  const teamView = $derived(!envios && listChip === 'equipo');
  const pageTitle = $derived(t(teamView ? 'conversations.view_team' : 'lens.conversations', locale));
  // The season (and a line of it) is a set the tabs can split: a tab taken
  // from «Ver las 54» stays in those 54, and its figure says so (`stageFigures`).
  let inSeasonTabs = $derived(Boolean(listFilter.temporada && !listFilter.relacion));
  const quickFilters = [
    { key: 'todo', label: 'scope.all' },
    { key: 'nuestro', label: 'stage.due' },
    { key: 'fria', label: 'chat.chip_cold' },
    { key: 'opcion', label: 'chat.chip_option' },
  ] as const;
  type QuickFilter = (typeof quickFilters)[number]['key'];
  const quick = $derived(listChip === 'equipo' ? null
    : listFilter.turno === 'nuestro' ? 'nuestro'
    : listFilter.temp === 'fria' ? 'fria'
    : page.url.searchParams.get('filtro'));
  const optionsOnly = $derived(quick === 'opcion');
  function quickHref(key: QuickFilter) {
    const params = new URLSearchParams(page.url.searchParams);
    for (const k of ['turno', 'temp', 'etapa', 'filtro']) params.delete(k);
    if (params.get('etiqueta') === TEAM) params.delete('etiqueta');
    if (key === 'nuestro') params.set('turno', key);
    else if (key === 'fria') params.set('temp', key);
    else params.set('filtro', key);
    return `/app/conversations?${params}`;
  }
  let acrossStages = $derived(
    quick === 'todo' || optionsOnly || q !== '' ||
      Boolean(listFilter.turno || listFilter.temp || listFilter.envio || listFilter.relacion) ||
      Boolean(listFilter.temporada && !listFilter.etapa),
  );
  /** A tab's link: the scope, the tag, the area, the type and the order stay, and the season with its line; the rest goes. */
  function stageHref(st: Stage | 'equipo'): string {
    const params = new URLSearchParams(page.url.searchParams);
    const keep = st !== 'equipo' && inSeasonTabs ? ['temporada', 'linea'] : [];
    for (const k of ['turno', 'temp', 'filtro', 'view', 'tipo', 'relacion', 'temporada', 'linea', 'envio', 'r', 'q', 'etapa']) {
      if (!keep.includes(k)) params.delete(k);
    }
    if (st === 'equipo') {
      for (const k of ['orden', 'zona', 'clase']) params.delete(k);
      params.set('etiqueta', TEAM);
    } else {
      if (params.get('etiqueta') === TEAM) params.delete('etiqueta');
      params.set('etapa', STAGE_SLUG[st]);
    }
    const qs = params.toString();
    return `/app/conversations${qs ? `?${qs}` : ''}`;
  }

  // The figures: the panel's read (one request, ADR-117) with the tag filter;
  // the team's, what is new in the bolos' threads (the Equipo tab's list).
  const countsQuery = createQuery(
    ownedStore(() => ({
      ...conversationOverviewQueryOptions(filterIds, lineIds, tagFilter),
      enabled: !scopeUnresolved && !noAccess,
      placeholderData: (prev: OverviewResponse | undefined) => prev,
    })),
  );
  const teamQuery = createQuery(
    ownedStore(() => ({
      ...conversationFeedQueryOptions(filterIds, { tag: TEAM }),
      enabled: !scopeUnresolved,
    })),
  );
  // The panel's read knows no area or type (ADR-177): with either on, its
  // figures would not be the list's, so the tabs go without a figure.
  let placed = $derived(Boolean(listFilter.zona || listFilter.clase));
  let stageCounts = $derived($countsQuery.data?.stages ?? null);
  /** Each tab's figure: the list's under the filter on (`stageFigures`), or none; never one from a wider set. */
  let tabFigures = $derived($countsQuery.data && !q ? stageFigures($countsQuery.data, listFilter) : null);
  /** The stage on screen: the one asked, else Hablando (or the first with something); none across stages. */
  let activeStage = $derived<Stage | null>(
    listChip === 'equipo' || acrossStages ? null : (listFilter.etapa ?? defaultStage(stageCounts)),
  );
  let teamNew = $derived(
    $teamQuery.data ? $teamQuery.data.items.filter((r) => r.kind === 'thread' && r.anchor_kind !== 'conversation' && r.unread_count > 0).length : null,
  );
  /** «No esta vez» is folded: a tab only when it holds something, or is on. */
  let shownStages = $derived(
    noAccess ? [] : STAGES.filter((st) => st !== 'not_now' || activeStage === 'not_now' || (stageCounts?.not_now.count ?? 0) > 0),
  );

  const inboxView = $derived(
    listChip === 'equipo' ? t('conversations.view_team', locale)
      : activeStage ? t(`stage.${activeStage}`, locale)
      : t(quickFilters.find((f) => f.key === quick)?.label ?? 'scope.all', locale),
  );
  /** The feed handles team threads and the union of two stages for options. */
  let mixed = $derived(listChip === 'equipo' || optionsOnly);
  let optionFeed = $state<ReturnType<typeof ConversationFeed>>();

  // ── Two panes on a wide screen (ADR-176; the vistazo of ADR-139 p1 fixed
  //    in this lens): the list on the left, the open conversation beside it
  //    (`?abierta=<space>/<id>`). Narrower, a row's link opens its page. ──
  let wide = $state(false);
  $effect(() => {
    const mq = matchMedia(TWO_PANES_QUERY);
    wide = mq.matches;
    const on = () => (wide = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  let openRaw = $derived(page.url.searchParams.get('abierta'));
  let opened = $derived.by(() => {
    const [ws, id] = (openRaw ?? '').split('/');
    return ws && id ? { ws, id } : null;
  });
  const conversationRecord = lazy(() => import('$lib/components/record/ConversationRecord.svelte'));
  $effect(() => {
    if (wide && shown) void conversationRecord.load();
  });
  // The pane is a region the keyboard can reach and leave (ADR-176): opened
  // with Enter, the focus goes into it; Esc or «Cerrar» close it and give the
  // focus back to the row it came from.
  let paneEl = $state<HTMLElement>();
  let openedFrom: HTMLElement | null = null;
  async function afterOpen(event: MouseEvent) {
    openedFrom = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    // `detail` is 0 for a click the keyboard made (Enter on the link).
    if (event.detail === 0) {
      await tick();
      paneEl?.focus({ preventScroll: true });
    }
  }
  function closePane() {
    setParams({ abierta: null, grupo: null, sala: null });
    const back = openedFrom;
    openedFrom = null;
    void tick().then(() => back?.focus({ preventScroll: true }));
  }
  function openBeside(workspaceId: string, id: string, event: MouseEvent) {
    const ws = workspaceSlugById.get(workspaceId);
    if (!wide || !ws || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    setParams({ abierta: `${ws}/${id}`, grupo: null, sala: null });
    void afterOpen(event);
  }
  // A bolo's thread opens as a group (BoloGroup, the record lane's): beside on a wide screen.
  let groupRaw = $derived(page.url.searchParams.get('grupo'));
  let group = $derived.by(() => {
    const [ws, performanceId, facetId] = (groupRaw ?? '').split('/');
    return ws && performanceId ? { ws, performanceId, facetId: facetId || null } : null;
  });
  const boloGroup = lazy(() => import('$lib/components/BoloGroup.svelte'));
  $effect(() => {
    if (wide && group) void boloGroup.load();
  });
  // ADR-351 (P3): team room (`workspace`, `circle` or `project`) opens via `?sala=<kind>/<id>`.
  let roomRaw = $derived(page.url.searchParams.get('sala'));
  let activeRoom = $derived.by(() => {
    const [kind, id] = (roomRaw ?? '').split('/');
    if ((kind === 'workspace' || kind === 'circle' || kind === 'project') && id) {
      return { kind, id } as { kind: 'workspace' | 'circle' | 'project'; id: string };
    }
    return null;
  });
  const roomGroup = lazy(() => import('$lib/components/RoomGroup.svelte'));
  $effect(() => {
    if (activeRoom) void roomGroup.load();
  });
  function openRoom(room: WorkspaceRoom) {
    setParams({ sala: `${room.anchor_kind}/${room.anchor_id}`, abierta: null, grupo: null });
    void tick().then(() => paneEl?.focus({ preventScroll: true }));
  }
  function openThread(th: FeedThreadRow, event: MouseEvent) {
    const ws = workspaceSlugById.get(th.workspace_id);
    const performanceId = th.bolo?.performance_id;
    if (!wide || !ws || !performanceId || th.anchor_kind !== 'bolo') return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    setParams({ grupo: [ws, performanceId, th.facet_id].filter(Boolean).join('/'), abierta: null, sala: null });
    void afterOpen(event);
  }
  const openFeedRow = (c: FeedConversationView, e: MouseEvent) => openBeside(c.workspace_id, c.id, e);
  const openTableRow = (c: ConversationItem, e: MouseEvent) => openBeside(c.workspace_id, c.id, e);

  // The pane at rest (diseño 2026-11-05): how many wait on us and the one that
  // waits longest (`longestDue`). Nothing opens by itself (ADR-261): entering
  // opened a closed deal before, and what is first is the list.
  // The figure is the one Hoy and the Planner's margin say (S12): `answerCount`
  // of every row that is ours, uncut; `due.count` for a cache from before `ours`.
  let dueCount = $derived(
    placed || !$countsQuery.data
      ? null
      : $countsQuery.data.due.ours
        ? answerCount($countsQuery.data.due.ours).total
        : $countsQuery.data.due.count,
  );
  let oldestDue = $derived($countsQuery.data ? ($countsQuery.data.due.longest ?? $countsQuery.data.due.rows[0] ?? null) : null);
  /** What the pane shows: the one opened by hand. */
  let shown = $derived(opened);
  function openOldest() {
    const row = oldestDue;
    const ws = row ? workspaceSlugById.get(row.workspace_id) : null;
    if (!row || !ws) return;
    setParams({ abierta: `${ws}/${row.id}`, grupo: null });
    void tick().then(() => paneEl?.focus({ preventScroll: true }));
  }

  function clearListFilter() {
    const params = new URLSearchParams(page.url.searchParams);
    // A season segment is relation + season: its chip names both, and goes as one.
    if (listFilter.temporada) params.delete('relacion');
    for (const k of blockKeys(listFilter)) params.delete(k);
    const qs = params.toString();
    // The chip goes away with the focus on it: the focus goes to the list.
    void goto(`${page.url.pathname}${qs ? `?${qs}` : ''}`, { noScroll: true, keepFocus: true }).then(() =>
      listHeading?.focus({ preventScroll: true }),
    );
  }

  /** What the removable chip takes off: the block filter it names, never the list's chip. */
  function blockKeys(f: typeof listFilter): string[] {
    // A season segment is the season and its line (its relation goes above); the rest are the sheet's own.
    const keys = f.temporada ? ['temporada', 'linea'] : [];
    if (f.turno) keys.push('turno');
    return keys;
  }

  // After a filter the focus lands on the list's title, not on `body`: the
  // next Tab goes into the list, not back to the top (móvil #3).
  let listHeading = $state<HTMLElement>();
  async function showList() {
    await tick();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('lista')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    listHeading?.focus({ preventScroll: true });
  }
  // A block's link (`?turno=nuestro#lista`) is a plain link: the browser
  // scrolls, the focus follows here.
  afterNavigate(({ to }) => {
    if (to?.url.hash === '#lista') listHeading?.focus({ preventScroll: true });
  });

  /** A stage of the season bar (ADR-261): that tab in the season, with its line: the bar's figure is the list's. */
  async function filterSeasonStage(stage: Stage, linea?: string) {
    await goto(conversationsHref(`etiqueta=sales&temporada=actual&etapa=${STAGE_SLUG[stage]}${linea ? `&linea=${linea}` : ''}`));
    await showList();
  }
  /** A line's name in the season: that line, every relation (ADR-135). */
  async function filterSeasonLine(linea: string) {
    await goto(conversationsHref(`etiqueta=sales&temporada=actual&linea=${linea}`));
    await showList();
  }

  function setTemp(next: string) {
    setParams({ temp: next === 'any' ? null : next, turno: null });
  }

  // ── The filters' sheet (density review § 3): on a phone the four selects
  //    fold into «Filtrar», a sheet with the same fields; what is on shows
  //    under the search as chips that take it off. Each still lives in the
  //    URL and applies at once: the sheet holds nothing to save. ──
  let filtersOpen = $state(false);
  let filterSheetEl = $state<HTMLDivElement | null>(null);
  let filterSheetTouched = $state(false);
  /* Task 153: if async tags/lines mount a new first select after Dialog.settle()
     already focused a lower field and the user hasn't interacted yet, move focus
     up to the first field cleanly. */
  $effect(() => {
    if (!filtersOpen) {
      filterSheetTouched = false;
      return;
    }
    const tagCount = tagOptions.length;
    const lineCount = scopeLines.length;
    void tagCount;
    void lineCount;
    if (filterSheetTouched) return;
    void tick().then(() => {
      if (!filtersOpen || filterSheetTouched || !filterSheetEl) return;
      const first = filterSheetEl.querySelector<HTMLElement>('select, input');
      if (first && document.activeElement !== first && filterSheetEl.contains(document.activeElement)) {
        first.focus({ preventScroll: true });
      }
    });
  });
  const optionLabel = (options: { value: string; label: string }[], value: string) =>
    options.find((o) => o.value === value)?.label ?? value;
  let sheetFilters = $derived(
    [
      tagFilter ? { key: 'etiqueta', label: optionLabel(tagOptions, tagFilter), clear: () => setTag('any') } : null,
      listFilter.relacion && !listFilter.temporada
        ? { key: 'relacion', label: relationLabel(listFilter.relacion, locale), clear: () => setRelation('any') }
        : null,
      listFilter.linea && !listFilter.temporada && scopeLines.length > 0
        ? { key: 'linea', label: optionLabel(lineOptions, listFilter.linea), clear: () => setLine('any') }
        : null,
      listFilter.envio
        ? { key: 'envio', label: optionLabel(mailoutOptions, listFilter.envio), clear: () => setMailout('none') }
        : null,
      listFilter.envio && listFilter.r
        ? { key: 'r', label: t(PICK_WORD[mailoutPick], locale), clear: () => setMailoutPick('todos') }
        : null,
      listFilter.temp && listFilter.temp !== 'fria'
        ? { key: 'temp', label: t(TEMP_CHIP[listFilter.temp], locale), clear: () => setTemp('any') }
        : null,
      listFilter.zona ? { key: 'zona', label: listFilter.zona, clear: () => setZona('') } : null,
      listFilter.clase ? { key: 'clase', label: optionLabel(claseOptions, listFilter.clase), clear: () => setClase('any') } : null,
      orden !== DEFAULT_ORDER ? { key: 'orden', label: t(ORDER_WORD[orden], locale), clear: () => setOrden(DEFAULT_ORDER) } : null,
    ].filter((f) => f !== null),
  );
  /** «Quitar los filtros»: the sheet's own; a season segment's relation and line are the block's chip. */
  function clearSheetFilters() {
    const season = listFilter.temporada;
    setParams({
      relacion: season ? (listFilter.relacion ?? null) : null,
      linea: season ? (listFilter.linea ?? null) : null,
      envio: null,
      r: null,
      orden: null,
      zona: null,
      clase: null,
      temp: null,
      etiqueta: listChip === 'equipo' ? TEAM : null,
    });
  }

  // aria-busy: until the indexes answer, the pins cannot resolve and the
  // table would fetch the wrong slice. The table says its own busy below.
  let busy = $derived($workspacesQuery.isPending || $projectsQuery.isPending || $linesQuery.isPending);

  let filters = $derived({
    projectIds: filterIds.projectIds,
    workspaceIds: filterIds.workspaceIds,
    q: q || undefined,
    ...listFilter,
    etapa: activeStage ?? undefined,
    etiqueta: tagFilter ?? undefined,
    orden,
    lineIds,
    enabled: !scopeUnresolved,
  });

  // ── Add conversation (ADR-051): the shell's one dialog (ADR-056), born
  //    with the chip's tag. ──
  const creation = useCreation();
  function openAdd() {
    creation.openConversation({ tag: addTagKey(chip) });
  }

  /** «Importar chat» (128, ADR-189). El atajo «Mandar a Zerø Tour» del iPhone llega con `?importar`. */
  let importOpen = $state(false);

  /** Lo que ofrece el «+» de la cabecera (tarea 130): la llamada, el chat y los contactos de una hoja, fuera de Equipo. */
  let addItems = $derived([
    { label: t('conversations.add_item_conversation', locale), onclick: openAdd },
    ...(listChip !== 'equipo'
      ? [
          { label: t('conversations.add_item_call', locale), onclick: () => creation.openCall() },
          { label: t('wa_import.open', locale), onclick: () => (importOpen = true) },
          // Contactos de una hoja (138): el mismo diálogo que ⌘K, montado en el marco.
          { label: t('contact_import.title', locale), onclick: () => creation.openImport() },
        ]
      : []),
  ]);
  $effect(() => {
    if (!page.url.searchParams.has('importar') || !canEdit || noAccess) return;
    untrack(() => {
      importOpen = true;
      const params = new URLSearchParams(page.url.searchParams);
      params.delete('importar');
      const qs = params.toString();
      void goto(`${page.url.pathname}${qs ? `?${qs}` : ''}`, { replaceState: true, noScroll: true, keepFocus: true });
    });
  });

  // ── Selection (plan § 10; plan de la lista § 6.2) ─────────────────────
  let table = $state<ReturnType<typeof ConversationTable>>();
  let picked = $state<Pick<ConversationItem, 'id' | 'project_id'>[]>([]);
  let pickedProjects = $derived([...new Set(picked.map((c) => c.project_id))]);

  function togglePicking() {
    picking = !picking;
    picked = [];
    if (!picking && selectFromUrl) setParams({ seleccionar: null });
  }
  /** Esc, or «Dejar de seleccionar»: the focus goes back to the list's title. */
  function leavePicking() {
    picking = false;
    picked = [];
    if (selectFromUrl) setParams({ seleccionar: null });
    void tick().then(() => listHeading?.focus({ preventScroll: true }));
  }
  // Equipo and Envíos have no conversations to pick: going there leaves the selection.
  $effect(() => {
    if (listChip === 'equipo' || envios) untrack(() => {
      picking = false;
      picked = [];
    });
  });

  // What the bar needs of the page on screen (ConversationTable's `onpage`).
  let listPage = $state({ total: 0, size: 0, full: false });
  let matchCount = $derived(Math.min(listPage.total, MATCHING_MAX));
  // «Seleccionar las N que coinciden»: the page is all picked and the filter has more.
  let offerMatching = $derived(!optionsOnly && listPage.full && listPage.total > listPage.size && picked.length < matchCount);
  let matchingBusy = $state(false);
  async function pickMatching() {
    if (!table) return;
    matchingBusy = true;
    try {
      await table.pickMatching();
    } catch {
      addToast({ tone: 'danger', message: t('conversations.load_error', locale) });
    } finally {
      matchingBusy = false;
    }
  }

  // ── Bulk actions (plan de la lista § 6.2): one endpoint, in chunks ─────
  const queryClient = useQueryClient();
  let bulkBusy = $state(false);
  let notNowOpen = $state(false);
  let nextOpen = $state(false);
  let pickedWho = $derived(t(picked.length === 1 ? 'mailout.picked_one' : 'mailout.picked_other', locale, { n: picked.length }));

  function postBulk(body: BulkRequest): Promise<BulkResult> {
    return mutateJSON<BulkResult>('POST', '/api/conversations/bulk', body).then((r) => {
      if (!r) throw new Error(t('conversations.unexpected_response', locale));
      return r;
    });
  }

  function refreshLists() {
    for (const key of ['conversations', 'conversation-overview', 'conversation-feed', 'line-eng-stats', 'conversation', 'organization']) {
      void refreshAfterWrite(queryClient, [key]);
    }
  }

  async function undoBulk(result: BulkResult) {
    const back = await runBulk(restoreBodies(result.undo), postBulk);
    refreshLists();
    if (back.failed.length === 0) addToast({ tone: 'success', message: t('ui.undone', locale) });
    else addToast({ tone: 'danger', title: t('ui.not_undone', locale), message: bulkFailedLine(back, locale) ?? '' });
  }

  async function bulk(args: BulkArgs) {
    if (picked.length === 0 || bulkBusy) return;
    bulkBusy = true;
    try {
      const result = await runBulk(bulkBodies(args, picked.map((p) => p.id)), postBulk);
      refreshLists();
      const failed = bulkFailedLine(result, locale);
      if (result.done.length === 0) {
        addToast({ tone: 'danger', title: t('conversations.change_not_saved', locale), message: failed ?? '' });
        return;
      }
      addToast({
        tone: failed ? 'warning' : 'success',
        title: bulkDoneTitle(args.action, result.done.length, locale),
        message: failed ?? '',
        // Time to read it and reach «Deshacer».
        duration: 8000,
        ...(result.undo.length > 0 ? { action: { label: t('ui.undo', locale), run: () => void undoBulk(result) } } : {}),
      });
    } finally {
      bulkBusy = false;
    }
  }

  /** «Etiquetar»: put or take one tag of the scope, the rest untouched. */
  let tagActions = $derived([
    ...tagNames.map((tag) => ({
      label: t('bulk.tag_add', locale, { tag: tagLabel(tag, locale) }),
      onclick: () => void bulk({ action: 'tag', key: tag.key, op: 'add' }),
    })),
    ...tagNames.map((tag) => ({
      label: t('bulk.tag_remove', locale, { tag: tagLabel(tag, locale) }),
      onclick: () => void bulk({ action: 'tag', key: tag.key, op: 'remove' }),
    })),
  ]);

  /**
   * «Mover a la línea…» (ADR-169, punto 93): the lines of the picked
   * conversations' projects, and «out of any line». A line belongs to one
   * project, so a conversation of another one stays where it was and says so.
   */
  let lineActions = $derived([
    ...lineIndex
      .filter((l) => pickedProjects.includes(l.projectId))
      .map((l) => ({
        label: pickedProjects.length > 1 ? `${l.name} · ${l.projectName}` : l.name,
        onclick: () => void bulk({ action: 'line', line_id: l.id }),
      })),
    { label: t('bulk.line_none', locale), onclick: () => void bulk({ action: 'line', line_id: null }) },
  ]);

  /** «Tipo» (ADR-177 § 2, punto 115): the kind of each picked conversation's organization. */
  let kindActions = $derived(
    ASKED_KINDS.map((k) => ({ label: t(`organization.kind_${k}`, locale), onclick: () => void bulk({ action: 'kind', kind: k }) })),
  );

  // «Invitar a N» (ADR-173 § 10): professionals of any project, of one space.
  let pickedWorkspaces = $derived([
    ...new Set(pickedProjects.map((pid) => projectIndex.find((p) => p.id === pid)?.workspaceId).filter(Boolean)),
  ] as string[]);
  const inviteMutation = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string }>('POST', '/api/mailout/invitation', {
        workspace_id: pickedWorkspaces[0],
        conversation_ids: picked.map((c) => c.id),
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['mailout-list'] });
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  // «Añadir profesionales» from an invitation draft: the selection opens, and
  // «Añadir a la invitación» puts the picks next to the ones it had.
  let invitationId = $derived(page.url.searchParams.get('invitacion'));
  // «Nuevo envío › Difusión» opens the selection once: a derived, so leaving it does not reopen it on the next navigation.
  let selectFromUrl = $derived(page.url.searchParams.get('seleccionar') === '1');
  $effect(() => {
    if (invitationId || selectFromUrl) untrack(() => (picking = true));
  });
  const addToInvitation = createMutation({
    mutationFn: async () => {
      const d = await fetchJSON<MailoutDetail>(`/api/mailout/${invitationId}`);
      const had = (d?.recipients ?? []).map((r) => r.conversation_id).filter((x): x is string => x !== null);
      await mutateJSON('PUT', `/api/mailout/${invitationId}/recipients`, {
        conversation_ids: [...new Set([...had, ...picked.map((c) => c.id)])],
      });
      return d?.workspace.slug ?? '';
    },
    // The invitation's cached detail still holds the old list: mark it stale
    // first, or the draft opens on «Profesionales · 0» until a reload.
    onSuccess: async (slug) => {
      await refreshAfterWrite(queryClient, ['mailout', invitationId]);
      void goto(`/app/${slug}/mailout/${invitationId}`);
    },
    // The list is replaced whole: a professional another editor added from a
    // project the caller does not edit makes the whole change a «not found».
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('mailout.action_failed', locale),
        message:
          err instanceof ApiError && err.status === 404
            ? t('mailout.err_pros_not_yours', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      }),
  });

  const writeMutation = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string; left_out?: { firm: number; not_now: number } }>('POST', '/api/mailout', {
        project_id: pickedProjects[0],
        conversation_ids: picked.map((c) => c.id),
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['mailout-list'] });
      // Never to a confirmed or paid one, nor to «no esta vez» (ADR-267): said, not hidden.
      const n = (r?.left_out?.firm ?? 0) + (r?.left_out?.not_now ?? 0);
      if (n > 0) addToast({ tone: 'info', message: t(n === 1 ? 'mailout.left_out_one' : 'mailout.left_out', locale, { n }) });
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message:
          err instanceof ApiError && err.status === 409
            ? t('mailout.nobody_left', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });

  /** «Nuevo envío» is outreach only (ADR-269): the selection opens, to pick by stage and zone. */
  let canNewMailout = $derived(canEdit && !noAccess);
</script>

<svelte:head>
  <title>{docTitle(pageTitle)}</title>
</svelte:head>

<section class="conversations" class:conversations--calm={calm.on && !noAccess && !envios && !teamView} aria-busy={busy}>
  {#snippet inboxTools()}
    <div class="inbox-tools">
      {#if envios && canNewMailout}
        <Button size="s" variant="secondary" onclick={() => void goto(conversationsHref('seleccionar=1'))} label={t('envios.new', locale)}
          ><span class="conversations__plus" aria-hidden="true">+</span><span class="conversations__add-long">{t('envios.new', locale)}</span></Button
        >
      {:else if !envios && canEdit && !noAccess}
        {#if listChip !== 'equipo' && shows('conversations', 'list', calm.on)}
          <span class="conversations__pick-door">
            <Button size="s" variant="secondary" onclick={togglePicking}>
              {picking ? t('mailout.pick_done', locale) : t('mailout.pick', locale)}
            </Button>
          </span>
        {/if}
        {#if listChip === 'equipo'}
          <Button size="s" variant="secondary" onclick={openAdd} label={t('palette.new_conversation', locale)}
            ><span class="conversations__plus" aria-hidden="true">+</span><span class="conversations__add-long">{t('palette.new_conversation', locale)}</span></Button
          >
        {:else}
          <!-- Un solo «+» (tarea 130): conversación, llamada (121 A, ADR-182), importar chat (128,
               ADR-189) e importar contactos (138), igual en el móvil. -->
          <Menu items={addItems} align="end" label={t('conversations.add_menu_aria', locale)} triggerClass="btn--secondary btn--s">
            {#snippet trigger()}<span class="conversations__plus" aria-hidden="true">+</span><span class="conversations__add-long"
                >{t('conversations.add_menu', locale)}</span
              >{/snippet}
          </Menu>
        {/if}
      {/if}
    </div>
  {/snippet}

  <LensHeader heard={!teamView} help={envios ? undefined : teamView ? 'team' : 'conversations'} tools={teamView ? inboxTools : undefined}>
    {#snippet title()}<LensTitle text={pageTitle} />{/snippet}
  </LensHeader>
  {#if !teamView}
    <div class="inbox-head">
      <nav class="inbox-views" aria-label={t('chat.views_label', locale)}>
        <a href={viewHref('conversations')} aria-current={envios ? undefined : 'page'} data-view="conversations">{t('lens.conversations', locale)}</a>
        <a href={viewHref('envios')} aria-current={envios ? 'page' : undefined} data-view="envios">{t('envios.view', locale)}</a>
      </nav>
      {@render inboxTools()}
    </div>
  {/if}

  {#if envios}
    <!-- Envíos has no first-visit card of its own yet. -->
  {:else if calm.on}
    <!-- Keep the focus on replies and follow-ups. -->
  {:else if listChip === 'equipo'}
    <FirstVisitCard section="team" />
  {:else}
    <FirstVisitCard section="conversations" steps={['conv-due', 'conv-list']} />
  {/if}

  {#if envios}
    {#if !noAccess}
      <MailoutsView
        projects={scopeProjects}
        filters={{ projectIds: filterIds.projectIds, workspaceIds: filterIds.workspaceIds, lineIds, enabled: !scopeUnresolved }}
        {scopeWorkspaceIds}
        {workspaces}
        {workspaceSlugById}
        {locale}
        canRead
        audienceOnlyWorkspaceIds={scopeWorkspaceIds.filter((w) => !projectIndex.some((p) => p.workspaceId === w))}
        {conversationsHref}
        onstage={filterSeasonStage}
        online={filterSeasonLine}
      />
    {:else}
      <p class="conversations__none">{t('envios.no_access', locale)}</p>
    {/if}
  {:else if !teamView && !noAccess && !shows('conversations', 'list', calm.on)}
    <!-- Calm (ADR-139 § 5): what is yours to answer, and the rest in one line that leaves calm. -->
    <!-- All that is ours across the stages (Neon B4): the stage on screen would hide most of it. -->
    <div class="conversations__calm">
      <h2 class="block-title">{t('stage.due', locale)}</h2>
      <CalmLine text={t('conversations.calm_rest', locale)} action={t('calm.see_all', locale)} onclick={() => calm.set(false)} />
    </div>
    <ConversationTable
      filters={{ ...filterIds, lineIds, enabled: !scopeUnresolved, turno: 'nuestro', orden: DEFAULT_ORDER }}
      stages
      {personHref}
      {conversationHref}
      {projectMark}
      editable={canEdit}
      {tagNames}
      counted
    />
  {:else}
    <div class="conversations__panes" class:conversations__panes--two={wide}>
      <div class="conversations__list" id="lista" data-help-step="conv-list">
        <h2 class="visually-hidden" tabindex="-1" bind:this={listHeading}>{t('overview.list', locale)}</h2>
        <div class="conversations__chips">
          <Menu
            label={`${t('chat.views_label', locale)} · ${inboxView}`}
            triggerClass="inbox-view hit"
            triggerAttrs={{ 'data-help-step': 'conv-due' }}
          >
            {#snippet trigger()}
              <span class="inbox-view__word">{inboxView}</span>
              {#if activeStage && tabFigures}<span class="inbox-count">{tabFigures[activeStage].count}</span>
              {:else if listChip === 'equipo' && teamNew}<span class="inbox-count">{teamNew}</span>{/if}
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg>
            {/snippet}
            {#snippet children({ close })}
              {#each shownStages as st (st)}
                {@const due = tabFigures?.[st].due ?? 0}
                <li role="none">
                  <a
                    class="menu__item conversations__chip"
                    role="menuitemradio"
                    href={stageHref(st)}
                    aria-checked={activeStage === st}
                    aria-current={activeStage === st ? 'page' : undefined}
                    data-chip={STAGE_SLUG[st]}
                    onclick={() => close()}
                  >
                    {t(`stage.${st}`, locale)}
                    {#if due > 0}
                      <span class="inbox-due">{t(due === 1 ? 'stage.due_one' : 'stage.due_n', locale, { n: due })}</span>
                    {/if}
                    {#if tabFigures}<span class="inbox-count">{tabFigures[st].count}</span>{/if}
                  </a>
                </li>
              {/each}
              {#if !noAccess}
                <li role="separator" class="inbox-rule"></li>
                {#each quickFilters as f (f.key)}
                  <li role="none">
                    <a class="menu__item conversations__chip" role="menuitemradio" href={quickHref(f.key)}
                      data-quick={f.key} aria-checked={quick === f.key} aria-current={quick === f.key ? 'page' : undefined}
                      onclick={() => close()}
                      title={f.key === 'opcion' ? t('chat.option_scope', locale) : undefined}>{t(f.label, locale)}</a>
                  </li>
                {/each}
              {/if}
              <li role="none">
                <a class="menu__item conversations__chip" role="menuitemradio" href={stageHref('equipo')}
                  aria-checked={listChip === 'equipo'} aria-current={listChip === 'equipo' ? 'page' : undefined}
                  onclick={() => close()} data-chip="equipo"
                  >{t('conversations.view_team', locale)}{#if teamNew}<span class="inbox-count">{teamNew}</span>{/if}</a>
              </li>
            {/snippet}
          </Menu>
          {#if !noAccess}
            <!-- Search is local to this list. -->
            <label class="conversations__search">
              <svg class="conversations__glass" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="6.2" cy="6.2" r="4.2" />
                <path d="M9.4 9.4 12 12" />
              </svg>
              <input type="search" aria-label={t('chat.search_ph', locale)} placeholder={t('conversations.search', locale)} bind:value={qRaw} />
            </label>
          {/if}
          {#if listChip !== 'equipo' && !noAccess}
            <button
              type="button"
              class="conversations__filter-open"
              aria-haspopup="dialog"
              aria-expanded={filtersOpen}
              aria-label={sheetFilters.length === 0
                ? undefined
                : sheetFilters.length === 1
                  ? t('conversations.filter_on_one', locale)
                  : t('conversations.filter_on', locale, { n: sheetFilters.length })}
              onclick={() => (filtersOpen = true)}
              title={t('conversations.filter', locale)}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.75 2.75h12.5L9.5 8.5v4l-3 1V8.5Z" /></svg>
              <span class="visually-hidden">{t('conversations.filter', locale)}</span>{#if sheetFilters.length > 0}<span class="conversations__filter-n" aria-hidden="true"
                  >{sheetFilters.length}</span
                >{/if}</button
            >
          {/if}
        </div>
        {#if filterChip || sheetFilters.length > 0}
          <div class="conversations__active">
            {#if filterChip}
              <Chip selected onRemove={clearListFilter} removeLabel={t('overview.clear_filter', locale)}>{filterChip}</Chip>
            {/if}
            {#each sheetFilters as f (f.key)}
              <Chip onRemove={f.clear} removeLabel={t('conversations.filter_remove', locale, { filter: f.label })}>{f.label}</Chip>
            {/each}
          </div>
        {/if}

        {#if canEdit}<ChatDoneLine {locale} onclose={() => listHeading?.focus({ preventScroll: true })} />{/if}
        {#if listChip === 'equipo'}
          {#if !wide && activeRoom && roomGroup.component}
            <div class="conversations__mobile-room">
              {#key roomRaw}
                <roomGroup.component
                  anchorKind={activeRoom.kind}
                  anchorId={activeRoom.id}
                  {locale}
                  onclose={closePane}
                  onarchived={closePane}
                />
              {/key}
            </div>
          {:else}
            <TeamRoomsList
              filters={{ projectIds: filterIds.projectIds, workspaceIds: filterIds.workspaceIds, enabled: !scopeUnresolved }}
              {workspaces}
              {locale}
              activeRoom={roomRaw}
              onopenroom={openRoom}
            />
          {/if}
        {/if}
        {#if mixed && (wide || !activeRoom)}
          <ConversationFeed
            bind:this={optionFeed}
            optionFilters={optionsOnly ? filters : undefined}
            selectable={optionsOnly && picking}
            bind:selected={picked}
            onoption={openTableRow}
            onexit={leavePicking}
            filters={{ projectIds: filterIds.projectIds, workspaceIds: filterIds.workspaceIds, enabled: !scopeUnresolved }}
            {q}
            tag={listChip === 'equipo' ? TEAM : tagFilter}
            {workspaceSlugById}
            {projectNameById}
            showProject={scopeProjects.length > 1}
            {tagNames}
            {locale}
            importEmptyState={canEdit}
            editable={canEdit}
            {projectMark}
            onchange={refreshLists}
            activeId={wide ? (shown?.id ?? null) : null}
            onopen={openFeedRow}
            activeThread={wide && group ? `${group.performanceId}/${group.facetId ?? ''}` : null}
            onopenthread={openThread}
          />
        {:else}
          <ConversationTable
            bind:this={table}
            {filters}
            {personHref}
            {conversationHref}
            {projectMark}
            importEmptyState={canEdit}
            lineName={scopeLines.length > 1 ? (id) => lineNameById.get(id) ?? null : undefined}
            editable={canEdit}
            selectable={picking}
            bind:selected={picked}
            {tagNames}
            hideTag={tagFilter ?? undefined}
            onpage={(p) => (listPage = p)}
            stages
            onexit={leavePicking}
            counted={!placed && !acrossStages}
            activeId={wide ? (shown?.id ?? null) : null}
            onopen={openTableRow}
            onchange={refreshLists}
          />
        {/if}
      </div>

      {#if wide}
        <!-- The open conversation beside the list: its record, as the vistazo draws it. -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <section
          class="conversations__pane"
          data-testid="conversation-pane"
          bind:this={paneEl}
          tabindex="-1"
          aria-label={t(activeRoom ? 'rooms.pane_label' : group ? 'chat.pane_group' : 'chat.pane_conversation', locale)}
          onkeydown={(e) => {
            if (e.key === 'Escape' && (shown || group || activeRoom) && !e.defaultPrevented && !(e.target as HTMLElement).closest('[role="menu"], [role="dialog"]')) {
              e.preventDefault();
              closePane();
            }
          }}
        >
          {#if group}
            <div class="conversations__pane-bar">
              <button type="button" class="block-head__act" aria-keyshortcuts="Escape" onclick={closePane}>{t('peek.close', locale)}</button>
            </div>
          {/if}
          {#if activeRoom && roomGroup.component}
            {#key roomRaw}
              <roomGroup.component
                anchorKind={activeRoom.kind}
                anchorId={activeRoom.id}
                {locale}
                onclose={closePane}
                onarchived={closePane}
              />
            {/key}
          {:else if group && boloGroup.component}
            {#key groupRaw}
              <boloGroup.component workspaceSlug={group.ws} performanceId={group.performanceId} facetId={group.facetId} inPeek />
            {/key}
          {:else if shown && conversationRecord.component}
            {#key `${shown.ws}/${shown.id}`}
              <conversationRecord.component workspaceSlug={shown.ws} slug={shown.id} inPeek onclose={closePane} />
            {/key}
          {:else if !shown && !group && !activeRoom}
            <!-- Nothing open: what waits, said calmly, and the one that waits longest one click away. -->
            <div class="conversations__rest" data-testid="pane-summary">
              {#if teamView}
                <p class="conversations__rest-sub">{($teamQuery.data?.items.length ?? 0) === 0 ? t('conversations.team_empty', locale) : t('chat.pick_one', locale)}</p>
              {:else if dueCount !== null && dueCount > 0}
                <p class="conversations__rest-big">{t(dueCount === 1 ? 'chat.pane_due_one' : 'chat.pane_due', locale, { n: dueCount })}</p>
                {#if oldestDue}
                  <p class="conversations__rest-sub">
                    {t('chat.pane_oldest', locale, { name: oldestDue.title, date: dayMonth(oldestDue.at) })}
                  </p>
                  <button type="button" class="conversations__rest-open" onclick={openOldest}
                    >{t('chat.pane_open', locale, { name: oldestDue.title })}</button
                  >
                {/if}
              {:else}
                {#if dueCount === 0 && (activeStage !== 'to_write' || (stageCounts?.to_write.count ?? 0) === 0)}<p class="conversations__rest-big">{t('chat.pane_calm', locale)}</p>{/if}
                <p class="conversations__rest-sub">{t('chat.pick_one', locale)}</p>
              {/if}
            </div>
            <div class="conversations__rest conversations__rest--empty">
              <p class="conversations__rest-sub">{t(teamView ? 'chat.team_note' : 'picker.no_match', locale)}</p>
            </div>
          {/if}
        </section>
      {/if}
    </div>

    {#snippet filterFields()}
      {#if tagOptions.length > 2}
        <Select label={t('chat.tag', locale)} options={tagOptions} bind:value={() => tagFilter ?? 'any', setTag} />
      {/if}
      {#if scopeLines.length > 0}
        <Select label={t('conversations.line', locale)} options={lineOptions} bind:value={() => lineFilter, setLine} />
      {/if}
      <!-- A city, or a province or region that holds it (C7, ADR-268). -->
      <Input
        label={t('chat.zone', locale)}
        placeholder={t('chat.zone_ph', locale)}
        maxlength={ZONA_MAX}
        list="conversations-zones"
        bind:value={zonaDraft}
        onchange={() => setZona(zonaDraft)}
      />
      <datalist id="conversations-zones">
        {#each ZONE_NAMES as z (z)}<option value={z}></option>{/each}
      </datalist>
      <Select label={t('chat.kind', locale)} options={claseOptions} bind:value={() => listFilter.clase ?? 'any', setClase} />
      {#if canBulkSend(chip) && (mailoutOptions.length > 1 || listFilter.envio)}
        <Select label={t('conversations.mailout', locale)} options={mailoutOptions} bind:value={() => mailoutFilter, setMailout} />
        {#if listFilter.envio}
          <Select label={t('conversations.mailout_who', locale)} options={mailoutPickOptions} bind:value={() => mailoutPick, setMailoutPick} />
        {/if}
      {/if}
      <Select label={t('conversations.order', locale)} options={orderOptions} bind:value={() => orden, setOrden} />
    {/snippet}

    <!-- «Filtrar ▾»: a sheet at every width (ADR-176), apart from the chips and in another shape;
         the fields apply as they change, so nothing asks on close. -->
    <Dialog bind:open={filtersOpen} title={t('conversations.filter', locale)} size="s" keepsDraft>
      {#if filtersOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="conversations__sheet"
          bind:this={filterSheetEl}
          onpointerdown={() => (filterSheetTouched = true)}
          onkeydown={() => (filterSheetTouched = true)}
        >{@render filterFields()}</div>
      {/if}
      {#snippet lead()}
        {#if sheetFilters.length > 0}
          <button type="button" class="btn--quiet btn--s" onclick={clearSheetFilters}>{t('conversations.filters_clear', locale)}</button>
        {/if}
      {/snippet}
      {#snippet actions()}
        <Button onclick={() => (filtersOpen = false)}>{t('conversations.filters_done', locale)}</Button>
      {/snippet}
    </Dialog>

    {#if picking}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="action-bar"
        role="region"
        aria-label={t('mailout.pick_bar', locale)}
        onkeydown={(e) => {
          if (e.key === 'Escape' && !(e.target as HTMLElement).closest('[role="menu"]')) {
            e.preventDefault();
            leavePicking();
          }
        }}
      >
        <!-- Picking and unpicking is announced (móvil #2). -->
        <p class="action-bar__note" aria-live="polite">
          {#if canBulkSend(chip) && pickedProjects.length > 1}
            {t('mailout.one_project', locale)}
          {:else}
            {pickedWho}
          {/if}
          {#if offerMatching}
            <button type="button" class="action-bar__keep" disabled={matchingBusy} onclick={pickMatching}
              >{t('bulk.pick_matching', locale, { n: matchCount })}</button
            >
          {/if}
          {#if canBulkSend(chip) && pickedProjects.length > 1}
            <!-- The way out in one click (uso #6): keep one project's picks. -->
            {#each pickedProjects as pid (pid)}
              <button type="button" class="action-bar__keep" onclick={() => (picked = picked.filter((c) => c.project_id === pid))}
                >{t('mailout.keep_project', locale, {
                  project: projectNameById.get(pid) ?? '',
                  n: picked.filter((c) => c.project_id === pid).length,
                })}</button
              >
            {/each}
          {/if}
        </p>
        <!-- On a phone the bar is where the thumb is: the page's «all» and the way out live here too. -->
        <span class="action-bar__more">
          <Button size="s" variant="secondary" onclick={() => optionsOnly ? optionFeed?.togglePage() : table?.togglePage()}>{t('mailout.pick_page_short', locale)}</Button>
          <Button size="s" variant="secondary" onclick={leavePicking}>{t('mailout.pick_done', locale)}</Button>
        </span>
        <div class="action-bar__acts" role="toolbar" aria-label={t('bulk.actions', locale)}>
          <!-- From «Nuevo envío» the bar is the send alone (Neon M6): who, and «Escribir a N». -->
          {#if !selectFromUrl}
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => (notNowOpen = true)}
            >{t('conversations.relation_not_now', locale)}</Button
          >
          {#if tagActions.length > 0 && picked.length > 0 && !bulkBusy}
            <Menu items={tagActions} direction="up" align="end" label={t('bulk.tag', locale)}>
              {#snippet trigger()}{t('bulk.tag', locale)}<span class="action-bar__caret" aria-hidden="true">▾</span>{/snippet}
            </Menu>
          {:else if tagActions.length > 0}
            <Button size="s" variant="secondary" disabled>{t('bulk.tag', locale)}</Button>
          {/if}
          {#if picked.length > 0 && !bulkBusy}
            <Menu items={lineActions} direction="up" align="end" label={t('bulk.line', locale)}>
              {#snippet trigger()}{t('bulk.line', locale)}<span class="action-bar__caret" aria-hidden="true">▾</span>{/snippet}
            </Menu>
          {:else}
            <Button size="s" variant="secondary" disabled>{t('bulk.line', locale)}</Button>
          {/if}
          {#if picked.length > 0 && !bulkBusy}
            <Menu items={kindActions} direction="up" align="end" label={t('bulk.kind', locale)}>
              {#snippet trigger()}{t('bulk.kind', locale)}<span class="action-bar__caret" aria-hidden="true">▾</span>{/snippet}
            </Menu>
          {:else}
            <Button size="s" variant="secondary" disabled>{t('bulk.kind', locale)}</Button>
          {/if}
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => (nextOpen = true)}
            >{t('conversations.col_next_action', locale)}</Button
          >
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => void bulk({ action: 'settle' })}
            >{t('overview.settle', locale)}</Button
          >
          {/if}
          {#if invitationId}
            <Button size="s" disabled={picked.length === 0} loading={$addToInvitation.isPending} onclick={() => $addToInvitation.mutate()}>
              {t('mailout.invitation_add_n', locale, { n: picked.length })}
            </Button>
          {:else if canBulkSend(chip)}
            {#if !selectFromUrl}
            <Button
              size="s"
              variant="secondary"
              disabled={picked.length === 0 || pickedWorkspaces.length !== 1}
              loading={$inviteMutation.isPending}
              onclick={() => $inviteMutation.mutate()}
            >
              {t('mailout.invite_selection', locale, { n: picked.length })}
            </Button>
            {/if}
            <Button
              size="s"
              disabled={picked.length === 0 || pickedProjects.length !== 1}
              loading={$writeMutation.isPending}
              onclick={() => $writeMutation.mutate()}
            >
              {t('mailout.write_to', locale, { n: picked.length })}
            </Button>
          {/if}
        </div>
      </div>
      <NotNowDialog bind:open={notNowOpen} {locale} who={pickedWho} onsave={(until) => void bulk({ action: 'not_now', until })} />
      <NextActionDialog
        bind:open={nextOpen}
        who={pickedWho}
        date=""
        note=""
        {locale}
        onsave={(next) => void bulk({ action: 'next_step', ...next })}
      />
    {/if}
  {/if}
  <WhatsAppImportDialog bind:open={importOpen} workspaceIds={scopeWorkspaceIds} {locale} />
</section>


<style>
  @layer components {
    .conversations {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    /* Calm (S8, ADR-283): one column at the reading measure, centred, as in
       every lens; the head keeps the page's width. */
    .conversations--calm > :global(:not(.inbox-head, .visually-hidden)) {
      inline-size: 100%;
      max-inline-size: var(--calm-measure);
      margin-inline: auto;
    }
    .conversations__none {
      margin: 0;
      color: var(--text-dark-muted);
      font-size: var(--text-s);
    }
    .conversations__calm {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s) var(--space-m);
    }
    /* «Seleccionar» sits in the tools' box like «Añadir»: a flex box, not an
       inline span on the tools' tall title line, which dropped it a few px. */
    .conversations__pick-door {
      display: inline-flex;
    }
    /* On a phone the selection waits for a wider screen: the head keeps the title and «Añadir».
       Picking there (from «Nuevo envío»), the bar says «Dejar de seleccionar»: the head's
       long button pushed «+» out of the margin (revisión 28-11). */
    @media (max-width: 47.999rem) {
      .conversations__pick-door {
        display: none;
      }
    }
    .conversations__plus:not(:last-child) {
      margin-inline-end: var(--space-2xs);
    }

    /* Two panes on a wide screen (ADR-176): the list at its measure, the
       open conversation beside it, each with its own scroll under the bar.
       The page fills the screen and does not scroll itself (it gives back
       the shell's air at the foot), so the pane's field is always in view. */
    .conversations:has(> .conversations__panes--two) {
      block-size: calc(100dvh - var(--header-height) - var(--space-l) - var(--space-m));
      margin-block-end: calc(var(--space-m) - var(--space-xxl));
    }
    .conversations__panes--two {
      flex: 1;
      min-block-size: 0;
      display: grid;
      grid-template-columns: min(36%, var(--chat-list-inline)) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      gap: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    .conversations__list {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
      scroll-margin-block-start: var(--space-l);
    }
    .conversations__panes--two .conversations__list {
      overflow-y: auto;
      padding: 0 var(--space-s) var(--space-m);
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
    }
    .conversations__pane:focus {
      outline: none;
    }
    .conversations__pane-bar {
      display: flex;
      justify-content: flex-end;
    }
    .conversations__pane {
      display: flex;
      flex-direction: column;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-m) var(--space-l);
      background: var(--bg-ultra-light);
    }
    /* A conversation in the pane, as a chat: its head on top, the field at
       the foot, always in view, and only the thread between them scrolls. */
    .conversations__pane > :global(.chat) {
      flex: 1;
      min-block-size: 0;
    }
    .conversations__pane > :global(.chat > *) {
      flex-shrink: 0;
    }
    .conversations__pane > :global(.chat > .chat__body) {
      flex: 1;
      min-block-size: 0;
      grid-template-rows: minmax(0, 1fr);
    }
    .conversations__pane > :global(.chat .chat__main) {
      min-block-size: 0;
    }
    /* The details beside the thread scroll on their own, like the thread. */
    .conversations__pane > :global(.chat .details:not(.details--over)) {
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .conversations__pane > :global(.chat .flow) {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .inbox-head, .inbox-views, .inbox-tools, .conversations__chips,
    .conversations__search, .conversations__filter-open, :global(.inbox-view) {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .inbox-head {
      justify-content: space-between;
      flex-wrap: wrap;
    }
    .inbox-views {
      gap: var(--space-m);
      flex-wrap: wrap;
      align-items: baseline;
    }
    .inbox-views a {
      color: var(--text-muted);
      font-size: var(--text-m);
      font-weight: 500;
      text-decoration: none;
      letter-spacing: var(--heading-letter-spacing);
    }
    .inbox-views a[aria-current] {
      color: var(--heading-color);
      font-size: var(--display-piece);
      font-weight: 700;
      letter-spacing: var(--tracking-display);
    }
    @media (hover: hover) {
      .inbox-views a:hover {
        color: var(--heading-color);
      }
    }
    .conversations__chips {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      background: var(--bg-ultra-light);
      padding-block: var(--space-m);
      /* The bar's words start where the rows' words start: the rows pad
         `--space-m`, so the bar does too, and its two end controls bleed
         their own hover padding (design-system § 25). */
      padding-inline: var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      gap: var(--space-xs);
    }
    .conversations__chips :global(.inbox-view) {
      margin-inline-start: calc(-1 * var(--space-s));
    }
    .conversations__chips .conversations__filter-open {
      margin-inline-end: calc(-1 * var(--space-s));
    }
    .conversations__list :global(.crow-list--chat > li + li)::before {
      content: none;
    }
    .conversations__chips :global(.menu-wrapper) {
      min-inline-size: 0;
      max-inline-size: 52%;
    }
    .conversations__chips :global(.menu) {
      inline-size: min(17rem, 80vw);
      max-block-size: 60dvh;
      overflow-y: auto;
      border-radius: var(--radius-l);
      box-shadow: var(--box-shadow-3);
    }
    .conversations__chip {
      gap: var(--space-xs);
      min-block-size: max(var(--touch-target), var(--control-size-s));
    }
    .conversations__chip[aria-current] {
      background: var(--bg-light);
      font-weight: 600;
    }
    .inbox-rule {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .inbox-count, .inbox-due {
      margin-inline-start: auto;
      font-size: var(--text-xs);
      font-weight: 400;
      color: var(--text-muted);
    }
    .inbox-count {
      font-variant-numeric: tabular-nums;
    }
    :global(.inbox-view), .conversations__filter-open {
      justify-content: center;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--heading-color);
      min-block-size: max(var(--control-size-s), var(--touch-target));
      border: 0;
      padding-inline: var(--space-s);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      gap: var(--space-xs);
      cursor: pointer;
    }
    .inbox-view__word {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .conversations__filter-open {
      min-inline-size: max(var(--control-size-s), var(--touch-target));
      color: var(--text-muted);
    }
    :global(.inbox-view[aria-expanded='true']),
    .conversations__filter-open:has(.conversations__filter-n) {
      background: var(--bg-light);
      color: var(--heading-color);
    }
    @media (hover: hover) {
      :global(.inbox-view:hover),
      .conversations__filter-open:hover {
        background: var(--bg-light);
        color: var(--heading-color);
      }
    }
    .conversations__search {
      flex: 1;
      gap: var(--space-xs);
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      min-block-size: max(var(--control-size-s), var(--touch-target));
      color: var(--text-muted);
      background: var(--bg-light);
    }
    .conversations__chips svg {
      flex: none;
      inline-size: 1.15em;
      block-size: 1.15em;
    }
    .conversations__search input {
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: inherit;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      outline: none;
    }
    .conversations__search:focus-within {
      outline: var(--focus-width) solid var(--focus-color);
    }
    @media (max-width: 47.999rem) {
      .conversations__chips {
        position: relative;
        padding-block: 0 var(--space-s);
        background: transparent;
      }
    }
    .conversations__active {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    /* In the sheet: one field under another, at the sheet's width. */
    .conversations__sheet {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .conversations__sheet > :global(*) {
      inline-size: 100%;
    }

    /* The pane at rest: a short digest in the middle of the empty paper. */
    .conversations__pane:has(.conversations__rest) {
      display: grid;
      place-items: center;
    }
    .conversations__rest {
      display: none;
      max-inline-size: var(--chat-rest-measure);
    }
    /* Use the actual rows of the feed or table, including local option and search filters. */
    .conversations__list:has(:global(.chat)) + .conversations__pane .conversations__rest:not(.conversations__rest--empty),
    .conversations__list:has(:global(.empty-line:not([aria-busy]))) + .conversations__pane .conversations__rest--empty {
      display: block;
    }
    .conversations__rest p {
      margin: 0;
    }
    .conversations__rest-big {
      font-family: var(--font-sans);
      font-style: normal;
      font-weight: 600;
      font-size: var(--text-l);
      letter-spacing: var(--tracking-tight);
      color: var(--heading-color);
      line-height: 1.25;
    }
    .conversations__rest-sub {
      margin-block-start: var(--space-xs);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .conversations__rest-open {
      margin-block-start: var(--space-s);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-decoration: none;
      cursor: pointer;
    }
    @media (hover: hover) {
      .conversations__rest-open:hover {
        opacity: 0.75;
      }
    }
    @media (pointer: coarse) {
      .conversations__filter-open {
        min-block-size: var(--touch-target);
      }
    }
  }
</style>
