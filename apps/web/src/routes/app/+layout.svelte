<script lang="ts">
  /**
   * App shell — Scope v2. Scope is PINS in a store, built from the frame's
   * one field (ADR-202 § 12: what is scoped is a tag inside it, the saved
   * scopes and the recents are the palette's first rows) and the ⌘K scope
   * builder — the manual pin UI (card chips, breadcrumb pin, ScopeStrip)
   * died 2026-07-17. Applying a scope from a non-lens surface lands on /app/today.
   * THE FRAME OF ADR-349 § 1 (Bloque 1). On a desktop the rail is hybrid
   * (`ScopeRail`): what you see, the time and the pulse at its head, the
   * sections and the active shows in its body, Apuntes and you at its foot;
   * the top bar is clean: where you are on its left, the field, the «+»,
   * calm and the theme on its right. On a phone there is no rail: one row at
   * the top (what you see · search · + · you) and ONE bar of sections at the
   * foot (`LensSwitcher` as `bar`): Hoy · Planificador · Proyectos · Oficina,
   * a guest's three. The island over the sections (ADR-305/306) and the big
   * clock (ADR-303) are gone. The time is still the way home: Hoy (ADR-137,
   * /app redirects).
   *
   * Settings stays a "mode" of the shell: when inside /settings a slim
   * <SettingsNav> aside returns, so the settings surface is unaffected.
   *
   * Creation lives here too (ADR-056): the three dialogs (line template
   * picker, project, space) are mounted once and opened via the creation
   * context from home cards, ⌘K actions and empty states.
   *
   * Preserved from the previous shell: auth gate, lens provider, realtime
   * + network presence, theme + DND account menu.
   * The selection store died with the sidebar (pins are the scope model).
   */

  import { page } from '$app/state';
  import { afterNavigate, goto, preloadCode, replaceState } from '$app/navigation';
  import { noteNavigation } from '$lib/back';
  import { env } from '$env/dynamic/public';
  import type { Snippet } from 'svelte';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import BrandMark from '$lib/components/BrandMark.svelte';
  import AccountMenu from '$lib/components/shell/AccountMenu.svelte';
  import ShellField from '$lib/components/shell/ShellField.svelte';
  import ScopePicker from '$lib/components/shell/ScopePicker.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';
  import { railProjects, sectionOf, type ShellSection } from '$lib/shell-nav';
  import { companySpaces, defaultCreateSpace } from '$lib/scope-picker';
  import CalmMark from '$lib/components/shell/CalmMark.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import { isReservedWorkspaceSlug } from '$lib/reserved-slugs';
  import { appLocale, LOCALE_TAG, setTrade, setWorkspaceTrades, t, tradeOf } from '$lib/i18n';
  import { setSeasonStarts } from '$lib/season-start.svelte';
  import { provideLens, type Lens } from '$lib/stores/lens.svelte';
  import { lensesOnFor, lensHref, lensOn, routedLensOf, setLensesOn } from '$lib/lenses.svelte';
  import LensOff from '$lib/components/LensOff.svelte';
  import LensSwitcher from '$lib/components/LensSwitcher.svelte';
  import PeekHost from '$lib/components/peek/PeekHost.svelte';
  import { provideCalm } from '$lib/stores/calm.svelte';
  import { providePins, parsePin, type PinKind } from '$lib/stores/pins.svelte';
  import { provideScopeDoor, type ScopeDoor } from '$lib/scope-door';
  import { scopeUrlToWrite } from '$lib/scope-url';
  import { provideScopes, sameSet as scopesSameSet } from '$lib/stores/scopes.svelte';
  import { provideCreation } from '$lib/stores/creation.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { START_QUERY_KEY, startQueryOptions } from '$lib/first-day-query';
  import { bootDone } from '$lib/boot';
  import { SPACE_ASKED_KEY, signupSpace, spaceAsk, untouched } from '$lib/first-day';
  import { hasSeen } from '$lib/help';
  import { mutateJSON } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import { toastCreated } from '$lib/created';
  import { noteFallback, noteFallbackBody } from '$lib/note';
  import { help, ensureHelp, markHelpSeen } from '$lib/help-seen.svelte';
  import { createEventType, scopeCreatePresets, scopeTaskTarget, type PaletteCreate } from '$lib/palette-create';
  import type { CreatedPerformance } from '$lib/plan-create';
  import {
    buildLineIndex,
    buildProjectIndex,
    resolveScope,
    workspacesOnScreen,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, teamQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { importSpaces, SETTINGS_SPACE_KEY, settingsWorkspace, spaceWriteWorkspaces, taskWorkspaces } from '$lib/workspace-role';
  import type { NetworkPresenceStore, RealtimeHandle } from '$lib/realtime';
  import { fetchJSON } from '$lib/api';
  import { hydrateFromBootstrap } from '$lib/bootstrap-client';
  import { useAhoraPreload } from '$lib/ahora-feeds.svelte';
  import { formatClock, viewerTimeZone } from '$lib/datetime';
  import { dayKeyInTz, plannerEntryView } from '$lib/planner';
  import { lensWarmReads, lineSparesData, warmLenses } from '$lib/lens-warm';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import {
    adoptCachedUser,
    clearSession,
    ensureSession,
    getAccessToken,
    probeOutcome,
    session,
  } from '$lib/session.svelte';
  import {
    flushWriteQueue,
    offlineQueue,
    queueableMutateJSON,
    recoverFromRestoredCrash,
    startQueryCache,
    startWriteQueueSync,
    wipeQueryCache,
  } from '$lib/offline';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';

  interface Props {
    children?: Snippet;
  }

  let { children }: Props = $props();

  const locale = appLocale();

  let workspaceSlug = $derived(page.params.workspace ?? '');
  let hasWorkspace = $derived(workspaceSlug.length > 0);
  let blocked = $derived(hasWorkspace && isReservedWorkspaceSlug(workspaceSlug));

  $effect(() => {
    if (blocked) goto('/', { replaceState: true });
  });

  const phone = new MediaQuery(MOBILE_QUERY, false);
  const scopeRail = lazy(() => import('$lib/components/shell/ScopeRail.svelte'));
  $effect(() => {
    if (!phone.current) void scopeRail.load();
  });

  // The device cache (ADR-144): hydrate the last-known answers before any
  // lens mounts, and keep writing them back while this frame lives. Started
  // here, at init, so the IndexedDB read runs alongside the session probe.
  const shellQueryClient = useQueryClient();
  const deviceCache = startQueryCache(shellQueryClient, () => session.user);
  onDestroy(deviceCache.stop);
  onDestroy(startWriteQueueSync(shellQueryClient));

  let authChecked = $state(false);
  onMount(async () => {
    // Session lives in httpOnly cookies (Phase 0.9) — only the server can
    // answer "am I signed in". ensureSession() also transparently refreshes
    // an expired access token, so a returning tab lands signed-in.
    const probe = ensureSession();
    // With a device cache the frame paints now, with its user and data; the
    // probe settles behind it. Without one, it waits for the probe as before.
    const cachedUser = await deviceCache.restored;
    if (cachedUser) {
      adoptCachedUser(cachedUser);
      authChecked = true;
    }
    const user = await probe;
    if (!user) {
      // No answer is not a refusal: offline, keep showing the last-known.
      if (cachedUser && probeOutcome() === 'unreachable') {
        adoptCachedUser(cachedUser);
        return;
      }
      authChecked = false;
      await clearSession();
      goto('/login', { replaceState: true });
      return;
    }
    // A cache written for someone else (cannot happen through the login,
    // which claims it): drop it and start this open again from the network.
    if (cachedUser && cachedUser.sub !== user.sub) {
      await wipeQueryCache();
      location.replace(location.href);
      return;
    }
    // Cold open or post-schema-bump on Hoy: resolve the initial reads in one
    // Worker round-trip (`/api/bootstrap`) before mounting the lens so it hits
    // warm TanStack cache instead of firing 11+ separate mobile requests.
    if (!cachedUser && page.url.pathname.startsWith('/app/today')) {
      const todayIso = dayKeyInTz(new Date().toISOString(), viewerTimeZone());
      const hydrated = await hydrateFromBootstrap(shellQueryClient, todayIso);
      if (hydrated) {
        // Persist the boot snapshot right away in the background instead of
        // waiting for the 1 s write throttle or holding Hoy's mount on IDB.
        void deviceCache.flush();
      }
    }
    authChecked = true;
  });

  const lens = provideLens('desk');
  const pins = providePins();
  const scopes = provideScopes();
  const creation = provideCreation();
  // Calm lives in the shell (its mark sits by the clock); each lens consumes it.
  const calm = provideCalm();
  let calmRestored = $state(false);
  let calmSeen: boolean | null = null;
  let calmAnnounce = $state('');
  $effect(() => {
    const on = calm.on;
    if (!calmRestored) return;
    if (calmSeen !== null && calmSeen !== on) calmAnnounce = t(on ? 'calm.announce_on' : 'calm.announce_off', locale);
    calmSeen = on;
  });

  onMount(() => {
    lens.restoreFromLocalStorage();
    pins.restoreFromLocalStorage();
    scopes.restoreFromLocalStorage();
    calm.restoreFromLocalStorage();
    // Keyboard `c` toggles calm globally (spec): with the same care as `n`,
    // never while typing, in a menu, over a dialog or held down.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'c' || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented) return;
      if (!shortcutFree()) return;
      e.preventDefault();
      calm.toggle();
    };
    // Announce the switch only once restored: a reload is not a change.
    calmRestored = true;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let rt = $state<RealtimeHandle | null>(null);
  let networkPresence = $state<NetworkPresenceStore | null>(null);

  // THE FRAME'S READS WAIT FOR THE SESSION (30-11, Neon): created here, at
  // init, they left before the session probe and before the device cache
  // was read, and came back 401 to be asked again alongside `/api/bootstrap`
  // (five reads twice on every cold open, competing with the one that fills
  // them). `authChecked` opens them: at once on a warm open (the device
  // cache answered), after the probe and the bootstrap on a cold one.
  const workspacesQuery = createQuery(ownedStore(() => ({ ...workspacesQueryOptions(), enabled: authChecked })));

  let defaultWorkspaceSlug = $derived($workspacesQuery.data?.items[0]?.slug ?? '');
  // The first-day panel (tarea 137): every section draws it instead of
  // itself with no space at all, or with only the untouched space the
  // signup left, which it names instead of creating another
  // (`$lib/first-day` § spaceAsk). Only on an answer: loading or failed,
  // nothing changes; while it is not known, neither the panel nor the section.
  let signup = $derived(
    $workspacesQuery.isSuccess ? signupSpace(($workspacesQuery.data?.items ?? []) as NavWorkspace[]) : null,
  );
  $effect(() => {
    if (signup) void ensureHelp();
  });
  let signupAsked = $derived(help.ready && hasSeen(help.seen, SPACE_ASKED_KEY));
  const signupStartQuery = createQuery(
    ownedStore(() => startQueryOptions(signup?.id, Boolean(signup) && help.ready && !signupAsked)),
  );
  // Once the section is on screen, a wait never takes it off: the spaces and
  // what was seen arrive in either order, and a remount loses its state.
  let painted = $state(false);
  let ask = $derived(
    spaceAsk({
      spaces: $workspacesQuery.isSuccess ? ($workspacesQuery.data?.items ?? []) as NavWorkspace[] : null,
      seen: help.seen,
      ready: help.ready,
      settled: help.settled ?? false,
      start: $signupStartQuery.isError ? null : $signupStartQuery.data,
      painted,
    }),
  );
  $effect(() => {
    if (authChecked && !blocked && ask === 'none') painted = true;
  });
  // The boot skeleton (app.html) stays until the frame has drawn: Hoy, the
  // open's landing, lets it go itself once its blocks have data; any other
  // page as soon as the frame is on screen.
  $effect(() => {
    if (authChecked && !blocked && !page.url.pathname.startsWith('/app/today')) bootDone();
  });
  // A signup space with something in it is a space in use: never asked again.
  $effect(() => {
    const start = $signupStartQuery.data;
    if (signup && help.ready && !signupAsked && start && !untouched(start)) markHelpSeen(SPACE_ASKED_KEY);
  });
  const newSpacePanel = lazy(() => import('$lib/components/NewSpacePanel.svelte'));
  $effect(() => {
    if (ask === 'create' || ask === 'name') void newSpacePanel.load();
  });

  // ── Scope model (pins → resolved scope) for the field's tag and the palette ──
  const projectsQuery = createQuery(ownedStore(() => ({ ...activeProjectsQueryOptions(), enabled: authChecked })));
  const linesQuery = createQuery(ownedStore(() => ({ ...allLinesQueryOptions(), enabled: authChecked })));
  let wsItems = $derived(($workspacesQuery.data?.items ?? []) as unknown as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(wsItems, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(
    buildLineIndex(wsItems, ($linesQuery.data?.items as RawLine[]) ?? []),
  );

  // ADR-128: the screen speaks the trade of the workspaces it shows. Set
  // here, once, for every lens and dialog; `t()` reads it.
  // ADR-132: and the lenses they use. Both read the same workspaces.
  // Tarea 78: and the month their season starts (`$lib/season-start.svelte`).
  let onScreen = $derived(workspacesOnScreen(workspaceSlug, pins.pins, wsItems, lineIndex, projectIndex));
  // The companies (S10): a team space or one with shows; the signup RPC
  // writes every space `personal`, so the kind alone misses them.
  let companyIds = $derived(new Set(companySpaces(wsItems, projectIndex).map((w) => w.id)));
  // Settings without a space in the URL (neon M6): the space in scope, else
  // the company space last worked in, never one they are a guest of.
  let lastTeamId = $state<string | null>(null);
  $effect(() => {
    const one = onScreen.length === 1 && companyIds.has(onScreen[0].id) ? onScreen[0].id : null;
    try {
      if (one) localStorage.setItem(SETTINGS_SPACE_KEY, one);
      lastTeamId = one ?? localStorage.getItem(SETTINGS_SPACE_KEY);
    } catch {
      lastTeamId = one;
    }
  });
  let menuWorkspaceSlug = $derived(workspaceSlug || settingsWorkspace(wsItems, onScreen, lastTeamId, companyIds)?.slug || '');
  $effect(() => {
    setTrade(tradeOf(onScreen));
    setWorkspaceTrades(wsItems);
    setLensesOn(lensesOnFor(onScreen));
    setSeasonStarts(onScreen, wsItems);
  });

  // A person pin is the one token whose label lives outside the nav caches —
  // it is a roster row, not a container — so the team feed is fetched ONLY
  // when a person is actually pinned. Same query key the planner and the
  // blackout dialog use, so on the planner this costs no request at all: the
  // cache is already warm. Without a name a chip would print a raw uuid.
  let hasPersonPin = $derived(pins.personIds().length > 0);
  const teamStore = ownedStore(() =>
    teamQueryOptions(
      wsItems.map((w) => w.id),
      { enabled: hasPersonPin },
    ),
  );
  const teamQuery = createQuery(teamStore);
  let personNameById = $derived(
    new Map(($teamQuery.data?.items ?? []).map((p) => [p.person_id, p.full_name])),
  );

  // A pinned person whose file was merged into another (plan 2026-10-22
  // § 6.2) would pin nobody: the pin lives in this browser, so it is
  // rewritten here, in the pins and in every saved or recent scope. Asked
  // once per set of pinned people; the rewrite changes the set, and the
  // second ask finds nothing to move.
  let askedPersonIds = '';
  $effect(() => {
    if (!authChecked) return;
    const ids = [...new Set([...pins.personIds(), ...scopes.personIds()])].sort().join(',');
    if (!ids || ids === askedPersonIds) return;
    askedPersonIds = ids;
    fetchJSON<{ into: Record<string, string> }>(`/api/person-merges/resolve?ids=${ids}`)
      .then(({ into }) => {
        const map = new Map(Object.entries(into ?? {}));
        if (map.size === 0) return;
        pins.rewritePersons(map);
        scopes.rewritePersons(map);
      })
      .catch(() => {
        // A pin that keeps pointing at a merged file is the state before
        // this existed: the chip says «persona», nothing breaks.
      });
  });

  function tokenLabel(tok: string): string {
    const { kind, key } = parsePin(tok);
    // The one chokepoint for a space name in the shell: the scope pill, its ×
    // aria-label and the auto-name of a saved scope all read from here.
    if (kind === 'space') return spaceName(wsItems.find((w) => w.slug === key)?.name ?? key);
    if (kind === 'project') return projectIndex.find((p) => p.id === key)?.name ?? t('picker.kind_project', locale);
    // Still loading, or a person who left the team: say the word, never the id.
    if (kind === 'person') return personNameById.get(key) ?? t('planner.board_person_one', locale);
    return lineIndex.find((l) => l.id === key)?.name ?? t('picker.kind_line', locale);
  }
  function tokenAccent(tok: string): string {
    const { kind, key } = parsePin(tok);
    if (kind === 'space') {
      const w = wsItems.find((x) => x.slug === key);
      return w ? accentVarFor(w) : 'var(--text-faint)';
    }
    if (kind === 'project')
      return projectIndex.find((p) => p.id === key)?.accent ?? 'var(--text-faint)';
    // A person has no accent of their own: hue is project identity (the glyph
    // ignores this value for `person`, and this keeps the pill honest too).
    if (kind === 'person') return 'var(--text-faint)';
    return lineIndex.find((l) => l.id === key)?.accent ?? 'var(--text-faint)';
  }
  function tokenKind(tok: string): PinKind {
    return parsePin(tok).kind;
  }
  function tokenLineKind(tok: string): string {
    const { kind, key } = parsePin(tok);
    if (kind !== 'line') return '';
    return lineIndex.find((l) => l.id === key)?.kind ?? '';
  }

  function scopeAutoName(tokens: string[]): string {
    return (
      tokens.map(tokenLabel).slice(0, 2).join(' + ') +
      (tokens.length > 2 ? ` +${tokens.length - 2}` : '')
    );
  }

  // Register-on-abandon: the combo you actually worked in enters Recent
  // when you LEAVE it — applying another scope, Clear, logout, tab close.
  // Never on intermediate chip edits (each × would flood Recent with
  // half-built states and evict the good ones). remember() self-guards
  // the empty combo and verbatim saved scopes.
  function rememberWorkingScope(incoming?: string[]) {
    const current = pins.pins;
    if (current.length === 0) return;
    if (incoming && scopesSameSet(current, incoming)) return;
    scopes.remember(scopeAutoName(current), current);
  }

  /** Off a lens route, a scope change goes to the lens you were working in
   *  (or Desk, the home). On a lens route it stays put: the lens refilters
   *  in place. */
  function landOnScopedLens() {
    if (!scopeSurface) void goto(lensHref(lensOn(lens.current) ? lens.current : 'desk'));
  }

  // THE SECTIONS LIVE IN THE FRAME (ADR-140; ADR-349 § 1): the LensSwitcher
  // is mounted once, in the rail on a desktop and at the foot on a phone, the
  // same on every page of /app, so it cannot move under the cursor.

  // Realtime is cross-origin (wss to supabase.co) and only drives the online
  // presence indicator: load `@supabase/realtime-js` and open the socket after
  // the shell has painted so it neither bloats the initial chunk nor competes
  // with Hoy's startup data requests for `/api/auth/token` and bandwidth.
  let disposed = false;
  $effect(() => {
    const url = env.PUBLIC_SUPABASE_URL;
    const anonKey = env.PUBLIC_SUPABASE_ANON_KEY;
    if (!painted || rt || !url || !anonKey) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { createRealtimeClient, NetworkPresenceStore } = await import('$lib/realtime');
        if (cancelled || disposed) return;
        const handle = createRealtimeClient(
          {
            PUBLIC_SUPABASE_URL: url,
            PUBLIC_SUPABASE_ANON_KEY: anonKey,
          },
          {
            getToken: getAccessToken,
            getUserId: () => session.user?.sub ?? null,
          },
        );
        rt = handle;
        networkPresence = new NetworkPresenceStore(handle);
      } catch (e) {
        console.warn('[realtime] init failed, continuing without presence:', e);
      }
    }, 1_500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    const slugs = $workspacesQuery.data?.items.map((h) => h.slug) ?? [];
    if (networkPresence && slugs.length > 0) {
      networkPresence.setWorkspaces(slugs);
    }
  });

  onDestroy(() => {
    disposed = true;
    networkPresence?.dispose();
    rt?.dispose();
  });

  let inSettings = $derived(/^\/app\/[^/]+\/settings(\b|\/|$)/.test(page.url.pathname));
  const settingsNav = lazy(() => import('$lib/components/SettingsNav.svelte'));
  $effect(() => {
    if (inSettings) void settingsNav.load();
  });

  // Which routed lens (if any) the current URL is showing. ADR-067: lens
  // routes are space-less — the space segment appears only on entity URLs.
  let routedLens = $derived<Lens | null>(routedLensOf(page.url.pathname));
  // Surfaces that carry the scope in the URL: the four lenses, the Desk
  // (the home, ADR-137) among them, and the frame's own pages of ADR-349
  // (Proyectos, Oficina, Apuntes), which read the same scope.
  let scopeSurface = $derived(routedLens !== null || /^\/app\/(projects|office|notes)\/?$/.test(page.url.pathname));

  // The lens store holds the lens you are working in. A lens route sets it;
  // an entity page reached from a lens (a person or a conversation opened
  // from Conversations) KEEPS it, so a scope change there lands back on that
  // lens instead of on Desk (drop 11-10).
  $effect(() => {
    const current = untrack(() => lens.current);
    if (routedLens && current !== routedLens) lens.set(routedLens);
  });

  // ── Alias resolution, inbound only (ADR-067) ─────────────────────────
  // /app/<segment>/… may arrive with a workspace ALIAS; canonical is the slug
  // (machine short-id). If the segment matches no slug but matches an alias,
  // swap it and replace the URL — links keep working, address bar shows
  // canonical, and everything downstream (?ws= API filters) sees slugs only.
  $effect(() => {
    if (!hasWorkspace || wsItems.length === 0) return;
    const seg = workspaceSlug;
    if (wsItems.some((w) => w.slug === seg)) return;
    const byAlias = wsItems.find((w) => w.alias === seg);
    if (byAlias) {
      const target =
        page.url.pathname.replace(`/app/${seg}`, `/app/${byAlias.slug}`) + page.url.search;
      void goto(target, { replaceState: true });
    }
  });

  // ── Scope ⇄ URL query (ADR-067 + addendum) ───────────────────────────
  // On scope surfaces the URL carries ?scope= live: pins → query via
  // replaceState (no history spam), and an explicit ?scope= in the URL
  // (pasted link, back/forward) → pins. A URL with NO scope param leaves
  // pins alone — personal continuity (localStorage) wins over absence.
  //
  // The URL speaks QUALIFIED SLUGS (`p:muk-cia/mamemi`,
  // `l:muk-cia/mamemi/gira-26-27`) while the pins store keeps uuid
  // identity — so renames never rot localStorage, and the address bar
  // stays human-readable. This boundary translates both ways off the nav
  // caches. Legacy uuid tokens (old copied links) parse forever; a
  // qualified token that no longer resolves once the caches settle
  // (renamed/revoked target in a stale shared link) is dropped.
  function serializePins(p: string[]): string {
    return p.join(',');
  }
  let navCachesSettled = $derived(
    $workspacesQuery.isSuccess && $projectsQuery.isSuccess && $linesQuery.isSuccess,
  );
  /**
   * A person keeps the UUID form in the address, deliberately. The qualified
   * slug trick exists so renames cannot rot a link, and it needs a cache to
   * translate through — but the person cache is only fetched once somebody is
   * pinned, so on the way IN there would be nothing to resolve against.
   * A person's identity is portable across workspaces anyway, while the slug
   * belongs to one workspace's dossier: there is no single qualified path to
   * write. The token stays opaque and stable.
   */
  function pinToUrlToken(pin: string): string {
    const { kind, key } = parsePin(pin);
    if (kind === 'space' || kind === 'person') return pin;
    if (kind === 'project') {
      const p = projectIndex.find((x) => x.id === key);
      return p ? `p:${p.workspaceSlug}/${p.slug}` : pin;
    }
    const l = lineIndex.find((x) => x.id === key);
    return l ? `l:${l.workspaceSlug}/${l.projectSlug}/${l.slug}` : pin;
  }
  /**
   * The token grammar of the address bar. It is a GROUP, not a character
   * class: `[spl]` matched the `p` of `pe:` and then demanded a colon, so a
   * person token failed the test — and failing this test is not inert. The
   * inbound effect rewrites the pins from whatever survives the filter, so a
   * dropped token does not merely fail to apply: it DELETES the pin that
   * wrote it, one navigation after you set it.
   */
  const URL_TOKEN = /^(?:pe|[spl]):.+/;
  function urlTokenToPin(tok: string): string | null {
    const { kind, key } = parsePin(tok);
    if (kind === 'space' || kind === 'person' || !key.includes('/')) return tok; // uuid form
    if (kind === 'project') {
      const [ws, slug] = key.split('/');
      const p = projectIndex.find((x) => x.workspaceSlug === ws && x.slug === slug);
      return p ? `p:${p.id}` : null;
    }
    const [ws, pslug, lslug] = key.split('/');
    const l = lineIndex.find(
      (x) => x.workspaceSlug === ws && x.projectSlug === pslug && x.slug === lslug,
    );
    return l ? `l:${l.id}` : null;
  }
  // BOTH effects read the address from `location`, not `page.url`:
  // replaceState (shallow routing) updates the real address bar but NOT the
  // reactive page.url — comparing against page.url left `existing`
  // permanently stale after our own writes (clearing pins then found
  // ''===null and never cleaned the bar; a stale read could even resurrect
  // a cleared scope). `page.url` is still read as the navigation trigger.
  $effect(() => {
    if (!scopeSurface) return;
    void page.url; // dependency: re-run on real navigations
    const raw = new URL(location.href).searchParams.get('scope');
    if (raw === null) return;
    const toks = raw.split(',').filter((t) => URL_TOKEN.test(t));
    const mapped = toks.map(urlTokenToPin);
    // Qualified tokens can't resolve before the caches land — this effect
    // re-runs as they fill. Only once settled do unresolvable ones drop.
    if (mapped.some((t) => t === null) && !navCachesSettled) return;
    const next = mapped.filter((t): t is string => t !== null);
    if (serializePins(next) !== serializePins(untrack(() => pins.pins))) {
      pins.set(next);
    }
  });
  // The first afterNavigate fires once SvelteKit's root exists (on a client
  // load, after the first mount returns): from then on shallow routing works.
  let routerReady = $state(false);
  afterNavigate((nav) => {
    routerReady = true;
    noteNavigation(nav);
  });
  $effect(() => {
    if (!scopeSurface) return;
    void page.url; // dependency: lens→lens navigation must re-run this
    const url = new URL(location.href);
    const existing = url.searchParams.get('scope');
    // Hold while an inbound scope is still waiting for the caches — writing
    // now would clobber a pasted link before it ever applied.
    if (existing && !navCachesSettled) {
      const toks = existing.split(',').filter((t) => URL_TOKEN.test(t));
      if (toks.some((t) => urlTokenToPin(t) === null)) return;
    }
    const ser = pins.pins.map(pinToUrlToken).join(',');
    // Never before the router has its root: see `scopeUrlToWrite`.
    const next = scopeUrlToWrite(url.href, ser, routerReady);
    if (next) replaceState(next, {});
  });

  // THE OTHER SECTIONS' CODE IS ON THE DEVICE BEFORE THE FIRST TAP. A section's
  // code used to be asked for when its tab was pressed, and the frame stood
  // still until all of it arrived (25 files for the Planner): on a phone, the
  // first change of section after every open waited for the network. Now it
  // is fetched once the section on screen has painted and a moment has
  // passed, one section after another so it never crowds the open's own
  // requests. Code only, no data; the service worker keeps it for next time.
  $effect(() => {
    if (!painted) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      for (const id of ['desk', 'planner', 'conversations', 'books'] as const) {
        if (cancelled) return;
        if (id === untrack(() => routedLens) || !lensOn(id)) continue;
        // A failure here is only a tab that loads its code when pressed, as before.
        await preloadCode(lensHref(id)).catch(() => {});
      }
      // The search's too (30-11): its first open waited for its code, 0.8 to
      // 1.3 s on a slow line. Declared below; read when the timer fires.
      if (cancelled) return;
      await palette.load().catch(() => {});
      // Then their data ($lib/lens-warm), one read at a time: the first tap
      // on a section finds what it paints first. Only with the scope
      // resolved (the keys carry it), the page in view and a line that can
      // spare it.
      if (cancelled || !untrack(() => navCachesSettled) || document.visibilityState !== 'visible') return;
      if (!lineSparesData(navigator)) return;
      const on = untrack(() => routedLens);
      const scope = untrack(() => createScope);
      const now = new Date();
      await warmLenses(
        shellQueryClient,
        lensWarmReads({
          planner: on !== 'planner' && lensOn('planner'),
          conversations: on !== 'conversations' && lensOn('conversations'),
          books:
            on !== 'books' &&
            lensOn('books') &&
            shellQueryClient.getQueryData<{ read_money: boolean }>(moneyAccessAnyQueryOptions().queryKey)?.read_money === true,
          filterIds: { projectIds: scope.projectIds, workspaceIds: scope.workspaceIds },
          lineIds: scope.lines.map((l) => l.id),
          plannerView: plannerEntryView(untrack(() => onScreen)),
          now,
          todayIso: dayKeyInTz(now.toISOString(), viewerTimeZone()),
        }),
        () => cancelled,
      );
    }, 2_500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  // ⌘K — one palette, two doors (ADR-178): the frame's field and ⌘K
  // SEARCH (a row opens its record, «acotar» is the aside; with nothing
  // typed, the saved scopes and the recents come first, ADR-203 § 6); the
  // scope tag's «+ añadir» FILTERS («Ver solo…», the builder, Apply sets
  // the pins).
  let paletteOpen = $state(false);
  let paletteMode = $state<'search' | 'filter' | 'add'>('search');
  // What the palette's BUILDING bar starts with. Opening from the scope tag
  // (+ add) seeds it with the current filters (you're adding to the scope);
  // opening from the field or ⌘K starts EMPTY — a fresh scope from zero. Reset on close so ⌘K is always
  // fresh regardless of the previous open.
  let paletteSeed = $state<string[]>([]);
  $effect(() => {
    if (!paletteOpen) paletteSeed = [];
  });
  function openPaletteFresh() {
    paletteSeed = [];
    paletteMode = 'search';
    paletteOpen = true;
  }
  function openPaletteFilter() {
    paletteSeed = [...pins.pins];
    paletteMode = 'filter';
    paletteOpen = true;
  }
  /** The frame's «+» and the `n` key (S5, ADR-282): the palette as «Añadir». */
  function openPaletteCreate() {
    paletteSeed = [];
    paletteMode = 'add';
    paletteOpen = true;
  }

  // ⌘K and the dialogs of adding are not needed to paint a lens: their code
  // arrives the first time each opens, and stays ($lib/lazy, ADR-157). The
  // ⌘K shortcut lives here, then, and not in the palette it opens.
  const palette = lazy(() => import('$lib/components/CommandPalette.svelte'));
  const dialogs = {
    workspace: lazy(() => import('$lib/components/create/CreateWorkspaceDialog.svelte')),
    project: lazy(() => import('$lib/components/create/CreateProjectDialog.svelte')),
    line: lazy(() => import('$lib/components/create/CreateLineDialog.svelte')),
    event: lazy(() => import('$lib/components/create/CreateEventDialog.svelte')),
    task: lazy(() => import('$lib/components/create/CreateTaskDialog.svelte')),
    conversation: lazy(() => import('$lib/components/create/CreateConversationDialog.svelte')),
    person: lazy(() => import('$lib/components/create/CreatePersonDialog.svelte')),
    organization: lazy(() => import('$lib/components/create/CreateOrganizationDialog.svelte')),
    import: lazy(() => import('$lib/components/ContactImportDialog.svelte')),
    expense: lazy(() => import('$lib/components/create/CreateExpenseDialog.svelte')),
    deal: lazy(() => import('$lib/components/create/CreateDealDialog.svelte')),
    call: lazy(() => import('$lib/components/CallLogDialog.svelte')),
    note: lazy(() => import('$lib/components/create/CreateNoteDialog.svelte')),
    editProject: lazy(() => import('$lib/components/EditProjectDialog.svelte')),
    editWorkspace: lazy(() => import('$lib/components/EditWorkspaceDialog.svelte')),
  };
  $effect(() => {
    if (paletteOpen) void palette.load();
    if (creation.workspaceOpen) void dialogs.workspace.load();
    if (creation.projectOpen) void dialogs.project.load();
    if (creation.lineOpen) void dialogs.line.load();
    if (creation.eventOpen) void dialogs.event.load();
    if (creation.taskOpen) void dialogs.task.load();
    if (creation.conversationOpen) void dialogs.conversation.load();
    if (creation.personOpen) void dialogs.person.load();
    if (creation.organizationOpen) void dialogs.organization.load();
    if (creation.importOpen) void dialogs.import.load();
    if (creation.expenseOpen) void dialogs.expense.load();
    if (creation.dealOpen) void dialogs.deal.load();
    if (creation.callOpen) void dialogs.call.load();
    if (creation.noteOpen) void dialogs.note.load();
    if (creation.editProjectOpen) void dialogs.editProject.load();
    if (creation.editWorkspaceOpen) void dialogs.editWorkspace.load();
  });
  let editingProject = $derived.by(() => {
    const id = creation.editProjectId;
    if (!id) return null;
    const raw = ($projectsQuery.data?.items ?? []).find((p) => p.id === id);
    if (!raw) return null;
    return {
      id: raw.id,
      slug: raw.slug,
      name: raw.name,
      description: raw.description ?? null,
      accent: raw.accent ?? null,
      initials: raw.initials ?? null,
      icon: raw.icon ?? null,
      mark_mode: raw.mark_mode ?? null,
      mark_url: raw.mark_url ?? null,
      mark_style: raw.mark_style ?? null,
      outdoor: Boolean(raw.outdoor),
      workspace_id: raw.workspace_id,
      preparation: raw.preparation,
    };
  });
  let editingProjectSiblings = $derived.by(() => {
    if (!editingProject) return [];
    return ($projectsQuery.data?.items ?? [])
      .filter((p) => p.workspace_id === editingProject.workspace_id && p.id !== editingProject.id)
      .map((p) => ({
        id: p.id,
        initials: p.initials,
        slug: p.slug,
        name: p.name,
        accent: p.accent,
      }));
  });
  let editingWorkspace = $derived(
    creation.editWorkspaceId ? (wsItems.find((w) => w.id === creation.editWorkspaceId) ?? null) : null,
  );
  // A dialog of adding closes, from any door: what a space has (Hoy's start
  // list, the empties of the Planner, tarea 137) is read again, so a step
  // crosses itself out wherever the thing was made.
  let adding = $derived(
    creation.projectOpen ||
      creation.conversationOpen ||
      creation.personOpen ||
      creation.organizationOpen ||
      creation.importOpen ||
      creation.eventOpen,
  );
  let wasAdding = false;
  $effect(() => {
    if (wasAdding && !adding) void shellQueryClient.invalidateQueries({ queryKey: [START_QUERY_KEY] });
    wasAdding = adding;
  });
  /** A bare-letter shortcut (`n`, `c`) is free: nobody is typing (a field, a
      <select>), no menu is open (the selector at the top, review m3) and no
      dialog, sheet or palette is over the screen. */
  function shortcutFree(): boolean {
    const el = document.activeElement as HTMLElement | null;
    const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    const inMenu = !!el?.closest('[role="menu"], [role="listbox"]') || !!document.querySelector('[role="menu"]');
    return !typing && !inMenu && !paletteOpen && !document.querySelector('dialog[open]');
  }

  // THE PHONE'S KEYBOARD (`--keyboard-inset`, tokens.css): Safari on iPhone
  // does not move what is fixed when the keyboard opens; the visual viewport
  // says how much of the window's foot it took. One measure for the frame,
  // read by the palette, a dialog's foot and the composers. A pinch zoom
  // shrinks the visual viewport too, and is not a keyboard.
  $effect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let lastInset = -1;
    let lastH = -1;
    let lastTop = -1;
    const measure = () => {
      const zoomed = vv.scale > 1.01;
      const inset = zoomed ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height));
      const vh = Math.round(vv.height);
      const top = zoomed ? 0 : Math.max(0, Math.round(vv.offsetTop));
      if (inset !== lastInset) {
        lastInset = inset;
        root.style.setProperty('--keyboard-inset', `${inset}px`);
      }
      if (vh !== lastH) {
        lastH = vh;
        root.style.setProperty('--vv-height', `${vh}px`);
      }
      if (top !== lastTop) {
        lastTop = top;
        root.style.setProperty('--vv-top', `${top}px`);
      }
    };
    measure();
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
    return () => {
      vv.removeEventListener('resize', measure);
      vv.removeEventListener('scroll', measure);
      root.style.removeProperty('--keyboard-inset');
      root.style.removeProperty('--vv-height');
      root.style.removeProperty('--vv-top');
    };
  });

  function onPaletteKey(e: KeyboardEvent) {
    // `n` anywhere opens «Añadir» (163, Marco 16-11): never while typing or
    // with a dialog open, and the Planner keeps its own `n` (a new date).
    if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && !e.defaultPrevented && authChecked && !blocked) {
      if (shortcutFree() && routedLens !== 'planner') {
        e.preventDefault();
        openPaletteCreate();
      }
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k' || !authChecked || blocked) return;
    e.preventDefault();
    if (paletteOpen) paletteOpen = false;
    else openPaletteFresh();
  }
  function onApplyScope(tokens: string[]) {
    rememberWorkingScope(tokens);
    pins.set(tokens);
    landOnScopedLens();
    if (tokens.length) scopes.remember(scopeAutoName(tokens), tokens);
  }
  function onPickAction(action: 'new-line' | 'new-project' | 'new-space') {
    if (action === 'new-line') creation.openLine();
    else if (action === 'new-project') {
      const writable = spaceWriteWorkspaces(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
      const target = defaultCreateSpace(
        workspacesOnScreen(workspaceSlug, pins.pins, writable, lineIndex, projectIndex).map((w) => w.id),
        writable,
        projectIndex,
      );
      creation.openProject({ workspaceId: target ?? undefined, lockWorkspace: writable.length <= 1 });
    } else creation.openWorkspace();
  }

  // ── What goes into the containers (ADR-139 «después»): ⌘K opens the
  //    shell's one quick add, task and conversation dialogs; whatever the
  //    door does not say comes from the pinned scope. ──
  let createScope = $derived(resolveScope(pins.pins, wsItems, lineIndex, projectIndex));
  // Where a new thing goes when the view does not say (S5): the company, never
  // the empty personal space a signup leaves (the team does not see it).
  const companyFirst = <W extends { id: string }>(list: readonly W[]): W[] => [
    ...list.filter((w) => companyIds.has(w.id)),
    ...list.filter((w) => !companyIds.has(w.id)),
  ];
  let createPresets = $derived.by(() => {
    const p = scopeCreatePresets(createScope, wsItems.map((w) => w.id));
    const writable = spaceWriteWorkspaces(wsItems);
    return { ...p, workspaceId: p.workspaceId ?? defaultCreateSpace([], writable, projectIndex) };
  });
  let taskTarget = $derived(scopeTaskTarget(createScope, companyFirst(taskWorkspaces(onScreen)), projectIndex));
  // What the spaces take from the person (`$lib/workspace-role`): a guest of a
  // bolo makes no task, project or line in the company's space.
  let canTask = $derived(taskWorkspaces(onScreen).length > 0);
  let canProject = $derived(spaceWriteWorkspaces(wsItems).length > 0);
  /** Where contacts can be imported (owner, admin, member), the scope's space first, else a team one (138; H4, 28-11). */
  let importWorkspaceIds = $derived(
    importSpaces(
      spaceWriteWorkspaces(wsItems),
      createPresets.workspaceId,
      new Set(($projectsQuery.data?.items ?? []).map((p) => p.workspace_id)),
    ),
  );
  // 229 (ADR-334): a line is added to a show the person edits.
  let canLine = $derived(projectIndex.some((p) => p.canEdit));
  function onCreate(c: PaletteCreate) {
    if (c.kind === 'task') creation.openTask({ title: c.title });
    else if (c.kind === 'conversation') creation.openConversation({ who: c.title });
    else if (c.kind === 'person') creation.openPerson({ name: c.title });
    else if (c.kind === 'organization') creation.openOrganization({ name: c.title });
    else if (c.kind === 'import') creation.openImport();
    else if (c.kind === 'expense') creation.openExpense({ description: c.title });
    else if (c.kind === 'deal') creation.openDeal({ projectId: createPresets.projectId, venue: c.title });
    else if (c.kind === 'call') creation.openCall({ search: c.title });
    else if (c.kind === 'note') creation.openNote({ body: c.title });
    else creation.openEvent({ type: createEventType(c.kind), title: c.title });
  }
  /** 163 fase 3: ⇧↵ in Añadir mode saves a loose note directly into «Sin colocar».
      It rejects when the note could not be saved nor queued: the palette
      keeps the words and offers «Reintentar» (it closes only on success). */
  async function onJot(body: string): Promise<void> {
    const trimmed = body.trim();
    if (!trimmed) return;
    const first = wsItems.filter((w) => w.id === createPresets.workspaceId);
    const fb = noteFallback(createScope, [...first, ...wsItems.filter((w) => w.id !== createPresets.workspaceId)], locale);
    const { data: res, queued } = await queueableMutateJSON<{ note?: { id?: string } }>('POST', '/api/notes', {
      body: trimmed,
      on_day: null,
      ...noteFallbackBody(fb),
    });
    if (queued) {
      addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
      return;
    }
    // Saved: from here nothing rejects, or «Reintentar» would write it twice.
    void shellQueryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
    const id = res?.note?.id;
    const away = page.url.pathname !== '/app/today';
    toastCreated({
      open: away ? () => void goto('/app/today') : undefined,
      locale,
      message: t('note.saved_unplaced', locale),
      undo: id
        ? async () => {
            await mutateJSON('DELETE', `/api/notes/${encodeURIComponent(id)}`);
            await shellQueryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
          }
        : undefined,
    });
  }

  /** Adding stays where you are (ADR-139 p3); the notice's «Abrir» goes to
      the new performance's page, only when asked. */
  async function openCreatedPerformance(perf: CreatedPerformance) {
    const ws = wsItems.find((w) => w.id === perf.workspace_id)?.slug ?? defaultWorkspaceSlug;
    if (perf.slug) await goto(`/app/${ws}/performance/${perf.slug}`);
  }

  // ── The shell's clock ───────────────────────────────────────────────
  // ONE timer for the whole shell: the rail draws it with the date and feeds
  // the pulse from it; on a phone, where there is no rail, the top bar draws
  // it with the date beside it (ADR-202 § 10). Re-renders exactly on the
  // minute (it shows HH:MM), which also rolls the date over at midnight.
  let clockNow = $state(new Date());
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        clockNow = new Date();
        next();
      }, 60_000 - (Date.now() % 60_000));
    };
    next();
    return () => clearTimeout(timer);
  });
  // AHORA'S NEXT 48 HOURS ARE ON THE PHONE BEFORE ANYONE OPENS IT (ADR-146
  // § 3): the device cache keeps what was asked, so the frame asks.
  const shellTz = viewerTimeZone();
  useAhoraPreload(() => dayKeyInTz(clockNow.toISOString(), shellTz), () => painted, () => authChecked);
  let clockTime = $derived(formatClock(clockNow, LOCALE_TAG[locale]));

  // THE RAIL'S ACTIVE SHOWS (ADR-349 § 1): what you see, never archived.
  let railShows = $derived(railProjects(projectIndex, createScope, new Set(onScreen.map((w) => w.id))));

  // WHERE YOU ARE, on the left of a desktop's top bar: the section, else the
  // space of the page. Quiet: the page's own title says what it is.
  const SECTION_WORD: Record<ShellSection, string> = {
    today: 'lens.desk',
    planner: 'lens.planner',
    projects: 'nav.projects',
    team: 'nav.team',
    conversations: 'lens.conversations',
    books: 'lens.money',
    office: 'nav.office',
    notes: 'nav.notes',
  };
  let hereSection = $derived(sectionOf(page.url.pathname, page.url.searchParams));
  let hereSpace = $derived(wsItems.find((w) => w.slug === workspaceSlug || w.alias === workspaceSlug) ?? null);
  let topContext = $derived(
    hereSection
      ? t(SECTION_WORD[hereSection], locale)
      : inSettings
        ? t('shell.all_settings', locale)
        : hereSpace
          ? spaceName(hereSpace.name)
          : '',
  );

  let topScope = $derived.by(() => {
    if (pins.pins.length === 0) return t('scope.all', locale);
    const first = tokenLabel(pins.pins[0]);
    return pins.pins.length > 1 ? `${first} +${pins.pins.length - 1}` : first;
  });
  /** Clear from the scope tag = abandoning the working combo too. */
  function clearScope() {
    rememberWorkingScope();
    pins.set([]);
  }

  // WHAT YOU SEE IS THE SELECTOR AT THE TOP (S10, ADR-281): it draws it, and
  // what it does lives here, beside the pins' companions.
  const scopeDoorValue: ScopeDoor = {
    openPalette: openPaletteFilter,
    tokenLabel,
    tokenAccent,
    tokenKind,
    tokenLineKind,
    clear: clearScope,
  };
  provideScopeDoor(scopeDoorValue);
</script>

<!-- ADD FROM ONE PLACE (S5, ADR-282): the app's one filled button. It opens
     «Añadir» with what this screen makes first; `n` too. In the top bar, at
     every width. -->
{#snippet addButton()}
  <button
    type="button"
    class="shell__add hit"
    aria-label={t('shell.add_aria', locale)}
    aria-keyshortcuts="N"
    title="{t('shell.add_aria', locale)} (N)"
    onclick={() => openPaletteCreate()}
  >
    <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg>
    {#if !phone.current}<span aria-hidden="true">{t('shell.add_aria', locale)}</span>{/if}
  </button>
{/snippet}

<!-- Tab close / hard navigation away: the working combo registers before
     the page dies (remember() persists synchronously to localStorage). -->
<svelte:window onpagehide={() => rememberWorkingScope()} onkeydown={onPaletteKey} />

<!-- ADR-158: a crash while painting data restored from the device (a shape
     CACHE_SCHEMA should have caught) wipes it and reloads once. Any other
     crash goes on as it would without the net. -->
<svelte:boundary
  onerror={(error) => {
    if (!recoverFromRestoredCrash()) throw error;
  }}
>
{#if authChecked && !blocked}
  <div class="shell" class:shell--settings={inSettings}>
    <!-- THE FIRST STOP SKIPS THE CHROME (móvil #8, WCAG 2.4.1): unseen until
         focused. -->
    <a class="shell__skip" href="#main">{t('shell.skip_to_main', locale)}</a>
    <header class="shell__top">
      {#if phone.current}
        <!-- A PHONE'S TOP BAR (ADR-349 § 1): one row, what you see on its
             left; search, the «+» and you on its right. -->
        <div class="shell__pick">
          <ScopePicker
            door={scopeDoorValue}
            workspaces={wsItems}
            projects={projectIndex}
            lines={lineIndex}
            onpick={onApplyScope}
            compact
          />
        </div>
        <div class="shell__tools">
          <button
            type="button"
            class="shell__find field__open hit"
            aria-label={t('shell.search', locale)}
            onclick={openPaletteFresh}
            ><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.2" cy="6.2" r="4.2" /><path d="M9.4 9.4 12 12" /></svg></button
          >
          {@render addButton()}
          <AccountMenu
            {workspaceSlug}
            {menuWorkspaceSlug}
            {inSettings}
            {rememberWorkingScope}
            direction="down"
            presence={networkPresence?.count ?? null}
          />
        </div>
      {:else}
        <!-- A DESKTOP'S TOP BAR, CLEAN: scope › section breadcrumb on the left;
             calm, theme, search and add on the right. -->
        <p class="shell__context">
          {#if topScope && topContext && topScope !== topContext}
            <span class="shell__crumb-scope">{topScope}</span>
            <span class="shell__crumb-sep" aria-hidden="true">›</span>
          {/if}
          <span class="shell__crumb-here">{topContext}</span>
        </p>
        <div class="shell__tools">
          <span class="shell__calm">
            <CalmMark />
          </span>
          <ThemeToggle variant="plain" />
          <div class="shell__search">
            <ShellField onopen={openPaletteFresh} />
          </div>
          {@render addButton()}
        </div>
      {/if}
    </header>

    {#if !phone.current && scopeRail.component}
      <scopeRail.component
        {inSettings}
        door={scopeDoorValue}
        workspaces={wsItems}
        projects={projectIndex}
        lines={lineIndex}
        onpick={onApplyScope}
        shows={railShows}
        {workspaceSlug}
        {menuWorkspaceSlug}
        {rememberWorkingScope}
        presence={networkPresence?.count ?? null}
      />
    {/if}

    {#if inSettings && settingsNav.component}
      <aside class="shell__settings-nav">
        <settingsNav.component />
      </aside>
    {/if}

    <main class="shell__main" id="main" tabindex="-1">

      <!-- CALM IS A COMPOSITION, NOT A GREY (ADR-139 § 5): each lens folds
           its own blocks ($lib/calm); the content keeps its contrast, and
           no control ever looks disabled. A screen reader hears the switch. -->
      <p class="visually-hidden" aria-live="polite">{calmAnnounce}</p>
      <div class="shell__content">
        {#if offlineQueue.pending > 0}
          <div class="shell__queue" role="status" aria-live="polite">
            <span>
              {offlineQueue.pending === 1
                ? t('offline.queue_one', locale)
                : t('offline.queue_many', locale, { n: offlineQueue.pending })}
            </span>
            <button
              type="button"
              class="shell__queue-btn"
              disabled={offlineQueue.syncing}
              onclick={() => void flushWriteQueue(shellQueryClient)}
            >
              {offlineQueue.syncing ? t('offline.queue_syncing', locale) : t('offline.queue_retry', locale)}
            </button>
          </div>
        {/if}
        {#if ask === 'create' || ask === 'name'}
          {#if newSpacePanel.component}<newSpacePanel.component
              workspace={ask === 'name' ? signup : null}
            />{/if}
        {:else if ask === 'wait'}
          <!-- Not known yet whether the signup space is untouched: nothing, then one thing. -->
        {:else if routedLens && routedLens !== 'desk' && !lensOn(routedLens)}
          <!-- ADR-132: a lens off in every space on screen, reached by URL. -->
          <LensOff lens={routedLens} workspaces={onScreen} />
        {:else if children}{@render children()}{/if}
        <!-- ADR-139 p1: the vistazo, over whatever is routed. Inside the
             content so it wears the same voice (calm included). -->
        <PeekHost />
      </div>
    </main>

    <!-- ONE BAR AT A PHONE'S FOOT (ADR-349 § 1): the sections, after `main`
         so the skip link and the content come first. -->
    {#if phone.current}
      <LensSwitcher variant="bar" />
    {/if}
  </div>

  {#if palette.component}
    <palette.component
      bind:open={paletteOpen}
      mode={paletteMode}
      herePath={page.url.pathname}
      hereSearch={page.url.search}
      initialTokens={paletteSeed}
      {onApplyScope}
      {onPickAction}
      {onCreate}
      {onJot}
      {canTask}
      {canProject}
      {canLine}
    />
  {/if}

  {#if dialogs.workspace.component}
    <dialogs.workspace.component bind:open={creation.workspaceOpen} />
  {/if}
  {#if dialogs.project.component}
    <dialogs.project.component
      bind:open={creation.projectOpen}
      workspaceId={creation.projectWorkspaceId}
      lockWorkspace={creation.projectLockWorkspace}
      stay={creation.projectStay}
    />
  {/if}
  {#if dialogs.line.component}
    <dialogs.line.component
      bind:open={creation.lineOpen}
      workspaceId={creation.lineWorkspaceId}
      projectId={creation.lineProjectId}
    />
  {/if}
  {#if dialogs.event.component}
    <dialogs.event.component
      bind:open={creation.eventOpen}
      presetProjectId={creation.event.projectId ?? createPresets.projectId}
      presetLineId={creation.event.lineId !== undefined
        ? creation.event.lineId
        : creation.event.projectId && creation.event.projectId !== createPresets.projectId
          ? null
          : createPresets.lineId}
      presetBoloId={creation.event.boloId ?? null}
      presetTravelDirection={creation.event.travelDirection ?? null}
      presetOriginCity={creation.event.originCity ?? null}
      presetDestinationCity={creation.event.destinationCity ?? null}
      presetDate={creation.event.date ?? null}
      presetType={creation.event.type ?? null}
      presetTitle={creation.event.title ?? null}
      presetWorkspaceId={createPresets.workspaceId}
      canUnavailable={creation.eventHost?.canUnavailable ?? true}
      onOpenPerformance={openCreatedPerformance}
    />
  {/if}
  {#if dialogs.task.component}
    <dialogs.task.component bind:open={creation.taskOpen} target={taskTarget} title={creation.taskTitle} />
  {/if}
  {#if dialogs.conversation.component}
    <dialogs.conversation.component
      bind:open={creation.conversationOpen}
      who={creation.conversationWho}
      tag={creation.conversationTag}
      projectId={creation.conversationProjectId}
      lineId={creation.conversationLineId}
    />
  {/if}
  {#if dialogs.person.component}
    <dialogs.person.component bind:open={creation.personOpen} name={creation.personName} />
  {/if}
  {#if dialogs.organization.component}
    <dialogs.organization.component bind:open={creation.organizationOpen} name={creation.organizationName} />
  {/if}
  {#if dialogs.import.component}
    <!-- Contactos de una hoja (138): donde se dan de alta contactos, el espacio del ámbito primero. -->
    <dialogs.import.component bind:open={creation.importOpen} workspaceIds={importWorkspaceIds} {locale} />
  {/if}
  {#if dialogs.expense.component}
    <dialogs.expense.component
      bind:open={creation.expenseOpen}
      scope={createScope}
      lines={lineIndex}
      anchor={creation.expense.anchor}
      currency={creation.expense.currency}
      description={creation.expense.description}
    />
  {/if}
  {#if dialogs.deal.component}
    <dialogs.deal.component
      bind:open={creation.dealOpen}
      projectId={creation.deal.projectId}
      currency={creation.deal.currency}
      venue={creation.deal.venue}
    />
  {/if}
  {#if dialogs.call.component}
    <!-- Una llamada (163): los espacios en pantalla, como el «+» de Conversaciones. -->
    <dialogs.call.component
      bind:open={creation.callOpen}
      workspaceIds={companyFirst(onScreen).map((w) => w.id)}
      search={creation.callSearch}
      {locale}
    />
  {/if}
  {#if dialogs.note.component}
    <dialogs.note.component
      bind:open={creation.noteOpen}
      scope={createScope}
      body={creation.note.body}
      day={creation.note.day}
      workspaceId={createPresets.workspaceId}
    />
  {/if}
  {#if dialogs.editProject.component}
    <dialogs.editProject.component
      bind:open={creation.editProjectOpen}
      project={editingProject}
      siblings={editingProjectSiblings}
    />
  {/if}
  {#if dialogs.editWorkspace.component}
    <dialogs.editWorkspace.component
      bind:open={creation.editWorkspaceOpen}
      workspace={editingWorkspace}
    />
  {/if}
{/if}
</svelte:boundary>


<style>
  @layer components {
    .shell__skip {
      position: absolute;
      inset-block-start: var(--space-xs);
      inset-inline-start: var(--space-xs);
      z-index: calc(var(--z-sticky) + 10);
      padding: var(--space-2xs) var(--space-s);
      background: var(--bg);
      color: var(--text-color);
      border: var(--line-hairline) solid var(--text-color);
      border-radius: var(--radius);
      transform: translateY(-200%);
    }
    .shell__skip:focus-visible {
      transform: none;
    }
    .shell__main:focus {
      outline: none;
    }
    .shell__queue {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      margin-block-end: var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .shell__queue-btn {
      border: 0;
      background: none;
      padding: 0;
      color: var(--text-color);
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .shell {
      /* The top bar's height, true by construction (min-block-size below).
         Sticky offsets and anchor scroll-margins consume this instead of
         hardcoding approximations. */
      --header-height: 3.5rem;
      /* The page's side gutter, ONE value for every band that has to land on
         the same left edge: the top bar and the content. A phone redeclares
         it (below); nobody else does. */
      --shell-gutter: var(--space-l);
      /* The bar's controls: the field, the «+», the selector. */
      --shell-field-size: var(--control-size-m);

      /* The rail owns the full block axis; the top bar covers only the
         remaining columns. The header is a sibling of the aside (not nested in
         <main>), so grid can place both freely. */
      display: grid;
      grid-template-columns: var(--rail-width) minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      min-block-size: 100vh;
      background: var(--bg);
    }
    /* Wide, the rail's cut (64rem, $lib/breakpoints). Settings mode slots its
       own rail between the scopes rail and main, from 1024 up. Under it the
       sections become a dropdown at the top of the page instead
       (SettingsSectionSelect), and the shell keeps its two columns. */
    @media (min-width: 64rem) {
      .shell--settings {
        grid-template-columns: var(--rail-width) var(--sidebar-width) minmax(0, 1fr);
      }
    }
    /* Wide, the other side of the rule above. */
    @media (max-width: 63.999rem) {
      .shell__settings-nav {
        display: none;
      }
    }

    .shell__settings-nav {
      grid-column: 2;
      grid-row: 2;
      inline-size: var(--sidebar-width);
      border-inline-end: var(--line-hairline) solid var(--border-color-dark);
      position: sticky;
      inset-block-start: var(--header-height);
      block-size: calc(100vh - var(--header-height));
      align-self: start;
      overflow-y: auto;
      padding-block: var(--space-s);
    }

    /* The lazy rails can arrive after the page on a cold open. */
    .shell__main {
      grid-column: -2 / -1;
      grid-row: 2;
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }

    /* THE TOP BAR (ADR-349 § 1): one row, where you are on its left and the
       tools on its right; on a phone, what you see on its left. */
    .shell__top {
      grid-column: 2 / -1;
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-m);
      min-inline-size: 0;
      max-inline-size: 100%;
      min-block-size: var(--header-height);
      padding-inline: var(--shell-gutter);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    /* The bar's frosted paper lives on a layer of its own: a backdrop-filter
       on the bar itself would make it the box `position: fixed` measures from. */
    .shell__top::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: color-mix(in oklch, var(--bg) 88%, transparent);
      backdrop-filter: blur(8px); /* material */
    }
    /* A page that pins an opaque head flush under the bar (`data-pinned-head`:
       the Planner's title strip) gets solid paper here (Marco, 17-11). */
    .shell:has(:global([data-pinned-head])) .shell__top::before {
      background: var(--bg);
      backdrop-filter: none;
    }

    /* Where you are: crisp breadcrumb `All › Today` on the left of the top bar. */
    .shell__context {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: 0 1 auto;
      min-inline-size: 0;
      margin: 0;
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--text-s);
      font-weight: 500;
      white-space: nowrap;
    }
    .shell__crumb-scope {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .shell__crumb-sep {
      color: var(--text-faint);
    }
    .shell__crumb-here {
      color: var(--heading-color);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .shell__tools {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      flex: 0 1 auto;
      min-inline-size: 0;
      margin-inline-start: auto;
    }
    .shell__search {
      display: grid;
      inline-size: 13rem;
      max-inline-size: 100%;
      flex: 0 1 13rem;
      min-inline-size: 0;
    }
    .shell__calm {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      --calm-size: var(--shell-field-size);
      --hint-reach: var(--shell-field-size);
    }
    .shell__calm :global(.hint) {
      margin: 0;
      border-color: transparent;
      color: var(--text-muted);
    }
    .shell__calm :global(.hint[aria-expanded='true']) {
      background: var(--bg-box);
      color: var(--heading-color);
    }
    @media (hover: hover) {
      .shell__calm :global(.hint:hover) {
        background: var(--bg-box);
        color: var(--heading-color);
      }
    }
    /* The frame's primary action keeps its name beside the plus on a desktop. */
    .shell__add {
      position: relative;
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-xs);
      block-size: var(--shell-field-size);
      padding-inline: var(--space-m);
      border: 0;
      border-radius: var(--radius-l);
      font-size: var(--text-s);
      font-weight: 500;
      background: var(--heading-color);
      color: var(--bg);
      cursor: pointer;
      transition: background var(--transition);
    }
    .shell__add svg,
    .shell__find svg {
      inline-size: 0.875rem;
      block-size: 0.875rem;
    }
    @media (hover: hover) {
      .shell__add:hover {
        background: var(--fill-ink-hover);
      }
    }
    .shell__add:focus-visible,
    .shell__find:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    /* Wide, the rail's cut (64rem, $lib/breakpoints). A tablet beside the
       rail: the field gives way first so 768px and stress never overflow. */
    @media (min-width: 48rem) and (max-width: 63.999rem) {
      .shell__top {
        gap: var(--space-s);
      }
      .shell__tools {
        gap: var(--space-xs);
      }
      .shell__search {
        inline-size: auto;
        flex: 0 1 9rem;
        min-inline-size: 5.5rem;
      }
      .shell__add {
        padding-inline: var(--space-s);
        white-space: nowrap;
      }
    }

    .shell__content {
      flex: 1;
      color: var(--text-color);
      /* One shared header→content distance for every route. At the foot, what
         the frame takes there too (the phone's bar of sections), so the last
         line is never under it. */
      padding-block: var(--space-l) calc(var(--space-xxl) + var(--shell-foot));
      padding-inline: var(--shell-gutter);
      /* Left-anchored comfortable measure beside the rail (no huge dead void). */
      inline-size: 100%;
      max-inline-size: calc(var(--page-width) + var(--shell-gutter) * 2);
      margin-inline: 0 auto;
    }

    /* Print: the cap is a screen-reading concern. Documents meant for paper
       (roadsheet) take the full sheet. */
    @media print {
      .shell__content {
        max-inline-size: none;
      }
    }

    @media (max-width: 47.999rem) {
      /* One column, and no rail: on a phone the frame is this bar at the top
         and the one bar of sections at the foot (ADR-349 § 1). The gutter
         stays the desktop's --space-l, fluid down to 20px (Marco, 24-10). */
      .shell {
        --shell-field-size: var(--control-size-s);
        grid-template-columns: minmax(0, 1fr);
      }
      /* Installed to the home screen with viewport-fit=cover, the status
         bar's inset is the bar's own, above its row. */
      .shell__top {
        grid-column: 1 / -1;
        gap: var(--space-s);
        min-block-size: calc(var(--header-height) + env(safe-area-inset-top));
        padding-block-start: env(safe-area-inset-top);
        padding-inline: max(var(--shell-gutter), env(safe-area-inset-left)) max(var(--shell-gutter), env(safe-area-inset-right));
      }
      .shell__pick {
        display: flex;
        flex: 0 1 auto;
        min-inline-size: 0;
      }
      .shell__pick :global(.menu-wrapper) {
        display: flex;
        min-inline-size: 0;
        max-inline-size: 100%;
      }
      .shell__tools {
        flex: none;
        gap: var(--space-m);
      }
      .shell__add {
        inline-size: var(--shell-field-size);
        padding: 0;
        border-radius: var(--radius-circle);
      }
      /* Search: the lupa alone, drawn at the bar's control size; the finger's
         44 is `.hit`'s reach. */
      .shell__find {
        flex: none;
        display: inline-grid;
        place-items: center;
        inline-size: var(--shell-field-size);
        block-size: var(--shell-field-size);
        padding: 0;
        border: var(--line-hairline) solid var(--border-color-dark);
        border-radius: var(--radius-circle);
        background: var(--bg-ultra-light);
        color: var(--text-color);
        cursor: pointer;
      }
    }
  }
</style>
