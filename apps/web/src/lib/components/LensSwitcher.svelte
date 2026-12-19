<script lang="ts">
  /**
   * THE SECTIONS (ADR-349 § 1, Bloque 1; before it ADR-140/065/067/075). One
   * list, drawn twice by the frame, never both at once:
   *   - `rail`: on a desktop, down the rail, under the pulse: Hoy ·
   *     Planificador · Proyectos · Equipo · Conversaciones · Cuentas, each a
   *     mark and its word; the one you are on on the box's paper, in ink.
   *   - `bar`: on a phone, the one bar at the foot of the screen: Hoy ·
   *     Planificador · Proyectos · Oficina (a guest: Hoy · Planificador ·
   *     Equipo), a mark over its word, each cell a finger's 48.
   * What it holds and marks is `$lib/shell-nav` (pure, tested).
   *
   * Access is asked once each (ADR-117, ADR-124): Cuentas keeps its room
   * while the answer is on its way, so it never blinks in; Conversaciones
   * leaves only on an explicit «no».
   *
   * Links in a `nav`, not tabs: each one goes to another page, so it can open
   * in a new tab or be long-pressed on a phone (Desk review, móvil #7).
   *
   * Touching the section on screen refreshes it (ADR-340 § 2): what is open
   * over its door closes, else it goes up, else it refreshes
   * (`$lib/lens-refresh`). The section touched is the mark while it refreshes:
   * a line runs under its word, over nothing of the page's.
   */
  import { onMount } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { page } from '$app/state';
  import { afterNavigate, goto } from '$app/navigation';
  import { doorBack, doorRefresh, lensTap, refreshActive, refreshMark, watchReturn } from '$lib/lens-refresh.svelte';
  import { useLens } from '$lib/stores/lens.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { lensOn, routedLensOf } from '$lib/lenses.svelte';
  import {
    activeIn,
    isOfficeRoom,
    phoneTabs,
    railSections,
    sectionLens,
    sectionOf,
    type SectionItem,
    type ShellSection,
  } from '$lib/shell-nav';
  import SectionIcon from './shell/SectionIcon.svelte';

  let { variant = 'rail' }: { variant?: 'rail' | 'bar' } = $props();

  const lens = useLens();
  const locale = appLocale();

  const moneyAccess = createQuery(moneyAccessAnyQueryOptions());
  const convAccess = createQuery(conversationAccessQueryOptions());

  let access = $derived({
    planner: lensOn('planner'),
    conversations: lensOn('conversations'),
    books: lensOn('books'),
    // Conversaciones: a failed question is no answer, only an explicit «no»
    // hides it. Cuentas: only an explicit «yes» draws it, its room kept while asked.
    convRead: $convAccess.isSuccess ? $convAccess.data?.read : undefined,
    moneyRead: $moneyAccess.isPending ? undefined : $moneyAccess.data?.read_money === true,
  });
  let items = $derived<SectionItem[]>(variant === 'rail' ? railSections(access) : phoneTabs(access));
  let active = $derived(activeIn(items, page.url.pathname, page.url.searchParams));
  let exact = $derived(sectionOf(page.url.pathname, page.url.searchParams));
  /** The lens on screen, when the page is one. */
  let routed = $derived(routedLensOf(page.url.pathname));

  const LABEL: Record<ShellSection, string> = {
    today: 'lens.desk',
    planner: 'lens.planner',
    projects: 'nav.projects',
    team: 'nav.team',
    conversations: 'lens.conversations',
    books: 'lens.money',
    office: 'nav.office',
    notes: 'nav.notes',
  };
  const again = t('lens.again', locale);

  /* THE SECTION ON SCREEN, TOUCHED AGAIN (ADR-340 § 2). What is open over
     its door is read at the touch, from the address and the page (never kept
     from a navigation this frame may have mounted after: the first touch
     after opening the app is a touch like any other). */
  const queryClient = useQueryClient();
  let arrivedAt = 0;
  afterNavigate(({ to, from }) => {
    const there = to ? `${routedLensOf(to.url.pathname)}|${sectionOf(to.url.pathname, to.url.searchParams)}` : '';
    const here = from ? `${routedLensOf(from.url.pathname)}|${sectionOf(from.url.pathname, from.url.searchParams)}` : '';
    if (there !== here) arrivedAt = performance.now();
  });
  onMount(() => watchReturn(queryClient, locale));

  const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  const motion = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');

  function touchedAgain(e: MouseEvent, door: string) {
    e.preventDefault();
    const back = doorBack(door, new URL(location.href), (href) => void goto(href));
    const act = lensTap({ atDoor: !back, scrollY: window.scrollY, sinceArrival: performance.now() - arrivedAt });
    if (act === 'door') back?.();
    else if (act === 'up') window.scrollTo({ top: 0, behavior: motion() });
    else if (act === 'refresh') {
      doorRefresh();
      void refreshActive(queryClient, locale, true);
    }
  }

  function onItem(e: MouseEvent, item: SectionItem) {
    const lensId = sectionLens(item.id);
    if (active === item.id && plain(e)) {
      if (lensId && routed === lensId) touchedAgain(e, item.id === 'team' ? 'team' : lensId);
      else if (!(item.id === 'office' && isOfficeRoom(page.url.pathname, page.url.searchParams))) {
        // A page that is no lens: touched again, it goes up.
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: motion() });
      }
    }
    if (lensId) lens.set(lensId);
  }
</script>

<nav class="snav snav--{variant}" aria-label={t('lens.nav_aria', locale)} data-testid="lens-nav">
  <ul class="snav__list" role="list">
    {#each items as item (item.id)}
      {@const on = active === item.id}
      <li class="snav__cell" class:is-reserved={item.reserved}>
        <a
          href={item.href}
          class="snav__item"
          class:is-on={on}
          data-section={item.id}
          aria-current={on ? (exact === item.id ? 'page' : 'true') : undefined}
          aria-describedby={on && sectionLens(item.id) ? 'lens-again' : undefined}
          title={on && sectionLens(item.id) ? again : undefined}
          data-refreshing={on && refreshMark.on ? '' : undefined}
          aria-hidden={item.reserved ? 'true' : undefined}
          tabindex={item.reserved ? -1 : undefined}
          onclick={(e) => onItem(e, item)}
        >
          <span class="snav__glyph"><SectionIcon id={item.id} /></span>
          <span class="snav__word">{t(LABEL[item.id], locale)}</span>
        </a>
      </li>
    {/each}
  </ul>
  <!-- What touching the section on screen does, said to a screen reader
       (and, on a desk, the pointer's quiet title); and what the refresh did. -->
  <span id="lens-again" class="visually-hidden">{again}</span>
  <p class="visually-hidden" aria-live="polite" data-testid="refresh-said">{refreshMark.said}</p>
</nav>

<style>
  @layer components {
    .snav__list {
      display: flex;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .snav__cell {
      display: flex;
      min-inline-size: 0;
    }
    .is-reserved {
      visibility: hidden;
    }
    .snav__item {
      position: relative;
      display: flex;
      align-items: center;
      min-inline-size: 0;
      font-family: var(--font-sans);
      color: var(--text-muted);
      text-decoration: none;
      cursor: pointer;
      transition:
        background var(--transition),
        color var(--transition);
    }
    .snav__word {
      position: relative;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .snav__glyph {
      display: inline-grid;
      place-items: center;
      flex: none;
    }
    .snav__item:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: calc(-1 * var(--focus-width));
    }

    /* ── THE RAIL (desktop): one row per section, the mark and its word, the
       current section on raised paper in title ink. ── */
    .snav--rail .snav__list {
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .snav--rail .snav__item {
      flex: 1;
      gap: var(--space-s);
      min-block-size: max(2.35rem, var(--touch-target));
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      font-size: var(--text-s);
    }
    @media (hover: hover) {
      .snav--rail .snav__item:hover {
        background: var(--bg-hover);
        color: var(--text-color);
      }
    }
    .snav--rail .snav__item.is-on {
      background: var(--bg-ultra-light);
      box-shadow: var(--shadow-card-rest), inset 0 0 0 var(--line-hairline) var(--border-color-light);
      color: var(--heading-color);
      font-weight: 600;
    }
    /* In dark the raised paper is four points of lightness over the rail and
       a black shadow adds nothing: the item is said with ink and a line. */
    :global(:root[data-mode='dark']) .snav--rail .snav__item.is-on {
      background: color-mix(in oklch, var(--text-color) 12%, var(--bg-light));
      box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-dark);
    }

    /* ── THE BAR (phone): the one bar at the foot of the screen, a hairline
       over it, each cell a mark over its word, the finger's 48 at least. ── */
    .snav--bar {
      position: fixed;
      inset-inline: 0;
      inset-block-end: 0;
      z-index: var(--z-sticky);
      padding-block-end: var(--lensbar-foot);
      padding-inline: env(safe-area-inset-left) env(safe-area-inset-right);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: transparent;
    }
    .snav--bar::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: color-mix(in oklch, var(--bg) 95%, transparent);
      backdrop-filter: blur(18px);
    }
    /* An open conversation is a chat at full screen (punto 110): the bar
       steps out, and the conversation's own head leads back to the list. */
    :global(:root:has([data-chat-open])) .snav--bar {
      display: none;
    }
    .snav--bar .snav__list {
      block-size: var(--lensbar-height);
    }
    .snav--bar .snav__cell {
      flex: 1 1 0;
    }
    .snav--bar .snav__item {
      --sicon-size: 1.25rem;
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: var(--space-2xs);
      min-block-size: max(3rem, var(--touch-target));
      min-inline-size: max(3rem, var(--touch-target));
      padding-inline: var(--space-2xs);
      font-size: var(--text-xs);
      line-height: 1.2;
    }
    .snav--bar .snav__glyph {
      padding-block: var(--space-xs);
      padding-inline: var(--space-m);
      border-radius: var(--radius-circle);
      transition: background var(--transition);
    }
    .snav--bar .snav__item.is-on {
      color: var(--heading-color);
      font-weight: 600;
    }
    .snav--bar .snav__item.is-on .snav__glyph {
      background: color-mix(in oklch, var(--text-color) 9%, transparent);
      box-shadow: inset 0 0 0 var(--line-hairline) color-mix(in oklch, var(--text-color) 8%, transparent);
    }

    /* THE REFRESH'S MARK (ADR-340 § 2): while the section touched asks again,
       a line runs under its word, in the word's own ink. It sits in the rail
       or the bar, so no header of a page covers it. */
    [data-refreshing] .snav__word::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--line);
      background: linear-gradient(currentColor, currentColor) no-repeat;
      background-size: var(--refresh-run) 100%;
      animation: lens-refresh var(--duration-spin) var(--ease-gentle) infinite alternate;
    }
    @keyframes lens-refresh {
      from {
        background-position: 0 0;
      }
      to {
        background-position: 100% 0;
      }
    }
    /* Reduced motion: the whole line, breathing, instead of running. */
    @keyframes lens-refresh-still {
      to {
        opacity: 0.3;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      [data-refreshing] .snav__word::after {
        background-size: 100% 100%;
        animation-name: lens-refresh-still;
      }
    }
  }
</style>
