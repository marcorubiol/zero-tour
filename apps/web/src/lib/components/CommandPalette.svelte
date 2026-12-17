<script lang="ts">
  /**
   * ⌘K — the palette, with two doors (ADR-178, amending ADR-152). From the
   * frame's field and ⌘K it SEARCHES (`mode="search"`): choosing a row
   * opens its record, and «acotar» beside a space, project, line or person
   * narrows to it alone; with nothing typed, its first rows are the saved
   * scopes and the recents, applied whole (ADR-203 § 6). From the scope
   * tag's «+ añadir» it FILTERS (`mode="filter"`, headed «Ver solo…»), the
   * scope builder below. What each gesture does per door is
   * `$lib/palette-mode`.
   *
   * The filter (Scope v2): browse the space → project → line tree
   * (→ drills in), or type to filter across all FOUR axes at once — the three
   * containers plus people, who are not a level of that tree but can be
   * narrowed by all the same; stage tokens into a "building" set and Apply
   * them as the active scope (pins). This
   * replaces the flat jump palette: with a visible VIEW AS + a saved-scopes
   * sidebar, ⌘K's job is composing scope, not switching views.
   *
   * Keys: ↵ / click add-or-remove a token (NOT space — real names contain
   * spaces, so space stays a normal filter character); ⌘↵ opens the highlighted
   * entity's page; ⇧↵ applies the built scope (advanced — the Apply button is
   * the discoverable path). Creation (new space/project/line) stays reachable
   * from the footer; what goes INTO them (a performance, a date, a task, a
   * conversation) is found by typing (`paletteCreates`, ADR-139 «después»):
   * its rows open the shell's dialogs, with the typed text as the title. The shell owns the global ⌘K shortcut (and loads this the
   * first time it opens); Escape closes it from here. The shell also
   * opens it from the top-bar search and the sidebar "browse & combine" button.
   */

  import { createQuery } from '@tanstack/svelte-query';
  import { tick, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { ownedStore } from '$lib/owned-store.svelte';
  import {
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
    teamQueryOptions,
  } from '$lib/nav-queries';
  import {
    buildLineIndex,
    buildProjectIndex,
    projectUrl,
    lineUrl,
    type NavWorkspace,
  } from '$lib/nav';
  import { parsePin, personPin, usePins } from '$lib/stores/pins.svelte';
  import { sameSet, useScopes } from '$lib/stores/scopes.svelte';
  import { parseDayQuery } from '$lib/day-query';
  import { dayKeyInTz, plannerDayHref } from '$lib/planner';
  import { lensOn } from '$lib/lenses.svelte';
  import { localeDayMonth, viewerTimeZone } from '$lib/datetime';
  import { openPeek } from '$lib/peek.svelte';
  import type { PeekTarget } from '$lib/peek';
  import { appLocale, LOCALE_TAG, t, tradeFor } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';
  import { managesSpaceIn } from '$lib/workspace-role';
  import { tryUseCreation } from '$lib/stores/creation.svelte';
  import { lineKindLabel } from '$lib/utils/line-kind';
  import IdentityMark from './IdentityMark.svelte';
  import ScopeGlyph from '$lib/components/ScopeGlyph.svelte';
  import { personGlyph } from '$lib/components/Avatar.svelte';
  import SectionIcon from '$lib/components/shell/SectionIcon.svelte';
  import ChatMonogram from '$lib/components/ChatMonogram.svelte';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { planAccessQueryOptions } from '$lib/plan-create';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { CREATE_LABEL_KEYS, addMenu, paletteCreates, type CreateKind, type PaletteCreate } from '$lib/palette-create';
  import { organizationCreateQueryOptions } from '$lib/directory-create';
  import { paletteFindRows, paletteSearchQueryOptions, paletteSearchTerm } from '$lib/palette-search';
  import { enterAct, rowAct, rowAside, type PaletteMode } from '$lib/palette-mode';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import { SHEET_SLOP, dragY, sheetCloses } from '$lib/sheet';

  // El mismo par que usa el Planner: el locale detectado y su etiqueta BCP-47.
  const locale = appLocale();
  const localeTag = LOCALE_TAG[locale];
  const viewerTz = viewerTimeZone();
  const creation = tryUseCreation();
  /** Hoy, en el huso del lector. `parseDayQuery` es puro y lo exige inyectado. */
  let todayIso = $derived(dayKeyInTz(new Date().toISOString(), viewerTz));

  type CreateAction = 'new-line' | 'new-project' | 'new-space';

  interface Props {
    open: boolean;
    /** Search (the field, ⌘K), filter (the selector's «Ver solo…»): ADR-178;
        or add (the frame's «+», S5). */
    mode?: PaletteMode;
    /** Add: the screen's path and query, for «Aquí» (`addMenu`). */
    herePath?: string;
    hereSearch?: string;
    /** the currently-applied scope — pre-staged when the palette opens */
    initialTokens?: string[];
    onApplyScope: (tokens: string[]) => void;
    onPickAction: (action: CreateAction) => void;
    /** A «crear» row: the shell opens its dialog. */
    onCreate: (create: PaletteCreate) => void;
    /** ⇧↵ in Añadir mode (163 fase 3): save typed text directly as an
        unplaced note. Resolves once it is saved or queued; rejects when it
        could not be, and the palette keeps the words (below). */
    onJot?: (body: string) => Promise<void>;
    /** What the spaces on screen take from the person (`$lib/workspace-role`):
        a guest of a bolo makes no task, no project and no line there. */
    canTask?: boolean;
    canProject?: boolean;
    canLine?: boolean;
  }
  let {
    open = $bindable(),
    mode = 'search',
    herePath = '',
    hereSearch = '',
    initialTokens = [],
    onApplyScope,
    onPickAction,
    onCreate,
    onJot,
    canTask = true,
    canProject = true,
    canLine = true,
  }: Props = $props();
  const uid = $props.id();

  /**
   * Who may make what. Asked when the palette opens, and only an explicit
   * «no» hides (as the lenses do): while it answers the rows are there, and
   * the write is gated by its RPC anyway.
   */
  const planAccessQuery = createQuery(ownedStore(() => ({ ...planAccessQueryOptions(), enabled: open })));
  const convAccessQuery = createQuery(ownedStore(() => ({ ...conversationAccessQueryOptions(), enabled: open })));
  const orgCreateQuery = createQuery(ownedStore(() => organizationCreateQueryOptions(open)));
  const moneyAccessQuery = createQuery(ownedStore(() => ({ ...moneyAccessAnyQueryOptions(), enabled: open })));
  let can = $derived({
    plan: lensOn('planner') && $planAccessQuery.data?.edit !== false,
    converse: lensOn('conversations') && $convAccessQuery.data?.edit !== false,
    task: canTask,
    // A person or an organization: where some space takes a project, it takes them too (owner, admin, member).
    directory: canProject,
    // Only once the database makes one alone (136); until then, no row that would fail.
    organization: $orgCreateQuery.data?.available === true,
    // Who does not read money sees neither an expense nor a deal (163).
    money: lensOn('books') && $moneyAccessQuery.data?.read_money !== false,
    // A private note is read in the Planner's margin (ADR-093).
    note: lensOn('planner'),
  });

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let workspaceBySlug = $derived(new Map(workspaces.map((w) => [w.slug, w])));
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, $linesQuery.data?.items ?? []));

  /**
   * The team — the fourth thing you can narrow by, and the only one that is
   * not a container. On the key the planner and the blackout dialog already
   * share, so it is usually warm before you ever open this.
   *
   * It is the TEAM (cast ∪ crew), never the contact book: a workspace's
   * person table holds hundreds of programmers who are not "us", and putting
   * them in this list would bury the eight people who carry the work. The
   * contact book is SEARCHED all the same, in its own group of rows that open
   * and never pin (`$lib/palette-search`): a space with contacts and no cast
   * used to answer «nobody yet», which read as the search being broken.
   *
   * NOT gated on `open`, and that was a real bug rather than a preference:
   * gating it meant the fetch STARTED when the palette opened, and this is a
   * surface you open and type into inside a second. The People group only
   * renders when it has rows, so an unresolved fetch looked exactly like a
   * workspace with nobody in it — the search appeared broken. It loads with
   * the other three nav queries now, and while it is in flight the group says
   * so (below) instead of being absent.
   */
  const teamStore = ownedStore(() => teamQueryOptions(workspaces.map((w) => w.id)));
  const teamQuery = createQuery(teamStore);

  type PersonEntry = {
    person_id: string;
    full_name: string;
    slug: string;
    workspaceSlug: string;
    workspaceName: string;
    projectIds: string[];
  };
  /** One entry per person even when they serve two workspaces: the identity is
   *  portable, so the first workspace wins the path and the projects merge. */
  let people = $derived.by<PersonEntry[]>(() => {
    const wsById = new Map(workspaces.map((w) => [w.id, w]));
    const byPerson = new Map<string, PersonEntry>();
    for (const item of $teamQuery.data?.items ?? []) {
      const ws = wsById.get(item.workspace_id);
      const found = byPerson.get(item.person_id);
      if (found) {
        for (const id of item.project_ids ?? []) {
          if (!found.projectIds.includes(id)) found.projectIds.push(id);
        }
        continue;
      }
      byPerson.set(item.person_id, {
        person_id: item.person_id,
        full_name: item.full_name,
        slug: item.slug,
        workspaceSlug: ws?.slug ?? '',
        workspaceName: ws?.name ?? '',
        projectIds: [...(item.project_ids ?? [])],
      });
    }
    return [...byPerson.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
  });

  let query = $state('');

  /**
   * Contactos, organizaciones y conversaciones (`$lib/palette-search`): se
   * buscan en el servidor con una pausa corta, y mientras llega la respuesta
   * se quedan las filas de la anterior en vez de parpadear a vacío.
   */
  let searchTerm = $state('');
  $effect(() => {
    const next = paletteSearchTerm(query);
    const timer = setTimeout(() => (searchTerm = next), 150);
    return () => clearTimeout(timer);
  });
  // A date written whole also finds that day's performances and bolos.
  let searchDay = $derived(
    searchTerm ? parseDayQuery(searchTerm.toLowerCase(), { today: todayIso, locales: [localeTag, 'es', 'ca', 'en'] }) : null,
  );
  const findQuery = createQuery(
    ownedStore(() => ({
      ...paletteSearchQueryOptions(searchTerm, workspaces.map((w) => w.id), searchDay),
      enabled: open && searchTerm.length >= 2 && workspaces.length > 0,
      placeholderData: (prev: unknown) => prev as never,
    })),
  );
  let finds = $derived(
    paletteFindRows(paletteSearchTerm(query) ? $findQuery.data : undefined, {
      teamPersonIds: new Set(people.map((p) => p.person_id)),
      workspaces,
      spaceLabel: spaceName,
      dayLabel: (iso: string) => localeDayMonth(iso, localeTag),
    }),
  );
  /** Aún buscando lo que se acaba de escribir: no es lo mismo que «nada». */
  let finding = $derived(
    !!paletteSearchTerm(query) && (searchTerm !== paletteSearchTerm(query) || $findQuery.isFetching),
  );
  /**
   * Las filas remotas que hay en pantalla son de lo escrito antes: durante la
   * pausa y hasta que llega la respuesta. Se quedan donde están, para que la
   * lista no salte, pero atenuadas y fuera de juego: ↵ nunca abre un contacto
   * de la búsqueda anterior. Las filas locales (equipo, espectáculos, crear)
   * responden ya.
   */
  let findStale = $derived(
    !!paletteSearchTerm(query) && (searchTerm !== paletteSearchTerm(query) || $findQuery.isPlaceholderData),
  );
  /** null = top-level (spaces); `s:<slug>` = that space's projects;
      `p:<id>` = that project's lines. */
  let drill = $state<string | null>(null);
  let staged = $state<string[]>([]);
  let cur = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);

  /**
   * `day` NO ES UN CONTENEDOR, y por eso va el último y no se puede fijar.
   * Los otros cuatro son cosas que existen y se pueden apilar en el scope; un
   * día es un DESTINO. Comparte la lista porque comparte el gesto —escribes y
   * te lleva— y porque el ⌘K ya es la única puerta de navegación que esta app
   * tiene: inventarle otra ventana para escribir una fecha sería la segunda.
   */
  type Kind =
    | 'scope'
    | 'space'
    | 'project'
    | 'line'
    | 'person'
    | 'contact'
    | 'organization'
    | 'conversation'
    | 'venue'
    | 'performance'
    | 'bolo'
    | 'day'
    | 'create';
  /** Las filas que se abren y no se fijan: un día, un «crear» y lo que busca
      `palette-search`. Ninguna entra en el ámbito. */
  const GOES = new Set<Kind>(['scope', 'day', 'create', 'contact', 'organization', 'conversation', 'venue', 'performance', 'bolo']);
  interface Row {
    token: string;
    kind: Kind;
    name: string;
    path: string;
    drill: string | null;
    /** for lines: the raw kind (tour/season/…) driving its glyph + label */
    lineKind?: string;
    /** for a «crear» row: what it opens */
    create?: PaletteCreate;
    /** for a found row (contact, organization, conversation…): where it goes */
    href?: string;
    /** for a found row without a page (a bolo): the vistazo it opens */
    peek?: PeekTarget;
    symbol?: string | null;
    project?: (typeof projectIndex)[number];
    /** for a project: its space, whose trade its kind word speaks (tarea 142) */
    workspaceId?: string;
    /** for a saved or recent scope: what it scopes, applied whole */
    tokens?: string[];
    /** for a saved scope: it is the scope on screen */
    current?: boolean;
    /** a found row from the search before this one: shown, not in play */
    stale?: boolean;
  }
  interface Group {
    key: Kind;
    header: string;
    rows: Row[];
    /** Shown INSTEAD of rows when a group has none but still has something
     *  true to say — "still loading" is not the same fact as "nobody". */
    note?: string;
  }

  /** Screen readers announce the kind even when the heading is out of view. A «crear» row
      has none: its name already says «nueva …». */
  const KIND_KEY: Record<Exclude<Kind, 'create' | 'scope'>, string> = {
    space: 'picker.kind_space',
    project: 'picker.kind_project',
    line: 'picker.kind_line',
    person: 'planner.board_person_one',
    contact: 'palette.kind_contact',
    organization: 'palette.kind_organization',
    conversation: 'picker.kind_conversation',
    venue: 'peek.kind_venue',
    performance: 'peek.kind_performance',
    bolo: 'peek.kind_bolo',
    day: 'palette.kind_day',
  };

  function labelFor(token: string): string {
    const { kind, key } = parsePin(token);
    // Chokepoint: this label is the staged chip AND its "Unstage …" aria-label.
    if (kind === 'space') return spaceName(workspaces.find((w) => w.slug === key)?.name ?? key);
    if (kind === 'project') return projectIndex.find((p) => p.id === key)?.name ?? t('picker.kind_project', locale);
    if (kind === 'person')
      return people.find((p) => p.person_id === key)?.full_name ?? t('planner.board_person_one', locale);
    return lineIndex.find((l) => l.id === key)?.name ?? t('picker.kind_line', locale);
  }
  /**
   * What a scope's mark needs (ADR-324): a show in ITS hue and letters (a
   * line borrows its show's), a company by its name, a person by theirs —
   * the team, so with the house ring.
   */
  function markFor(token: string) {
    const { kind, key } = parsePin(token);
    const line = kind === 'line' ? lineIndex.find((l) => l.id === key) : null;
    const projectId = kind === 'project' ? key : line?.projectId;
    const project = projectId ? projectIndex.find((p) => p.id === projectId) : null;
    return { kind, line, project };
  }

  /** Lowercased and stripped of diacritics \u2014 "Vill\u00e9" \u2192 "ville". */
  function fold(s: string): string {
    return s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }
  // Longer help belongs in the field's tooltip, never in the typing area.
  // Suggest only names available to this viewer.
  function hintWord(name: string): string {
    return fold(name).match(/[a-z0-9]{2,}/)?.[0] ?? '';
  }
  let examples = $derived(
    [workspaces[0]?.name, projectIndex[0]?.name, lineIndex[0]?.name]
      .filter((n): n is string => !!n)
      .map(hintWord)
      .filter(Boolean),
  );
  let searchHelp = $derived.by(() => {
    if (mode === 'add') return undefined;
    if (!examples.length) return t(mode === 'filter' ? 'palette.placeholder' : 'palette.search_placeholder', locale);
    return t(mode === 'filter' ? 'palette.placeholder_try' : 'palette.search_placeholder_try', locale, {
      examples: examples.map((word) => `“${word}”`).join(', '),
    });
  });
  // The field stays short even in the phone capsule. The accessible name
  // still names every axis of the filter.
  const phone = new MediaQuery(MOBILE_QUERY, false);
  let placeholder = $derived(t(
    mode === 'add' ? 'palette.add_placeholder'
      : mode === 'search' ? 'shell.search_everything'
      : phone.current ? 'shell.search' : 'palette.placeholder',
    locale,
  ));

  function spaceRow(w: NavWorkspace, canDrill: boolean): Row {
    // Chokepoint: `name` feeds both the row and its "Drill into …" aria-label.
    return { token: `s:${w.slug}`, kind: 'space', name: spaceName(w.name), symbol: w.mark_url, path: '', drill: canDrill ? `s:${w.slug}` : null };
  }
  function projectRow(p: (typeof projectIndex)[number], canDrill: boolean, path: string): Row {
    return { token: `p:${p.id}`, kind: 'project', name: p.name, project: p, path, drill: canDrill ? `p:${p.id}` : null, workspaceId: p.workspaceId };
  }
  function lineRow(l: (typeof lineIndex)[number], path: string): Row {
    return { token: `l:${l.id}`, kind: 'line', name: l.name, path, drill: null, lineKind: l.kind };
  }
  /** A person never drills: they hold nothing to descend into. */
  function personRow(p: PersonEntry, path: string): Row {
    return { token: personPin(p.person_id), kind: 'person', name: p.full_name, path, drill: null };
  }

  /**
   * The saved scopes and the recents (ADR-203 § 6, from the scope pill's
   * dialog that is gone): the first rows of the search with nothing typed.
   * The scope on screen is marked among the saved and left out of the
   * recents (it is the tag in the field).
   */
  const pins = usePins();
  const scopes = useScopes();
  function scopeRow(sc: { name: string; tokens: string[] }, group: 'saved' | 'recent'): Row {
    return {
      token: `${group}:${sc.tokens.join(',')}`,
      kind: 'scope',
      name: sc.name,
      path: '',
      drill: null,
      tokens: [...sc.tokens],
      current: group === 'saved' && sameSet(sc.tokens, pins.pins),
    };
  }
  let scopeGroups = $derived<Group[]>(
    mode === 'search'
      ? ([
          // Saved scopes are no longer shown (review m2): since the selector at
          // the top (S10) nothing can rename or delete one. The recents renew themselves.
          {
            key: 'scope',
            header: t('shell.recent', locale),
            rows: scopes.recent.filter((r) => !sameSet(r.tokens, pins.pins)).map((r) => scopeRow(r, 'recent')),
          },
        ] as Group[]).filter((g) => g.rows.length > 0)
      : [],
  );

  // Results grouped under section headers (Spaces / Projects / Working lines).
  // Filter mode surfaces all three; browsing shows just the current level's.
  const descriptions: Partial<Record<CreateKind, string>> = {
    deal: t('palette.deal_hint', locale),
    performance: t('palette.performance_hint', locale),
    date: t('palette.date_hint', locale),
  };
  const createRow = (c: PaletteCreate): Row => ({
    token: `c:${c.kind}`,
    kind: 'create',
    name: t(CREATE_LABEL_KEYS[c.kind], locale),
    path: c.title ? (locale === 'en' ? `"${c.title}"` : `«${c.title}»`) : descriptions[c.kind] ?? '',
    drill: null,
    create: c,
  });
  const kindRows = (kinds: CreateKind[]) => kinds.map((kind) => createRow({ kind, title: '' }));
  let groups = $derived.by<Group[]>(() => {
    const q = query.trim().toLowerCase();
    // «Añadir» (S5): only what can be made. Typed, what the words name.
    if (mode === 'add') {
      if (q) return [{ key: 'create', header: t('palette.create', locale), rows: paletteCreates(query, can).map(createRow) }];
      const menu = addMenu(herePath, hereSearch, can);
      return (
        [
          { key: 'create', header: t('palette.add_here', locale), rows: kindRows(menu.here) },
          { key: 'create', header: t('palette.add_any', locale), rows: kindRows(menu.any) },
        ] as Group[]
      ).filter((g) => g.rows.length > 0);
    }
    if (q) {
      const spaces = workspaces
        .filter((w) => w.name.toLowerCase().includes(q) || w.slug.includes(q))
        .map((w) => spaceRow(w, false));
      const projects = projectIndex
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.slug.includes(q) ||
            p.workspaceName.toLowerCase().includes(q),
        )
        .map((p) => projectRow(p, false, spaceName(p.workspaceName)));
      const lines = lineIndex
        .filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            l.projectName.toLowerCase().includes(q) ||
            l.kind.includes(q),
        )
        .map((l) => lineRow(l, l.projectName));
      // Names are the one field where diacritics are unavoidable and nobody
      // types them: "ville" has to find "Anouk Villé". The other three match
      // on slugs and kinds, which are already ASCII, so only people normalise.
      const nq = fold(q);
      // Una fecha escrita es un destino, y solo aparece si se puede leer
      // ENTERA: `parseDayQuery` devuelve el día o nada, nunca una aproximación.
      const parsedDay = parseDayQuery(q, { today: todayIso, locales: [localeTag, 'es', 'ca', 'en'] });
      // A day lands in the Planner: none while the space does not use it (ADR-132).
      const dayRows: Row[] = parsedDay && lensOn('planner')
        ? [
            {
              token: `d:${parsedDay}`,
              kind: 'day',
              name: localeDayMonth(parsedDay, localeTag),
              path: parsedDay,
              // No se fija: un día no es un contenedor (ver `Kind`).
              drill: null,
            },
          ]
        : [];
      // Lo que se puede crear con lo escrito; una fecha escrita es un destino,
      // no un título.
      const createRows: Row[] = (parsedDay ? [] : paletteCreates(query, can)).map(createRow);
      const persons = people
        .filter((p) => fold(p.full_name).includes(nq) || p.slug.includes(q))
        .map((p) => personRow(p, spaceName(p.workspaceName)));
      // An empty People group has three different meanings and they must not
      // look alike: still fetching · the feed could not be read · nobody
      // matches. Only the last one is silence.
      const found = (rows: typeof finds.contacts): Row[] =>
        rows.map((f) => ({ token: f.token, kind: f.kind, name: f.name, path: f.path, drill: null, href: f.href, peek: f.peek, stale: findStale }));
      const contacts = found(finds.contacts);
      // During a search, never clutter results with a "nobody on a cast" notice
      // when the user is looking for venues, cities, shows or performances.
      const peopleNote =
        persons.length > 0 || contacts.length > 0
          ? undefined
          : $teamQuery.isLoading
            ? t('palette.team_loading', locale)
            : $teamQuery.data?.absent
              ? t('palette.team_absent', locale)
              : undefined;
      return (
        [
          { key: 'space', header: t('picker.spaces', locale), rows: spaces },
          { key: 'project', header: t('picker.projects', locale), rows: projects },
          { key: 'line', header: t('picker.lines', locale), rows: lines },
          // Last, because it is the axis that is not a level of the others.
          { key: 'person', header: t('palette.team', locale), rows: persons, note: peopleNote },
          // What is found and opened, never pinned (`$lib/palette-search`).
          {
            key: 'contact',
            header: t('palette.contacts', locale),
            rows: contacts,
            note: contacts.length === 0 && finding ? t('palette.searching', locale) : undefined,
          },
          { key: 'organization', header: t('palette.organizations', locale), rows: found(finds.organizations) },
          { key: 'conversation', header: t('palette.conversations', locale), rows: found(finds.conversations) },
          { key: 'venue', header: t('palette.venues', locale), rows: found(finds.venues) },
          { key: 'performance', header: t('palette.performances', locale), rows: found(finds.performances) },
          { key: 'bolo', header: t('conversations.bolos', locale), rows: found(finds.bolos) },
          { key: 'day', header: t('palette.day', locale), rows: dayRows },
          // The last: what you can make, after what already exists.
          { key: 'create', header: t('palette.create', locale), rows: createRows },
        ] as Group[]
      ).filter((g) => g.rows.length > 0 || g.note);
    }
    if (drill === null) {
      return [
        ...scopeGroups,
        { key: 'space', header: t('picker.spaces', locale), rows: workspaces.map((w) => spaceRow(w, true)) },
      ];
    }
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      return [
        {
          key: 'project',
          header: t('picker.projects', locale),
          rows: projectIndex.filter((p) => p.workspaceSlug === key).map((p) => projectRow(p, true, '')),
        },
      ];
    }
    // Inside a project: its lines, and who is on it. The people are here
    // because this is the one place that knows the project — `project_ids` on
    // the team feed is what makes "who is on this show" answerable without a
    // second request.
    return (
      [
        {
          key: 'line',
          header: t('picker.lines', locale),
          rows: lineIndex.filter((l) => l.projectId === key).map((l) => lineRow(l, '')),
        },
        {
          key: 'person',
          header: t('palette.team', locale),
          rows: people.filter((p) => p.projectIds.includes(key)).map((p) => personRow(p, '')),
        },
      ] as Group[]
    ).filter((g) => g.rows.length > 0);
  });
  /** The rows the keys and ↵ move through: a stale one is not among them. */
  let flatRows = $derived(groups.flatMap((g) => g.rows).filter((r) => !r.stale));
  let activeRow = $derived(flatRows[cur]);
  let pinnable = $derived(activeRow && !GOES.has(activeRow.kind));
  let rowIndex = $derived(new Map(flatRows.map((r, i) => [r, i])));
  const optionId = (i: number) => `${uid}-opt-${i}`;
  /** The highlighted row, always one that exists (none with no rows). */
  let activeId = $derived(flatRows.length > 0 ? optionId(Math.min(cur, flatRows.length - 1)) : undefined);
  // The list changed under the highlight (a search answered, a group went):
  // it stays in range, never -1 and never past the last row.
  $effect(() => {
    const n = flatRows.length;
    untrack(() => {
      if (cur > n - 1) cur = Math.max(0, n - 1);
      else if (cur < 0) cur = 0;
    });
  });
  // The highlighted row never leaves the view: the list scrolls to it.
  let listEl: HTMLDivElement | undefined = $state();
  $effect(() => {
    const id = activeId;
    if (!id || !listEl) return;
    void tick().then(() => listEl?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView?.({ block: 'nearest' }));
  });
  /**
   * Typed, and nothing that exists answers: the search says so, even when
   * the typed words can still be made («Crear» below). Not while it is still
   * searching or the team still loading: that is not «nada» (the audit of
   * 29-11: the title and «Crear» alone read as the search not working).
   */
  let nothingFound = $derived(
    mode !== 'add' &&
      !!query.trim() &&
      !finding &&
      !$findQuery.isError &&
      !$teamQuery.isLoading &&
      groups.every((g) => g.key === 'create' || g.rows.length === 0),
  );

  /** A «crear» row does one thing, whatever the key: the palette gives way
      to the dialog. */
  function runCreate(r: Row) {
    if (!r.create) return;
    open = false;
    onCreate(r.create);
  }

  function openRow(r: Row) {
    if (r.kind === 'create') return runCreate(r);
    if (r.kind === 'scope') {
      onApplyScope(r.tokens ?? []);
      open = false;
      return;
    }
    if (r.peek) {
      open = false;
      openPeek(r.peek);
      return;
    }
    if (r.href) {
      void goto(r.href);
      open = false;
      return;
    }
    // Antes de `parsePin`: `d:` no es un pin y su gramática no lo conoce.
    if (r.kind === 'day') {
      void goto(plannerDayHref('day', r.path));
      open = false;
      return;
    }
    const { kind, key } = parsePin(r.token);
    if (kind === 'space') void goto(`/app/${key}/`);
    else if (kind === 'project') {
      const p = projectIndex.find((x) => x.id === key);
      if (p) void goto(projectUrl(p));
    } else if (kind === 'person') {
      // The dossier is per workspace, so the path needs one: the first
      // workspace this person was found in (see `people`).
      const p = people.find((x) => x.person_id === key);
      if (p?.workspaceSlug && p.slug) void goto(`/app/${p.workspaceSlug}/person/${p.slug}/`);
    } else {
      const l = lineIndex.find((x) => x.id === key);
      if (l) void goto(lineUrl(l));
    }
    open = false;
  }

  // Breadcrumb parts (label + optional up-target for the clickable crumbs).
  let crumb = $derived.by<{ label: string; up: string | null; here: boolean; space?: boolean }[]>(() => {
    if (query.trim())
      return [
        { label: t('picker.all', locale), up: '', here: false },
        { label: t('palette.results_for', locale, { query: query.trim() }), up: null, here: true },
      ];
    if (drill === null) return [{ label: t('picker.all', locale), up: null, here: true }];
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      const w = workspaces.find((x) => x.slug === key);
      return [
        { label: t('picker.all', locale), up: '', here: false },
        { label: spaceName(w?.name ?? key), up: null, here: true, space: true },
      ];
    }
    const proj = projectIndex.find((p) => p.id === key);
    return [
      { label: t('picker.all', locale), up: '', here: false },
      {
        label: spaceName(proj?.workspaceName ?? ''),
        up: proj ? `s:${proj.workspaceSlug}` : '',
        here: false,
        space: true,
      },
      { label: proj?.name ?? key, up: null, here: true },
    ];
  });

  function goHome() {
    drill = null;
    query = '';
    cur = 0;
  }
  function drillTo(target: string) {
    drill = target;
    query = '';
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  /** Up one level: filter → tree, project's lines → its space, space → top. */
  function goBack() {
    if (query.trim()) {
      query = '';
      cur = 0;
      return;
    }
    if (drill === null) return;
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      drill = null;
    } else {
      const proj = projectIndex.find((p) => p.id === key);
      drill = proj ? `s:${proj.workspaceSlug}` : null;
    }
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  function isStaged(token: string): boolean {
    return staged.includes(token);
  }
  function toggleStage(token: string) {
    staged = staged.includes(token) ? staged.filter((t) => t !== token) : [...staged, token];
  }
  function apply() {
    onApplyScope([...staged]);
    open = false;
  }
  /** «Acotar» from the search: this one thing alone, whatever was scoped. */
  function onlyFilter(r: Row) {
    return pins.pins.length === 1 && pins.pins[0] === r.token;
  }
  function narrow(r: Row) {
    onApplyScope(onlyFilter(r) ? [] : [r.token]);
    open = false;
  }
  /** The row's own gesture, by door (`rowAct`). */
  function actRow(r: Row) {
    if (rowAct(mode, !GOES.has(r.kind)) === 'stage') toggleStage(r.token);
    else openRow(r);
  }

  // ON A PHONE, THE ISLAND'S CAPSULE OPENS (ADR-305): the palette sits at
  // the foot, its field where the island was and over the keyboard when it
  // is up (`--keyboard-inset`, the frame's measure), results above it and a
  // × where the «+» was.
  let panelEl: HTMLDivElement | undefined = $state();
  let layerEl: HTMLDialogElement | undefined = $state();
  // Closed without going anywhere (Esc, the scrim), the focus goes back to
  // what opened it, not to <body> (the audit of 29-11). A row that opens a
  // record, a page or a dialog moves the focus there itself: only a focus
  // left on nothing is given back. The opener is read HERE, before
  // `showModal`: the dialog's focusing steps move the focus inside, and read
  // after them the opener was the palette itself, so nothing came back.
  let opener: HTMLElement | null = null;
  $effect(() => {
    if (!layerEl || layerEl.open) return;
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body && !layerEl.contains(active) ? active : null;
    layerEl.showModal();
  });

  // Reset + pre-stage the active scope whenever the palette opens.
  // «Añadir» on a phone brings no keyboard until the field is touched: what
  // this screen makes is three taps away, not behind the keys.
  $effect(() => {
    if (open) {
      query = '';
      drill = null;
      staged = [...initialTokens];
      cur = 0;
      jot = { state: 'idle' };
      const typeFirst = !(untrack(() => phone.current) && untrack(() => mode) === 'add');
      tick().then(() => (typeFirst ? inputEl : panelEl)?.focus());
    }
  });

  $effect(() => {
    if (open) return;
    const back = opener;
    opener = null;
    if (!back) return;
    void tick().then(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && back.isConnected) back.focus({ preventScroll: true });
    });
  });

  // Escape closes. ⌘K itself lives in the shell (/app/+layout), which loads
  // this palette the first time it opens. The key is spent here: over the
  // sheet (⌘K with a sheet open) the browser would otherwise pass the close request on to
  // the sheet once this dialog has left.
  $effect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || !open) return;
      e.preventDefault();
      open = false;
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /**
   * «Apunte suelto» without loss: the words stay in the field, and the
   * palette open, until the note is saved or queued. If it fails, the
   * palette says so in one line with «Reintentar» and «Seguir escribiendo»,
   * and the field still holds every word.
   */
  let jot = $state<{ state: 'idle' } | { state: 'saving' } | { state: 'failed' }>({ state: 'idle' });
  async function saveJot() {
    const text = query.trim();
    if (!onJot || !text || jot.state === 'saving') return;
    jot = { state: 'saving' };
    try {
      await onJot(text);
      jot = { state: 'idle' };
      open = false;
    } catch {
      jot = { state: 'failed' };
    }
  }
  function keepWriting() {
    jot = { state: 'idle' };
    void tick().then(() => inputEl?.focus());
  }

  function onInputKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cur = Math.max(0, Math.min(cur + 1, flatRows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cur = Math.max(cur - 1, 0);
    } else if (e.key === 'ArrowRight') {
      const r = flatRows[cur];
      // Only drill when the caret is at the end (so → can still move within
      // the typed text); with an empty query the caret is always at the end.
      const atEnd = !inputEl || inputEl.selectionStart === query.length;
      if (r?.drill && atEnd) {
        e.preventDefault();
        drillTo(r.drill);
      }
    } else if (e.key === 'ArrowLeft') {
      // Go up a level only when the caret is at the start — otherwise ← moves
      // within the typed text as usual.
      const atStart = inputEl && inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
      if (atStart && (query.trim() || drill !== null)) {
        e.preventDefault();
        goBack();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'add' && e.shiftKey && can.note && onJot && query.trim()) {
        void saveJot();
        return;
      }
      const r = flatRows[cur];
      // ↵ does what the click does; ⌘↵ opens; ⇧↵ narrows (search) or
      // applies the built scope (filter). See `enterAct`.
      const act = enterAct(mode, !!r && !GOES.has(r.kind), { meta: e.metaKey || e.ctrlKey, shift: e.shiftKey });
      if (act === 'apply') apply();
      else if (!r) return;
      else if (act === 'open') openRow(r);
      else if (act === 'narrow') narrow(r);
      else toggleStage(r.token);
    }
  }
  // Mobile bottom-sheet swipe-down to dismiss (iOS Safari safe, mirrors Peek/Dialog).
  let cmdkDragY = $state<number | null>(null);
  let cmdkSettling = $state(false);
  let cmdkDrag: { y0: number; lastY: number; lastT: number; v: number; moved: boolean; height: number } | null = null;
  $effect(() => {
    if (!open) {
      cmdkDragY = null;
      cmdkSettling = false;
      cmdkDrag = null;
      return;
    }
    const panel = panelEl;
    if (!panel || !phone.current) return;
    let t0 = 0;
    let x0 = 0;
    let startT = 0;
    let inChrome = false;
    let blocked = false;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        blocked = true;
        return;
      }
      const touch = e.touches[0]!;
      t0 = touch.clientY;
      x0 = touch.clientX;
      startT = performance.now();
      const target = e.target instanceof Element ? e.target : null;
      inChrome = Boolean(target?.closest('.cmdk__grab, .cmdk__head'));
      blocked = Boolean(target?.closest('input, textarea, select') || (inChrome && target?.closest('button, a')));
    };
    const onMove = (e: TouchEvent) => {
      if (blocked || e.touches.length !== 1) return;
      const touch = e.touches[0]!;
      const cy = touch.clientY;
      const cx = touch.clientX;
      if (!cmdkDrag) {
        const dy = cy - t0;
        const dx = Math.abs(cx - x0);
        if (dx > SHEET_SLOP && dx >= Math.abs(dy)) {
          blocked = true;
          return;
        }
        if (dy <= 0) return;
        if (!inChrome && listEl && listEl.scrollTop > 0) {
          blocked = true;
          return;
        }
        if (e.cancelable) e.preventDefault();
        if (dy <= (inChrome ? SHEET_SLOP / 2 : SHEET_SLOP)) return;
        cmdkDrag = { y0: t0, lastY: t0, lastT: startT, v: 0, moved: false, height: panel.offsetHeight || 400 };
        cmdkSettling = false;
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      cmdkDrag.v = (cy - cmdkDrag.lastY) / Math.max(1, now - cmdkDrag.lastT);
      cmdkDrag.lastY = cy;
      cmdkDrag.lastT = now;
      const dy = cy - cmdkDrag.y0;
      if (Math.abs(dy) > SHEET_SLOP / 2) cmdkDrag.moved = true;
      cmdkDragY = dragY(dy);
    };
    const onEnd = () => {
      blocked = false;
      if (!cmdkDrag) return;
      const { v, moved, height } = cmdkDrag;
      cmdkDrag = null;
      if (!moved || cmdkDragY === null) {
        cmdkDragY = null;
        return;
      }
      const closes = sheetCloses(cmdkDragY, v, height);
      cmdkSettling = !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
      cmdkDragY = null;
      if (closes) open = false;
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: false });
    panel.addEventListener('touchend', onEnd);
    panel.addEventListener('touchcancel', onEnd);
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', onEnd);
    };
  });
</script>

{#snippet rowIcon(kind: CreateKind | 'day' | 'create')}
  {#if kind === 'conversation'}
    <SectionIcon id="conversations" />
  {:else if kind === 'day' || kind === 'date'}
    <SectionIcon id="planner" />
  {:else if kind === 'note'}
    <SectionIcon id="notes" />
  {:else if kind === 'person'}
    {@render personGlyph()}
  {:else if kind === 'performance'}
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8.5 3h7M10 3v3h4V3M8.4 9.5 4 17m11.6-7.5L20 17M3 21h18" />
    </svg>
  {:else if kind === 'task'}
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="2.2" />
      <path d="m5 8.1 2 2 4-4.4" />
    </svg>
  {:else if kind === 'call'}
    <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 3Q4 1 5 3l.8 1.8-1 1.4a9 9 0 0 0 3 3l1.4-1 1.8.8q2 1 0 3C6.5 12 2 7.5 2 3Z" />
    </svg>
  {:else if kind === 'expense'}
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 14V3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v11l-2.5-1.6L8 14l-2.5-1.6Z" />
      <path d="M5.75 5.4h4.5M5.75 8.5h2.7" />
    </svg>
  {:else if kind === 'deal'}
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M1.5 10.8c4.8-2 7.1-9.2 4.5-8.3-2.2.8-3.5 13.2 2.1 5.6 1.6-2.2.6 4.4 3.3 1.1.9-1 1.8-.9 3.1-.9M2 13.5h12" />
    </svg>
  {:else if kind === 'import'}
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 1.8v8m-3.3-3.2L8 10l3.3-3.4M2 10.5v2A1.5 1.5 0 0 0 3.5 14h9a1.5 1.5 0 0 0 1.5-1.5v-2" />
    </svg>
  {:else}
    <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg>
  {/if}
{/snippet}

{#snippet scopeMark(token: string, dense = false)}
  {@const g = markFor(token)}
  {#if g.kind === 'person'}
    <ScopeGlyph kind="person" name={labelFor(token)} home {dense} />
  {:else if g.kind !== 'space'}
    <IdentityMark
      accent={g.project?.mark?.accent ?? 'var(--text-faint)'}
      initials={g.project?.mark?.initials}
      icon={g.project?.mark ? g.project.mark.icon : g.line?.projectIcon}
      markMode={g.project?.mark ? g.project.mark.markMode : g.line?.projectMarkMode}
      markUrl={g.project?.mark ? g.project.mark.markUrl : g.line?.projectMarkUrl}
      markStyle={g.project?.mark ? g.project.mark.markStyle : g.line?.projectMarkStyle}
      slug={g.project?.slug ?? g.line?.projectSlug}
      name={g.project?.name ?? g.line?.projectName}
      kind={g.line?.kind}
      size="var(--glyph)"
      mini={dense}
      decorative
    />
  {/if}
{/snippet}

{#if open}
  <!-- A modal <dialog> in the top layer, so it also opens over the sheet
       (⌘K with a sheet open), which is a modal itself. Esc is the
       browser's close request, and this one keeps it. -->
  <dialog
    bind:this={layerEl}
    class="cmdk__layer"
    aria-label={t(mode === 'filter' ? 'palette.filter_head' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale)}
    oncancel={(e) => {
      e.preventDefault();
      open = false;
    }}
  >
    <div class="cmdk__scrim" role="presentation" onpointerdown={() => (open = false)}>
      <!-- The press inside the panel is not the scrim's (which closes). -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        bind:this={panelEl}
        class="cmdk"
        class:cmdk--settling={cmdkSettling}
        style:--cmdk-y={cmdkDragY === null ? null : `${cmdkDragY}px`}
        role="group"
        tabindex="-1"
        ontransitionend={() => (cmdkSettling = false)}
        onpointerdown={(e) => e.stopPropagation()}
      >
        <div class="cmdk__grab" aria-hidden="true"><span class="cmdk__grip"></span></div>
        {#if mode !== 'search'}
          <p class="cmdk__head">{t(mode === 'filter' ? 'palette.filter_head' : 'palette.add_head', locale)}</p>
        {/if}
        <div class="cmdk__search">
          <span class="cmdk__field">
            <svg width="15" height="15" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="6.2" cy="6.2" r="4.2" />
              <path d="M9.4 9.4 12 12" />
            </svg>
            <input
              bind:this={inputEl}
              bind:value={query}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls="{uid}-list"
              aria-activedescendant={activeId}
              readonly={jot.state === 'saving'}
              {placeholder}
              title={searchHelp}
              aria-label={t(mode === 'filter' ? 'palette.filter_aria' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale)}
              oninput={() => {
                drill = null;
                cur = 0;
                if (jot.state === 'failed') jot = { state: 'idle' };
              }}
              onkeydown={onInputKey}
            />
          </span>
          <!-- A phone's way out, where the island's «+» was (ADR-305). -->
          <button
            type="button"
            class="cmdk__close hit"
            aria-label={t('palette.close_aria', locale, {
              what: t(mode === 'filter' ? 'palette.filter_head' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale),
            })}
            onclick={() => (open = false)}
            title={t('palette.esc', locale)}
          >
            <kbd>Esc</kbd>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9-9 9" /></svg>
          </button>
        </div>

        <div class="cmdk__list" id="{uid}-list" role="listbox" aria-label={t('palette.results', locale)} bind:this={listEl}>
          {#if mode !== 'add' && crumb.length > 1}
            <p class="cmdk__crumb">
              {#each crumb as c, i (i)}
                {#if i > 0}<span class="cmdk__crumb-sep" aria-hidden="true">›</span>{/if}
                {#if c.here}
                  <span class:space-name={c.space}>{c.label}</span>
                {:else if c.up === ''}
                  <button type="button" class="cmdk__crumb-link" class:space-name={c.space} onclick={goHome}>{c.label}</button>
                {:else if c.up}
                  <button type="button" class="cmdk__crumb-link" class:space-name={c.space} onclick={() => c.up && drillTo(c.up)}>{c.label}</button>
                {:else}
                  <span class:space-name={c.space}>{c.label}</span>
                {/if}
              {/each}
            </p>
          {/if}

          {#if nothingFound || (flatRows.length === 0 && !groups.some((g) => g.note))}
            <p class="cmdk__empty" role="status">{t('picker.no_match', locale)}</p>
          {/if}

          {#each groups as g (`${g.key}:${g.header}`)}
            <p class="cmdk__group">{g.header}</p>
            {#if g.rows.length === 0 && g.note}
              <p class="cmdk__note">{g.note}</p>
            {/if}
            {#each g.rows as r (r.token)}
              {@const gi = rowIndex.get(r) ?? -1}
              {@const aside = rowAside(mode, !GOES.has(r.kind))}
              <div
                class="cmdk__row"
                class:cmdk__row--on={gi >= 0 && gi === cur}
                class:cmdk__row--staged={mode === 'filter' && isStaged(r.token)}
                class:cmdk__row--stale={r.stale}
                inert={r.stale || undefined}
              >
                <!-- UN DÍA NO SE FIJA, SE ABRE. La fila principal apila un
                     contenedor en el scope, y eso solo tiene sentido para algo
                     que existe y filtra. Un día es un destino: su fila entera
                     hace lo que hace el botón `open` de las demás, así que no
                     hay dos gestos donde solo hay uno. -->
                <button
                  type="button"
                  class="cmdk__main"
                  role="option"
                  id={gi >= 0 ? optionId(gi) : undefined}
                  tabindex="-1"
                  aria-selected={gi >= 0 && gi === cur}
                  aria-current={r.current ? 'true' : undefined}
                  onmouseenter={() => gi >= 0 && (cur = gi)}
                  onclick={() => actRow(r)}
                >
                  {#if r.kind === 'create' || r.kind === 'day' || r.kind === 'conversation' || r.kind === 'performance'}
                    <span class="cmdk__icon" aria-hidden="true">
                      {@render rowIcon(r.create?.kind ?? r.kind)}
                    </span>
                  {:else if r.kind === 'organization' || r.kind === 'venue'}
                    <span class="cmdk__icon"><ChatMonogram name={r.name} kind={r.kind === 'venue' ? 'theatre' : null} /></span>
                  {:else if r.kind === 'bolo'}
                    {@const showId = r.peek?.kind === 'bolo' ? r.peek.projectId : null}
                    {@const show = projectIndex.find((x) => x.id === showId)}
                    <IdentityMark accent={show?.mark?.accent ?? 'var(--text-faint)'} icon={show?.mark?.icon}
                      initials={show?.mark?.initials} markMode={show?.mark?.markMode} markUrl={show?.mark?.markUrl} markStyle={show?.mark?.markStyle}
                      slug={show?.slug} name={show?.name ?? r.path} size="var(--glyph)" decorative />
                  {:else if r.kind === 'contact'}
                    <ScopeGlyph kind="person" name={r.name} />
                  {:else if r.kind === 'scope'}
                    {@render scopeMark(r.tokens?.[0] ?? '')}
                  {:else if r.kind === 'person' || r.kind === 'line'}
                    {@render scopeMark(r.token)}
                  {/if}
                  {#if r.kind !== 'create' && r.kind !== 'scope'}
                    <span class="visually-hidden">{r.kind === 'line' ? lineKindLabel(r.lineKind ?? '', locale) : t(KIND_KEY[r.kind], locale, undefined, r.workspaceId ? tradeFor(r.workspaceId) : undefined)}</span>
                  {/if}
                  <span class="cmdk__name" class:space-name={r.kind === 'space'}>
                    {#if r.kind === 'project'}
                      <IdentityMark variant="full" name={r.name} accent={r.project?.mark?.accent} icon={r.project?.mark?.icon}
                        markMode={r.project?.mark?.markMode} markUrl={r.project?.mark?.markUrl} markStyle={r.project?.mark?.markStyle}
                        slug={r.project?.slug} initials={r.project?.mark?.initials} size="var(--glyph)" decorative />
                      <span class="visually-hidden">{r.name}</span>
                    {:else if r.kind === 'space'}
                      <IdentityMark variant="full" space={{ name: r.name, mark: r.symbol }} name={r.name} size="var(--glyph)" decorative />
                      <span class="visually-hidden">{r.name}</span>
                    {:else}
                      {r.name}
                    {/if}
                    {#if r.path}<span class="cmdk__path">{r.path}</span>{/if}
                  </span>
                  {#if mode === 'filter' && isStaged(r.token)}
                    <svg class="cmdk__check" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10 4 4 8-9" /></svg>
                    <span class="visually-hidden">{t('palette.added', locale)}</span>
                  {/if}
                </button>
                {#if mode === 'search' && creation}
                  {@const editProjectId = r.kind === 'project' && r.project?.canEdit ? r.project.id : null}
                  {@const editSpace = r.kind === 'space' ? workspaceBySlug.get(parsePin(r.token).key) : null}
                  {@const editSpaceId = editSpace && managesSpaceIn(editSpace) ? editSpace.id : null}
                  {#if editProjectId || editSpaceId}
                    <button
                      type="button"
                      class="cmdk__aside cmdk__edit"
                      aria-label={editProjectId ? `${t('project.edit_title', locale)}: ${r.name}` : `${t('workspace.edit_title', locale)}: ${r.name}`}
                      data-testid={editProjectId ? 'cmdk-edit-project' : 'cmdk-edit-space'}
                      onclick={() => {
                        open = false;
                        if (editProjectId) creation.openEditProject(editProjectId);
                        else if (editSpaceId) creation.openEditWorkspace(editSpaceId);
                      }}>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" /></svg>
                    </button
                    >
                  {/if}
                {/if}
                {#if aside === 'open'}
                  <button type="button" class="cmdk__aside" aria-keyshortcuts="Meta+Enter Control+Enter" onclick={() => openRow(r)}>
                    <span class="cmdk__open-word">{t('palette.open', locale)}</span>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.5l9-9m-7 0h7v7" /></svg>
                  </button>
                {:else if aside === 'narrow'}
                  <button
                    type="button"
                    class="cmdk__aside"
                    aria-label={onlyFilter(r) ? t('project.clear_filter', locale) : t('palette.narrow_aria', locale, { name: r.name })}
                    onclick={() => narrow(r)}>{t(onlyFilter(r) ? 'project.clear_filter' : 'palette.narrow', locale)}</button
                  >
                {/if}
                {#if r.drill}
                  <button
                    type="button"
                    class="cmdk__chev"
                    aria-label={t('palette.drill_into', locale, { name: r.name })}
                    onclick={() => r.drill && drillTo(r.drill)}
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
                  </button>
                {/if}
              </div>
            {/each}
          {/each}
        </div>

        {#if mode === 'filter'}
          <div class="cmdk__staged">
            <div class="cmdk__selection" role="group" aria-label={t('palette.building', locale)}>
              {#if staged.length === 0}
                <span class="cmdk__staged-all">{t('palette.everything_none', locale)}</span>
              {:else}
                {#each staged as tok (tok)}
                  <span class="cmdk__tok">
                    {@render scopeMark(tok, true)}
                    <span class="cmdk__tok-label">{labelFor(tok)}</span>
                    <button type="button" class="cmdk__tok-x hit" aria-label={t('palette.unstage', locale, { name: labelFor(tok) })} onclick={() => toggleStage(tok)}>×</button>
                  </span>
                {/each}
              {/if}
            </div>
            <button
              type="button"
              class="cmdk__apply btn--primary btn--s"
              onclick={apply}
              aria-keyshortcuts="Shift+Enter"
              title="{t('palette.hint_apply', locale)} ⇧↵"
            >
              {staged.length === 0
                ? t('palette.apply', locale)
                : t(staged.length > 1 ? 'palette.apply_n_other' : 'palette.apply_n_one', locale, { n: staged.length })}
              <kbd class="keys" aria-hidden="true">⇧↵</kbd>
            </button>
          </div>
        {/if}

        {#if jot.state === 'failed'}
          <!-- The note did not save: the words are still in the field. -->
          <p class="cmdk__jot-failed" role="alert" data-testid="palette-jot-failed">
            <span>{t('palette.jot_failed', locale)}</span>
            <button type="button" class="cmdk__aside hit" onclick={() => void saveJot()}>{t('ui.retry', locale)}</button>
            <button type="button" class="cmdk__aside hit" onclick={keepWriting}>{t('palette.keep_writing', locale)}</button>
          </p>
        {/if}

        <div class="cmdk__foot">
          <span class="keys">
            <b>
              <span class="visually-hidden">↑↓</span>
              {#each [-90, 90] as angle (angle)}
                <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <g transform="rotate({angle} 8 8)"><path d="M3 8h10M9 4l4 4-4 4" /></g>
                </svg>
              {/each}
            </b>
            {t('picker.hint_move', locale)}
          </span>
          {#if activeRow?.drill}
            <span class="keys"><b>→</b> {t('palette.hint_drill', locale)}</span>
          {:else if mode !== 'add' && (drill || query.trim())}
            <span class="keys"><b>←</b> {t('picker.hint_back', locale)}</span>
          {/if}
          {#if mode === 'filter' && pinnable}
            <span class="keys"><b>↵</b> {t('palette.hint_toggle', locale)}</span>
            <span class="keys"><b>⌘↵</b> {t('palette.open', locale)}</span>
          {:else if mode === 'add'}
            <span class="keys"><b>↵</b> {t('palette.add_hint', locale)}</span>
            {#if can.note && onJot && query.trim()}
              <button
                type="button"
                class="cmdk__jot hit"
                disabled={jot.state === 'saving'}
                onclick={() => void saveJot()}
                data-testid="palette-jot"
              >
                <b class="cmdk__key">⇧↵</b> {t(jot.state === 'saving' ? 'palette.jot_saving' : 'palette.jot_hint', locale)}
              </button>
            {:else if can.note && onJot}
              <span class="keys"><b>⇧↵</b> {t('palette.jot_hint', locale)}</span>
            {/if}
          {:else}
            <span class="keys"><b>↵</b> {t('palette.open', locale)}</span>
            {#if pinnable}<span class="keys"><b>⇧↵</b> {t('palette.narrow', locale)}</span>{/if}
          {/if}
          <span class="cmdk__foot-new">
            <span class="visually-hidden">{t('palette.new', locale)}</span>
            {@render rowIcon('create')}
            <button type="button" onclick={() => onPickAction('new-space')}>{t('picker.kind_space', locale)}</button>
            {#if canProject}<button type="button" onclick={() => onPickAction('new-project')}>{t('picker.kind_project', locale)}</button>{/if}
            {#if canLine}<button type="button" onclick={() => onPickAction('new-line')}>{t('picker.kind_line', locale)}</button>{/if}
          </span>
        </div>
      </div>
    </div>
  </dialog>
{/if}

<style>
  @layer components-overrides {
    .cmdk__icon {
      --chat-mono: var(--glyph);
      flex: none;
      display: grid;
      place-items: center;
      inline-size: var(--glyph);
      color: var(--text-muted);
    }
    .cmdk__icon > :global(svg), .cmdk__check, .cmdk__aside svg, .cmdk__chev svg, .cmdk__foot-new svg, .cmdk__close svg {
      inline-size: 1.25em;
      block-size: 1.25em;
    }
    /* A found row of the search before this one: in place, quieter, out of play. */
    .cmdk__row--stale {
      opacity: var(--disabled-opacity);
    }
    .cmdk__jot-failed {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-xs);
      margin: 0;
      padding-block: var(--space-xs);
      padding-inline: var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
      color: var(--signal-error);
    }
    .cmdk__jot-failed > span {
      margin-inline-end: auto;
    }
    .cmdk__jot {
      gap: var(--space-2xs);
      padding-block: var(--line-hairline);
      padding-inline: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: none;
      color: var(--text-color);
      font: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .cmdk__jot:hover {
        background: var(--bg-hover);
      }
    }
    .cmdk__jot:disabled {
      color: var(--text-faint);
      cursor: progress;
    }

    /* The top layer's box, and nothing of its own: the scrim draws. */
    .cmdk__layer {
      position: fixed;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      overflow: visible;
    }
    .cmdk__layer::backdrop {
      background: transparent;
    }
    .cmdk__scrim {
      position: fixed;
      inset: 0;
      background: var(--peek-backdrop);
      backdrop-filter: blur(var(--space-2xs));
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding-block: min(14dvh, var(--space-xxl) * 2) var(--dialog-gutter);
    }
    .cmdk {
      --glyph: 1.5rem; /* same tile as the scope picker */
      --mark-name-ink: currentColor;
      --mark-name-gap: var(--space-s);
      display: flex;
      flex-direction: column;
      inline-size: min(var(--sheet-inline), 100% - var(--dialog-gutter) * 2);
      max-block-size: 100%;
      background: var(--dialog-paper);
      border: var(--line-hairline) solid var(--dialog-edge);
      border-radius: var(--sheet-radius);
      box-shadow: var(--box-shadow-4);
      overflow: clip;
      color: var(--text-color);
      font-size: var(--text-s);
    }
    .cmdk__head {
      margin: 0;
      padding: var(--space-m) var(--space-m) 0;
      color: var(--heading-color);
      font-size: var(--text-l);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
    }
    .cmdk__search, .cmdk__field {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      color: var(--text-muted);
    }
    .cmdk__search {
      padding: var(--space-s) var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .cmdk__field {
      flex: 1;
      min-inline-size: 0;
    }
    .cmdk__search:has(input:focus-visible) {
      border-color: var(--border-color-dark);
    }
    .cmdk__field svg {
      flex: none;
      inline-size: var(--text-l);
      block-size: var(--text-l);
    }
    .cmdk__search input {
      flex: 1;
      min-inline-size: 0;
      padding: 0;
      block-size: var(--control-size-m);
      border: 0;
      outline: none;
      box-shadow: none;
      background: none;
      font: inherit;
      font-size: max(var(--text-m), var(--text-field-min));
      color: var(--heading-color);
    }
    .cmdk__search input::placeholder {
      color: var(--text-muted);
      opacity: 1;
    }
    .cmdk__close, .cmdk__chev, .cmdk__aside, .cmdk__crumb-link, .cmdk__foot-new button, .cmdk__tok-x {
      display: inline-grid;
      place-items: center;
      flex: none;
      padding: 0 var(--space-xs);
      border: 0;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      cursor: pointer;
      min-block-size: max(var(--touch-target), var(--control-size-xs));
    }
    @media (pointer: coarse) {
      .cmdk__close, .cmdk__chev, .cmdk__aside, .cmdk__tok-x {
        min-inline-size: var(--touch-target);
      }
    }
    .cmdk__close {
      font-size: var(--text-xs);
      border: var(--line-hairline) solid var(--dialog-edge);
      background: var(--bg-light);
      padding-inline: var(--space-s);
    }
    .cmdk__close svg {
      display: none;
    }
    kbd, .cmdk__foot b {
      font: inherit;
      font-weight: 500;
    }
    .cmdk__list {
      max-block-size: min(72dvh, 40rem);
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-s) var(--space-s) var(--space-m);
      scroll-padding-block-end: var(--space-m);
      /* The paper scrolls over the shadow at the end of the list. */
      background:
        linear-gradient(transparent, var(--dialog-paper) 60%) bottom / 100% var(--space-l) no-repeat local,
        linear-gradient(transparent, color-mix(in oklch, var(--text-color) 9%, transparent)) bottom / 100% var(--space-m) no-repeat scroll;
    }
    .cmdk__crumb, .cmdk__group {
      margin: 0;
      padding: var(--space-xs) var(--space-s);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-muted);
    }
    .cmdk__crumb {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      font-weight: 400;
      overflow-wrap: anywhere;
    }
    .cmdk__crumb-link {
      padding: 0;
      font-weight: 500;
      flex-shrink: 1;
    }
    .cmdk__row + .cmdk__group {
      margin-block-start: var(--space-s);
    }
    .cmdk__row, .cmdk__main {
      display: flex;
      align-items: center;
      border-radius: var(--radius-m);
    }
    .cmdk__row--on, .cmdk__row:focus-within {
      background: var(--bg-light);
    }
    .cmdk__main {
      flex: 1;
      min-inline-size: 0;
      gap: var(--space-s);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding: var(--space-xs) var(--space-s);
      border: 0;
      background: transparent;
      text-align: start;
      cursor: pointer;
      font: inherit;
      font-weight: 500;
      color: var(--heading-color);
    }
    /* The line cell matches the shared [class*="chip--"] rule. Keep the
       project icon at its natural size and the two halves together. */
    .cmdk :global(.mark__chip--line) {
      padding: 0;
    }
    .cmdk :global(.mark:has(> .mark__kind)) {
      gap: 0;
    }
    .cmdk__main :global(.sg) {
      min-inline-size: var(--glyph);
    }
    .cmdk__name {
      flex: 1;
      min-inline-size: 0;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      overflow-wrap: anywhere;
    }
    .cmdk__name.space-name {
      font-size: var(--text-m);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
    }
    .cmdk__path {
      font-weight: 400;
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-inline-size: 52%;
    }
    @media (hover: hover) {
      .cmdk__row:not(:hover, :has(:focus-visible)) .cmdk__edit {
        pointer-events: none;
        opacity: 0;
      }
    }
    .cmdk__aside {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      margin-inline-end: var(--space-xs);
      font-size: var(--text-xs);
      font-weight: 500;
    }
    .cmdk__chev, .cmdk__tok-x {
      inline-size: max(var(--control-size-m), var(--touch-target));
      align-self: stretch;
    }
    .cmdk__empty, .cmdk__note {
      margin: 0;
      padding: var(--space-s);
      color: var(--text-muted);
    }
    .cmdk__empty {
      padding: var(--space-l);
      text-align: center;
    }
    .cmdk__staged, .cmdk__foot {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
    }
    .cmdk__selection {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      flex: 1;
      min-inline-size: 0;
      max-block-size: 16dvh;
      overflow-y: auto;
      gap: var(--space-xs);
      padding: var(--space-2xs);
    }
    .cmdk__tok {
      --glyph: 1rem; /* compact mark inside the chip */
      display: inline-flex;
      align-items: center;
      max-inline-size: 100%;
      gap: var(--space-xs);
      padding-inline-start: var(--space-s);
      border-radius: var(--radius-l);
      background: var(--bg-light);
      font-weight: 500;
      color: var(--heading-color);
    }
    .cmdk__tok-label {
      overflow-wrap: anywhere;
    }
    .cmdk__tok-x {
      inline-size: max(var(--control-size-xs), var(--touch-target));
      font-size: var(--text-m);
    }
    .cmdk__apply {
      border-radius: var(--radius-m);
      flex: none;
      max-inline-size: 58%;
      white-space: normal;
      min-block-size: max(var(--control-size-s), var(--touch-target));
    }
    .cmdk__apply kbd {
      font-size: var(--text-xs);
    }
    .cmdk__foot {
      flex: none;
      gap: var(--space-xs) var(--space-m);
      flex-wrap: wrap;
      font-size: var(--text-xs);
      background: color-mix(in oklch, var(--bg-light) 55%, var(--dialog-paper));
    }
    .cmdk__foot .keys, .keys b, .cmdk__jot {
      display: inline-flex;
      align-items: center;
      flex: none;
      white-space: nowrap;
    }
    .cmdk__foot b {
      color: var(--heading-color);
      margin-inline-end: var(--space-2xs);
    }
    .cmdk__foot-new {
      margin-inline-start: auto;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-2xs);
      font-weight: 500;
      color: var(--heading-color);
    }
    .cmdk__foot-new button {
      color: inherit;
      min-inline-size: var(--touch-target);
      padding-inline: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-s);
      background: var(--bg-ultra-light);
    }
    @media (hover: hover) and (pointer: fine) {
      .cmdk__row:not(.cmdk__row--on, :hover, :focus-within) .cmdk__aside {
        opacity: 0;
        pointer-events: none;
      }
      .cmdk__row:hover {
        background: var(--bg-light);
      }
      .cmdk__aside:hover, .cmdk__chev:hover, .cmdk__foot-new button:hover,
      .cmdk__tok-x:hover, .cmdk__close:hover, .cmdk__crumb-link:hover {
        color: var(--heading-color);
        background: var(--bg-box-hover);
      }
    }
    @media (max-width: 47.999rem), (pointer: coarse) {
      .cmdk .keys, .cmdk__key, .cmdk__close kbd {
        display: none;
      }
      .cmdk__row .cmdk__aside {
        justify-content: center;
        min-inline-size: var(--touch-target);
      }
      .cmdk__open-word {
        position: absolute;
        clip-path: inset(50%);
      }
      .cmdk__close {
        inline-size: var(--sheet-close);
        block-size: var(--sheet-close);
        border-radius: var(--radius-circle);
      }
      .cmdk__close svg {
        display: block;
      }
    }
    .cmdk__grab {
      display: none;
    }
    /* The search field rests over the phone keyboard (ADR-305), flush to the
       bottom edge so no floating gap exposes content underneath. */
    @media (max-width: 47.999rem) {
      .cmdk__scrim {
        --bottom: var(--keyboard-inset, 0px);
        align-items: flex-end;
        padding: max(var(--space-s), var(--vv-top, 0px)) 0 var(--bottom);
        touch-action: none;
      }
      .cmdk {
        inline-size: 100%;
        max-block-size: calc(var(--vv-height, 100dvh) - var(--space-s));
        border-end-start-radius: 0;
        border-end-end-radius: 0;
        transform: translateY(var(--cmdk-y, 0));
      }
      .cmdk--settling {
        transition: transform var(--morph-duration) var(--ease-snappy);
      }
      .cmdk__grab {
        display: grid;
        place-items: center;
        flex: none;
        block-size: var(--sheet-grab);
        touch-action: none;
        cursor: grab;
      }
      .cmdk__grip {
        inline-size: var(--sheet-grip-inline);
        block-size: var(--sheet-grip-block);
        border-radius: var(--radius-circle);
        background: var(--border-color-dark);
      }
      .cmdk__list {
        max-block-size: none;
      }
      .cmdk__search {
        order: 1;
        border: 0;
        padding-block: var(--space-xs) max(var(--space-s), env(safe-area-inset-bottom));
        background: var(--dialog-paper);
      }
      .cmdk__field {
        border-radius: var(--radius-circle);
        padding-inline: var(--space-m);
        background: var(--bg-light);
        border: var(--line-hairline) solid var(--border-color-dark);
      }
      .cmdk__field:focus-within {
        border-color: var(--text-muted);
      }
      .cmdk__name:not(.space-name) {
        align-items: flex-start;
        flex-direction: column;
        gap: var(--space-2xs);
      }
      .cmdk__name :global(.mark), .cmdk__path {
        max-inline-size: 100%;
      }
      .cmdk__foot {
        padding-block: var(--space-2xs);
        background: var(--dialog-paper);
        justify-content: center;
      }
      .cmdk__foot-new {
        margin-inline: auto;
      }
      .cmdk__foot-new button {
        font-size: var(--text-s);
        padding-inline: var(--space-s);
      }
    }
    @media (max-width: 47.999rem) and (prefers-reduced-motion: no-preference) {
      .cmdk {
        animation: cmdk-rise var(--morph-duration) var(--ease-snappy);
      }
    }
    @keyframes cmdk-rise {
      from {
        transform: translateY(var(--sheet-slide));
        opacity: 0;
      }
    }
  }
</style>
