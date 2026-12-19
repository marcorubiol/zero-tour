<script lang="ts">
  import { tourPreferences } from '$lib/tour-preferences.svelte';
  /* One column opens a day (ADR-299). The same weekStrip that cuts tours
     across weeks also provides trips attached to a stop and the free runs. */
  import type { DayOpenRow } from '$lib/day-open';
  import TransportIcon from '$lib/components/TransportIcon.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { tick, untrack, type Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import type { Attachment } from 'svelte/attachments';
  import { isFreeSpace, longPress } from '$lib/cell-create';
  import { addDaysIso, dayKeyInTz, monthUnderStrip } from '$lib/planner';
  import { weekdayLabels, localeMonthShort, viewerTimeZone, formatDay, formatMonth, dualTime, hourMark } from '$lib/datetime';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { MOBILE_QUERY, WIDE_QUERY } from '$lib/breakpoints';
  import Button from '$lib/components/Button.svelte';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import { performanceStatusFamily } from '$lib/performance';
  import { timedStages } from '$lib/pulse';
  import { appLocale, appLocaleTag, t, type Voice } from '$lib/i18n';
  import { planTours, tourMarks, type PlanTour, type TourLine, type TourMark } from '$lib/tour-strip';
  import { mergeClosures, weekStrip, type StripPiece } from '$lib/month-strip';
  import TourReview from '$lib/components/planner/TourReview.svelte';
  import { tourRestDays } from '$lib/agenda-tramos';
  import { performanceMissing } from '$lib/record-missing';
  import { urgentClaim } from '$lib/signal.svelte';
  import {
    firmClash,
    monthTrip,
    formatMonthLabel,
    perfWorkspaceId,
    type BlackoutBandVM,
    type ClashVM,
    type DateEvent,
    type PerformanceEvent,
  } from '$lib/month-events';

  interface Props {
    /** THE CONTINUOUS MONTH (ADR-209): weeks Monday→Sunday across several
        months, no page break (`monthSpanWeeks`). Every day is a door. */
    rows: string[][];
    /** The month on screen — the grid's name for a screen reader. */
    shownMonth: { year: number; month: number };
    /** Closed holes (`closedGapWindows`): named on their first day. */
    gaps?: Array<{ from: string; to: string; nights: number }>;
    /** The paper's foot came into view: the page adds a month. */
    onReachEnd?: () => void;
    /** The earlier weeks or month before, asked for explicitly from the top border door. */
    onReachStart?: () => void | Promise<void>;
    /** Discrete label on the top border door (e.g. «Semanas anteriores» or «Noviembre»). */
    earlierLabel?: string;
    /** «cargando…» while it comes; «nada más atrás» where nothing is before. */
    loadingLabel?: string;
    noEarlierLabel?: string;
    /** The month that holds the reader's eye changed (scrolling). */
    onMonthShown?: (m: { year: number; month: number }) => void;
    /**
     * THE DAY OPENS IN PLACE (ADR-249): the picked day under its week is
     * drawn by the page, the same «open day» the Agenda opens. `pick` is the
     * day the page wants open (a date tapped in Hoy); `onPick` hears every
     * pick and a fold (null). The page gets the day and the tour that holds
     * it (ADR-342: the open day's door to it).
     */
    dayBody?: Snippet<[string, PlanTour | null, Snippet<[DayOpenRow]>]>;
    pick?: string | null;
    onPick?: (iso: string | null) => void;
    /** Already scope-filtered rows. */
    performances: PerformanceEvent[];
    dates: DateEvent[];
    /** The lines of kind `tour`: which tour is which (`planTours`). */
    tourLines?: readonly TourLine[];
    /** Dims the grid while the page's feeds refetch. */
    loading?: boolean;
    /** A double click or a long press on a day's free space (and `N` on a
        focused day) reports its ISO date. No «+» (ADR-299). */
    onDayCreate?: (isoDate: string) => void;
    /** Without `dayBody` on a wide screen, a day opens here. */
    onDayOpen?: (isoDate: string) => void;
    /** Blackouts: the company's closures always, people's with «Quién falta». */
    blackouts?: BlackoutBandVM[];
    /** Conflicts per ISO day: the clash said on its ficha. */
    clashesByDay?: Map<string, ClashVM[]>;
    /** «QUIÉN FALTA» (tarea 165): people's absences on the sheet. */
    showAbsences?: boolean;
    travelDays?: boolean;
    /** «compañía cerrada» / «cerrado». */
    closedWord?: string;
    closedShortWord?: string;
    /** «+2 más» — the absences past the week's cap. */
    moreAbsentLabel?: (n: number) => string;
    /** BCP47/locale tag for weekday + month labels. */
    locale?: string;
    dateKindLabel?: (kind: string, voice?: Voice) => string;
    /** What the day number says, which IS the door to the day. */
    openDayLabel?: (isoDate: string) => string;
    /** The word a tour's tray opens with: «Tour». */
    tourWord?: string;
  }

  const L = appLocale();
  let reviewing = $state.raw<PlanTour | null>(null);

  let {
    rows,
    shownMonth,
    gaps = [],
    onReachEnd,
    onReachStart,
    earlierLabel = t('planner.past_earlier', L),
    loadingLabel = t('planner.agenda_loading', L),
    noEarlierLabel,
    onMonthShown,
    dayBody,
    pick: pickWanted = null,
    onPick,
    performances,
    dates,
    tourLines = [],
    loading = false,
    onDayCreate,
    onDayOpen,
    blackouts = [],
    clashesByDay,
    showAbsences = false,
    travelDays = false,
    closedWord = t('planner.bar_closed', L),
    closedShortWord = t('planner.bar_closed_short', L),
    moreAbsentLabel = (n: number) => t('planner.bar_more_absent', L, { n }),
    locale = appLocaleTag(),
    dateKindLabel = (kind: string) => kind.replace(/_/g, ' '),
    openDayLabel = (iso: string) => t('planner.open_day', L, { day: formatDay(iso, { locale: appLocaleTag() }) }),
    tourWord = 'Tour',
  }: Props = $props();

  const viewerTz = viewerTimeZone();
  const todayIso = dayKeyInTz(new Date().toISOString(), viewerTz);

  // A performance without a venue zone reads its workspace's (the Agenda's rule).
  const workspacesQuery = createQuery(workspacesQueryOptions());
  let spaces = $derived(new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, w])));

  // ── The rule: which tour is which (ADR-332 § 1), the Agenda's ─────────
  /* A released show or a cancelled date makes no tour and draws nothing. */
  let livePerfs = $derived(performances.filter((p) => performanceStatusFamily(p.status) !== 'released'));
  let liveDates = $derived(dates.filter((d) => d.status !== 'cancelled'));
  let plan = $derived.by(() => {
    const { marks, names } = tourMarks({ performances: livePerfs, dates: liveDates, axis: null, viewerTz, me: null }, { tourLines, everyone: true });
    return planTours(marks, names, tourPreferences.rules);
  });
  let closures = $derived(mergeClosures(blackouts.filter((b) => b.company)));
  let perfById = $derived(new Map(livePerfs.map((p) => [p.id, p])));
  let dateById = $derived(new Map(liveDates.map((d) => [d.id, d])));
  type Row = { key: string; sort: string; hour: string; held: boolean; perf: PerformanceEvent | null; date: DateEvent | null };
  const held = (status: string) => {
    const f = performanceStatusFamily(status);
    return f === 'hold' || f === 'proposed';
  };
  function perfSort(p: PerformanceEvent): string {
    if (!p.start_at) return '';
    const tz = p.venue?.timezone ?? spaces.get(perfWorkspaceId(p) ?? '')?.timezone ?? null;
    return dualTime(p.start_at, tz, viewerTz).primary;
  }
  function perfHour(p: PerformanceEvent, sort: string): string {
    const starts = p.schedule?.filter((m) => m.kind === 'start') ?? [];
    if (starts.length > 1) {
      const tz = p.venue?.timezone ?? spaces.get(perfWorkspaceId(p) ?? '')?.timezone ?? null;
      const figs = [...new Set(starts.map((m) => hourMark(dualTime(m.at, tz, viewerTz).primary)).filter(Boolean))];
      if (figs.length > 0) return figs.join(' · ');
    }
    return hourMark(sort);
  }
  function dateSort(d: DateEvent): string {
    if (!d.all_day) return dualTime(d.starts_at, d.venue?.timezone, viewerTz).primary;
    const leg = d.kind === 'travel_day' ? timedStages(d)[0] : undefined;
    return leg?.depart_at ? dualTime(leg.depart_at, leg.depart_tz ?? d.venue?.timezone, viewerTz).primary : '';
  }
  function rowOf(m: TourMark): Row | null {
    if (m.ref?.of === 'performance') {
      const p = perfById.get(m.ref.id);
      if (!p) return null;
      const sort = perfSort(p);
      return { key: `p:${p.id}`, sort, hour: perfHour(p, sort), held: held(p.status), perf: p, date: null };
    }
    if (m.ref?.of === 'date') {
      const d = dateById.get(m.ref.id);
      if (!d) return null;
      // A whole-day row is where you are, not an hour; a trip leaves at its first leg, on its first day.
      const sort = d.all_day && m.at == null && d.kind !== 'travel_day' ? '' : dateSort(d);
      return { key: `d:${d.id}`, sort, hour: hourMark(sort), held: d.status === 'tentative', perf: null, date: d };
    }
    return null;
  }
  type Card = Row & { city: string | null; travel: boolean; setups: Row[] };
  const setup = (d: DateEvent | null) =>
    d?.kind === 'rehearsal' || (d?.kind === 'other' && /^(montaje|muntatge|montage|setup|load[ -]in)\b/i.test(d.label || d.title || ''));
  const whatOfDate = (d: DateEvent) => d.title || d.label || dateKindLabel(d.kind);

  /** A shared city can hold several shows. Attach only a rehearsal of that
      show, keeping an unrelated project, option or second booking separate. */
  function cardsOn(pieces: StripPiece[], day: string, col: number) {
    const seen = new Map<string, Card>();
    function add(marks: TourMark[], city: string | null) {
      for (const m of marks) {
        if (m.day !== day) continue;
        const row = rowOf(m);
        if (row && !seen.has(row.key)) seen.set(row.key, { ...row, city, travel: m.kind === 'travel', setups: [] });
      }
    }
    for (const p of pieces) {
      if (p.col > col || col >= p.col + p.span || p.t === 'free') continue;
      if (p.t === 'leg') add(p.leg.marks, p.leg.to);
      else {
        add(p.stop.marks, p.stop.city);
        for (const trip of p.trips) add(trip.marks, trip.to);
      }
    }
    const cards = [...seen.values()].sort((a, b) => (a.sort || '99').localeCompare(b.sort || '99'));
    return cards.filter((r) => {
      const d = r.date;
      if (!d || r.travel || !setup(d)) return true;
      const hosts = cards.filter((c) => c.perf && (d.performance_id ? c.perf.id === d.performance_id
        : d.project && c.perf.project?.id === d.project.id && c.city === r.city && c.held === r.held));
      if (hosts.length !== 1) return true;
      hosts[0].setups.push(r);
      return false;
    });
  }

  const optionWord = t('planner.hold_plain', L);
  const tourDates = (tour: PlanTour) => {
    const day = (iso: string) => formatDay(iso, { weekday: false, locale });
    return `${tour.first.slice(0, 7) === tour.last.slice(0, 7) ? Number(tour.first.slice(8)) : day(tour.first)}–${day(tour.last)}`;
  };
  const isConfirmed = (id: string) => performanceStatusFamily(perfById.get(id)?.status ?? '') === 'confirmed';
  function clashOf(day: string, rs: readonly Row[]): ClashVM | null {
    const ids = new Set(rs.flatMap((r) => (r.perf ? [r.perf.id] : [])));
    return ids.size ? firmClash(clashesByDay?.get(day) ?? [], ids, isConfirmed) : null;
  }
  function clashWord(c: ClashVM): string {
    if (c.severity === 'people') return t('planner.month_clash_two', L, { who: c.who ?? '' });
    return c.company ? closedWord : t('planner.agenda_clash_out', L, { who: c.who ?? '' });
  }

  let weeks = $derived(rows.map((w) => w.map((iso) => ({ iso }))));
  let label = $derived(formatMonthLabel(shownMonth.year, shownMonth.month, locale));
  let wkLabels = $derived(weekdayLabels(locale));
  let restDays = $derived(new Set(tourRestDays(plan.tours, gaps, blackouts)));
  let strips = $derived(rows.map((w) => weekStrip(w, plan, { closures })));
  // A stable desktop column before and after the first selection.
  const monthIndex = $derived.by(() => {
    if (!desktop || picked) return [];
    const key = String(shownMonth.year) + '-' + String(shownMonth.month).padStart(2, '0');
    return rows.flatMap((week, wi) => week.flatMap((day, col) => {
      if (!day.startsWith(key)) return [];
      const cards = cardsOn(strips[wi].pieces, day, col);
      if (!cards.length) return [];
      const places = [...new Set(cards.map(c => c.city || c.perf?.project?.name || (c.date && whatOfDate(c.date))).filter(Boolean))];
      return [{ day, places: places.join(' · ') }];
    }));
  });

  // ── One amber per screen (S1, ADR-284): the most pressing option ──────
  /* The first option on the paper, in time, whose «decide by» has come, by
     the record's one rule (`performanceMissing`): the Agenda's choice (the
     nearest thing with hurry), so both drawings ring the same option. It
     claims the screen's amber, so the queue of decisions and the Month never
     both paint it. */
  let hurry = $derived.by(() => {
    const from = rows[0]?.[0] ?? '';
    const to = rows[rows.length - 1]?.[6] ?? '';
    let best: { id: string; day: string; due: string } | null = null;
    for (const p of livePerfs) {
      const day = p.performed_at.slice(0, 10);
      if (day < from || day > to) continue;
      const m = performanceMissing(
        { status: p.status, day, hold_notice_days: p.hold_notice_days ?? null, roster: null, commitments: null, hasBolo: null, roadsheetLinks: null },
        todayIso,
      ).find((x) => x.kind === 'hold_deadline');
      if (m?.kind === 'hold_deadline' && (!best || day < best.day)) best = { id: p.id, day, due: m.day };
    }
    return best;
  });
  const urgent = urgentClaim(() =>
    hurry ? Math.round((Date.parse(`${hurry.due}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000) : null,
  );
  const dueWord = t('desk.due_due', L);

  /* THE PAPER RUNS ON (ADR-209): the 1st carries the month instead of its
     number, long where the cell gives room, short where it does not. */
  function monthWords(iso: string): { long: string; short: string } {
    const long = formatMonth(iso, locale);
    return { long: `${long.charAt(0).toUpperCase()}${long.slice(1)}`, short: localeMonthShort(iso, locale) };
  }

  /* ON A PHONE THE DAY IS READ UNDER ITS WEEK (ADR-209). */
  let narrow = $state(false);
  let desktop = $state(false);
  $effect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mobile = matchMedia(MOBILE_QUERY);
    const wide = matchMedia(WIDE_QUERY);
    const sync = () => {
      narrow = mobile.matches;
      desktop = wide.matches && !mobile.matches;
    };
    sync();
    mobile.addEventListener('change', sync);
    wide.addEventListener('change', sync);
    return () => {
      mobile.removeEventListener('change', sync);
      wide.removeEventListener('change', sync);
    };
  });
  let inPlace = $derived(narrow || Boolean(dayBody));
  /* THE DAY OPENS, IT DOES NOT APPEAR (Marco, 20-11-2026). Only a day asked
     for (Hoy, a link) opens on arrival (P2, revisión 28-11). */
  let picked = $state<string | null>(null);
  $effect(() => {
    untrack(() => {
      if (picked === null && pickWanted) {
        picked = pickWanted;
        onPick?.(picked);
      }
    });
  });
  let wantSeen = false;
  $effect(() => {
    const want = pickWanted;
    if (!onPick) return;
    if (!wantSeen) {
      wantSeen = true;
      if (want === null) return;
    }
    if (want !== untrack(() => picked)) picked = want;
  });
  const calmMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PICK_UNFOLD = { duration: calmMotion ? 0 : 200 };
  function pick(iso: string) {
    picked = picked === iso ? null : iso;
    onPick?.(picked);
  }
  /* WHAT OPENS IS SEEN (the Agenda's rule, revisión 219 § 2): a day opened
     low on the paper, or reached from «1 choque», comes into view once it
     has unfolded, above the thumb's island (the root's scroll padding) and
     never under the stuck weekday axis; one already in view stays. */
  $effect(() => {
    const iso = picked;
    const grid = gridEl;
    if (!iso || !grid || !inPlace || desktop) return;
    const view = grid.ownerDocument.defaultView;
    if (!view) return;
    const id = view.setTimeout(async () => {
      await tick();
      if (!grid.isConnected) return;
      const el = grid.querySelector<HTMLElement>(`[data-testid="month-pick"][data-peek-day="${iso}"]`);
      if (!el) return;
      const bar = grid.querySelector<HTMLElement>('.cal__wkh');
      const edge = bar ? (parseFloat(view.getComputedStyle(bar).top) || 0) + bar.getBoundingClientRect().height : 0;
      el.style.scrollMarginBlockStart = `${Math.ceil(edge)}px`;
      el.scrollIntoView?.({ block: 'nearest', behavior: calmMotion ? 'instant' : 'smooth' });
    }, PICK_UNFOLD.duration + 20);
    return () => view.clearTimeout(id);
  });
  function openOrPick(iso: string) {
    if (inPlace) pick(iso);
    else onDayOpen?.(iso);
  }

  /* THE FOOT ASKS FOR MORE, AND THE EYE NAMES THE MONTH. */
  let footEl = $state<HTMLElement>();
  let gridEl: HTMLElement | undefined = $state();
  $effect(() => {
    if (!footEl || !onReachEnd || typeof IntersectionObserver === 'undefined') return;
    // A new observer per paper: one only reports a CHANGE of crossing.
    void rows;
    const reach = onReachEnd;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && reach(), {
      rootMargin: '0px 0px 300px 0px',
    });
    io.observe(footEl);
    return () => io.disconnect();
  });
  $effect(() => {
    if (!gridEl || !onMonthShown) return;
    const grid = gridEl;
    const tell = onMonthShown;
    let raf = 0;
    const read = () => {
      raf = 0;
      const foot = grid.querySelector('.cal__wkh')?.getBoundingClientRect().bottom ?? 0;
      const ws = [...grid.querySelectorAll<HTMLElement>('.cal__wk')].map((wk) => {
        const r = wk.getBoundingClientRect();
        return { monday: wk.dataset.mon ?? '', top: r.top, bottom: r.bottom };
      });
      const m = monthUnderStrip(ws, foot, todayIso);
      if (m) tell(m);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (raf) cancelAnimationFrame(raf);
    };
  });

  /* HARD STOP AT THIS WEEK: the past never loads accidentally by scrolling up;
     the reader crosses into earlier weeks or months via the discrete border door. */
  let pastLoading = $state(false);
  async function fireEarlier() {
    if (!onReachStart || pastLoading) return;
    pastLoading = true;
    try {
      await onReachStart();
    } finally {
      pastLoading = false;
    }
  }

  /* ON A PHONE THE MONTH OPENS ON THIS WEEK (ADR-231). */
  let openedOnToday = false;
  $effect(() => {
    if (openedOnToday || !narrow || !gridEl) return;
    const week = gridEl.querySelector<HTMLElement>(`.cal__wk:has([data-day="${pickWanted ?? todayIso}"])`);
    if (!week) return;
    openedOnToday = true;
    const strip = gridEl.querySelector('.cal__wkh')?.getBoundingClientRect().bottom ?? 0;
    const delta = week.getBoundingClientRect().top - strip;
    if (delta > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  });

  // ── «Quién falta»: a person's absence is a bar (tarea 165) ───────────
  type AbsenceBar = {
    key: string;
    lane: number;
    col: number;
    span: number;
    cutLeft: boolean;
    cutRight: boolean;
    who: string;
    label: string;
    tentative: boolean;
    hit: boolean;
  };
  type MoreBar = { key: string; lane: number; col: number; span: number; n: number; title: string };
  /** Two absences a week, then «+N más» (Marco, «Sí, las siete», 16-11). */
  const ABSENCE_CAP = 2;
  function weekAbsences(week: readonly string[]): { bars: AbsenceBar[]; more: MoreBar | null; lanes: number } {
    if (!showAbsences) return { bars: [], more: null, lanes: 0 };
    const first = week[0];
    const last = week[6];
    const all: AbsenceBar[] = [];
    blackouts.forEach((b, i) => {
      if (b.company || b.to < first || b.from > last) return;
      const a = week.indexOf(b.from < first ? first : b.from);
      const z = week.indexOf(b.to > last ? last : b.to);
      all.push({
        key: `ab:${b.id ?? i}:${first}`,
        lane: 0,
        col: a,
        span: z - a + 1,
        cutLeft: b.from < first,
        cutRight: b.to > last,
        who: b.subject ?? b.label,
        label: b.note ? `${b.label} · ${b.note}` : b.label,
        tentative: b.tentative,
        hit: Boolean(b.hit) && !b.tentative,
      });
    });
    all.sort((x, y) => x.col - y.col || y.span - x.span);
    const bars = all.slice(0, ABSENCE_CAP);
    const rest = all.slice(ABSENCE_CAP);
    const rowsUsed: Array<Array<[number, number]>> = [];
    const place = (b: { col: number; span: number; lane: number }) => {
      let lane = rowsUsed.findIndex((r) => r.every(([x, y]) => b.col + b.span <= x || b.col >= y));
      if (lane === -1) lane = rowsUsed.push([]) - 1;
      rowsUsed[lane].push([b.col, b.col + b.span]);
      b.lane = lane;
    };
    bars.forEach(place);
    let more: MoreBar | null = null;
    if (rest.length) {
      const col = Math.min(...rest.map((b) => b.col));
      more = {
        key: `more:${first}`,
        lane: 0,
        col,
        span: Math.max(...rest.map((b) => b.col + b.span)) - col,
        n: rest.length,
        title: rest.map((b) => b.label).join('\n'),
      };
      place(more);
    }
    return { bars, more, lanes: rowsUsed.length };
  }

  /* CREAR EN EL HUECO (ADR-139): a double click and a long press on the free
     space of a day reach the frame's create door; the number row and the
     day's lane answer alike, as they share the hover. */
  let hoverDay = $state<string | null>(null);
  /** Something is drawn on the day (a ficha, a trip): no hole there to create in. */
  function occupied(iso: string): boolean {
    const wi = rows.findIndex((w) => w.includes(iso));
    if (wi < 0) return false;
    const col = rows[wi].indexOf(iso);
    return strips[wi].pieces.some((p) => (p.t === 'stop' ? !p.off : p.t === 'leg') && p.col <= col && col < p.col + p.span);
  }
  /* A double press creates only on a true hole, and only with a mouse: on a
     phone two quick taps open and fold the day, and creating is the long
     press (ADR-139; revisión 219 § 6). */
  function createHere(e: MouseEvent, iso: string) {
    if (!onDayCreate || narrow || occupied(iso) || !isFreeSpace(e.target, e.currentTarget as Element)) return;
    window.getSelection()?.removeAllRanges();
    onDayCreate(iso);
  }
  /** The second press of a double click would select the nearest word. */
  function keepSelection(e: MouseEvent) {
    if (onDayCreate && e.detail > 1 && isFreeSpace(e.target, e.currentTarget as Element)) e.preventDefault();
  }
  /* THE WHOLE COLUMN OPENS THE DAY (ADR-299). The lane is drawn over the day
     cells and lets the pointer through, so a press on a ficha opens the day
     of the column it fell on; the number keeps its own button. The second
     press of a double click is the create gesture's. */
  function cellClick(e: MouseEvent, iso: string) {
    if (e.detail > 1 && !narrow) return;
    const free = narrow ? !(e.target as HTMLElement).closest('button, a') : isFreeSpace(e.target, e.currentTarget as Element);
    if (free && (narrow || onDayOpen || dayBody)) openOrPick(iso);
  }
  function cellPress(iso: string): Attachment<HTMLElement> | undefined {
    if (!onDayCreate || occupied(iso)) return undefined;
    const create = onDayCreate;
    return longPress(() => create(iso));
  }

  const place = (p: { col: number; span: number }, row: string) => `grid-row: ${row}; grid-column: ${p.col + 1} / span ${p.span}`;
</script>

{#if reviewing}
  <TourReview tour={reviewing} close={() => (reviewing = null)} openDay={(day) => {
    if (day !== picked) openOrPick(day);
    gridEl?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.scrollIntoView({ block: 'center' });
  }} />
{/if}
<div class="cal__month-body" class:cal__month-body--split={desktop && Boolean(dayBody)}>
<div
  class="cal__grid"
  class:cal__grid--loading={loading}
  class:cal__grid--travel={travelDays}
  class:cal__grid--doors={Boolean(onDayOpen || dayBody)}
  role="group"
  tabindex="-1"
  aria-label={label}
  bind:this={gridEl}
>
  <!-- Hard stop at this week: explicit, quiet door to reveal earlier weeks or months. -->
  {#if onReachStart || noEarlierLabel}
    <div class="cal__past" role="status" data-past={pastLoading ? 'loading' : onReachStart ? 'more' : 'none'} data-testid="month-past">
      {#if pastLoading}
        <span class="cal__past-note">{loadingLabel}</span>
      {:else if onReachStart}
        <button
          type="button"
          class="cal__past-btn hit"
          data-testid="month-earlier"
          onclick={() => void fireEarlier()}
        >
          <span class="cal__past-arrow" aria-hidden="true">↑</span>
          <span>{earlierLabel}</span>
        </button>
      {:else}
        <span class="cal__past-note">{noEarlierLabel}</span>
      {/if}
    </div>
  {/if}
  <!-- THE WEEKDAY AXIS NEVER GOES: there is no weekend wash by law (in this
       trade Saturday is the best working day), so the names are the reading. -->
  <div class="cal__wkh">
    {#each wkLabels as w, i (i)}
      <span class="cal__weekday"><span class="cal__wd--l">{w}</span><span class="cal__wd--s">{w.slice(0, 1)}</span></span>
    {/each}
  </div>
  {#each weeks as week, wi (week[0].iso)}
    {@const strip = strips[wi]}
    {@const abs = weekAbsences(rows[wi])}
    {@const dayCards = week.map((d, i) => cardsOn(strip.pieces, d.iso, i))}
    {@const dayClash = week.map((d, i) => clashOf(d.iso, dayCards[i]))}
    <div class="cal__wk" data-mon={week[0].iso}>
      <div class="cal__wkc" style="grid-template-rows: auto {'auto '.repeat(abs.lanes)}1fr">
        {#each week as day, di (day.iso)}
          {@const mark = dayClash[di]}
          <div
            class="cal__num"
            class:cal__day--today={day.iso === todayIso}
            class:cal__day--past={day.iso < todayIso}
            class:cal__day--sel={inPlace && picked === day.iso}
            data-month-start={day.iso.endsWith('-01') ? day.iso.slice(0, 7) : undefined}
            data-hover={hoverDay === day.iso ? '' : undefined}
            style="grid-row: 1; grid-column: {di + 1}"
            data-day={day.iso}
            onmouseenter={() => (hoverDay = day.iso)}
            onmouseleave={() => (hoverDay = hoverDay === day.iso ? null : hoverDay)}
            onmousedown={keepSelection}
            ondblclick={(e) => createHere(e, day.iso)}
            {@attach cellPress(day.iso)}
            onclick={(e) => cellClick(e, day.iso)}
            role="presentation"
          >
            <span class="cal__day-head">
              {#snippet dayWord()}{Number(day.iso.slice(8))}{#if day.iso.endsWith('-01')} {@const mw = monthWords(day.iso)}<span class="cal__mname cal__mname--l"
                    >{mw.long}</span
                  ><span class="cal__mname cal__mname--s">{mw.short}</span>{/if}{/snippet}
              {#if onDayOpen || dayBody}
                <button
                  type="button"
                  class="cal__day-num"
                  title={openDayLabel(day.iso)}
                  aria-label={openDayLabel(day.iso)}
                  aria-current={day.iso === todayIso ? 'date' : undefined}
                  aria-expanded={dayBody ? picked === day.iso : undefined}
                  onclick={() => openOrPick(day.iso)}>{@render dayWord()}</button
                >
              {:else}
                <span class="cal__day-num">{@render dayWord()}</span>
              {/if}
              {#if day.iso === todayIso}<span class="cal__today" aria-hidden="true">{t('planner.month_today', L)}</span>{/if}
            </span>
            {#if mark}
              <span class="cal__num-clash" data-testid="month-clash-mark" title={clashWord(mark)}>
                <TransportIcon mode="clash" size="1em" />
              </span>
            {/if}
          </div>
        {/each}
        <!-- The day cells: the doors under the bars and the lane. -->
        {#each week as day, di (day.iso)}
          <div
            class="cal__day"
            class:cal__day--sel={inPlace && picked === day.iso}
            style="grid-row: 2 / -1; grid-column: {di + 1}"
            data-day={day.iso}
            onmouseenter={() => (hoverDay = day.iso)}
            onmouseleave={() => (hoverDay = hoverDay === day.iso ? null : hoverDay)}
            onmousedown={keepSelection}
            ondblclick={(e) => createHere(e, day.iso)}
            {@attach cellPress(day.iso)}
            onclick={(e) => cellClick(e, day.iso)}
            role="presentation"
          ></div>
        {/each}
        <!-- «QUIÉN FALTA»: between the numbers and the fichas, the calm face and
             the name; leaning, dashed and «?» while not sure; cut where it goes on. -->
        {#each abs.bars as b (b.key)}
          <span
            class="cal__bar cal__bar--absence"
            class:cal__bar--cutl={b.cutLeft}
            class:cal__bar--cutr={b.cutRight}
            class:cal__bar--tent={b.tentative}
            class:cal__bar--hit={b.hit}
            data-testid="month-bar-absence"
            style={place(b, String(b.lane + 2))}
            title={b.label}
            ><!-- One day on a phone has room for the first name or the face, not both: the name
                 says who (the face is the calm one, the same for all; § 8). -->{#if !(narrow && b.span === 1)}<Avatar
                size="2xs"
                name={b.who}
                home
                decorative
              />{/if}<span class="cal__bar-n" class:guess={b.tentative}
              >{narrow && b.span === 1 ? b.who.split(' ')[0] : b.who}{#if b.tentative}?{/if}</span
            ></span
          >
        {/each}
        {#if abs.more}
          <span class="cal__bar cal__bar--more" data-testid="month-bar-more" style={place(abs.more, String(abs.more.lane + 2))} title={abs.more.title}
            >{moreAbsentLabel(abs.more.n)}</span
          >
        {/if}
        <div
          class="cal__lane"
          style="grid-row: {abs.lanes + 2}; grid-column: 1 / -1; grid-template-rows: {strip.trays.length ? 'auto auto 1fr' : '1fr'}"
        >
          {#each strip.trays as tray (tray.key)}
            <span class="cal__tray" class:cal__tray--cutl={tray.cutLeft} class:cal__tray--cutr={tray.cutRight}
              data-testid="month-tray" style={place(tray, '1 / 3')} title="{tourWord} · {tray.tour.name ?? tray.tour.cities.join(', ')}"></span>
            <button type="button" class="cal__rail" style={place(tray, '1')}
              aria-haspopup="dialog"
              aria-label={`${tray.tour.status === 'suggested' ? t('planner.tour_suggestion', L) : tourWord} · ${tourDates(tray.tour)} · ${tray.tour.cities.join(', ')}`}
              onclick={() => (reviewing = tray.tour)}>
              {#if tray.cutLeft}<i class="cal__cut"></i>{/if}
              <strong data-testid="month-tray-word">{tourWord}</strong>
              {#if tray.tour.status === 'suggested'}<span class="cal__suggestion">{t('planner.tour_inferred', L)}</span>{/if}
              {#if !tray.cutLeft && tray.span >= 2}<span>{tourDates(tray.tour)}</span>{/if}
              <i class="cal__line"></i>
              {#if tray.cutRight}
                <span class="cal__continues">{t('planner.tour_continues', L, { day: Number(addDaysIso(week[6].iso, 1).slice(8)) })}</span>
                <i class="cal__cut"></i>
              {/if}
            </button>
          {/each}
          {#each strip.closed as c (c.key)}
            <span
              class="cal__closed"
              class:cal__closed--tent={c.tentative}
              class:cal__closed--cutl={c.cutLeft}
              class:cal__closed--cutr={c.cutRight}
              data-testid="month-bar-closed"
              style={place(c, '1 / -1')}
              title={c.note ?? closedWord}
              ><span class="cal__closed-w cal__closed-w--l" class:guess={c.tentative}>{closedWord}{#if c.tentative}?{/if}</span><span
                class="cal__closed-w cal__closed-w--s"
                class:guess={c.tentative}>{closedShortWord}{#if c.tentative}?{/if}</span
              ></span
            >
          {/each}
          {#each week as { iso }, col (iso)}
            {@const cards = dayCards[col]}
            {@const inside = strip.trays.some((p) => p.col <= col && col < p.col + p.span)}
            {#if cards.length}
              {@const clash = dayClash[col]}
              <div class="cal__stack" class:cal__piece--past={iso < todayIso} class:cal__stack--tour={inside}
                style={place({ col, span: 1 }, inside ? '2' : '1 / -1')}>
                {#if clash}
                  <span class="cal__clash" data-testid="month-clash">{clashWord(clash)}</span>
                {/if}
                {#each cards as card (card.key)}
                  {@render monthCard(card, iso)}
                {/each}
              </div>
            {/if}
          {/each}
          {#each week as { iso }, col (iso)}
            {#if !loading && restDays.has(iso) && !dayCards[col].length}
              <span class="cal__off" data-testid="month-free" style={place({col, span: 1}, '2')}>{t('planner.tour_day_off', L)}</span>
            {/if}
          {/each}
        </div>
      </div>
    </div>
    {#if !desktop && dayBody && picked && week.some((d) => d.iso === picked)}
      {@const iso = picked}
      {@const col = week.findIndex((d) => d.iso === iso)}
      {@const from = Math.min(Math.max(col - 1, 0), 4)}
      <!-- The picked day, whole, under its week (ADR-209, 253). On a tablet
           three days wide, the ficha of a city, under the day and never past the
           grid's edge; on a phone the whole width (ADR-342 § 5). The notch points
           at the day. -->
      <div
        class="cal__pick"
        data-testid="month-pick"
        data-peek-day={iso}
        style="--pick-from: {from + 1}; --pick-at: {((col - from + 0.5) / 3) * 100}%; --pick-at-all: {((col + 0.5) / 7) * 100}%"
        transition:slide|global={PICK_UNFOLD}
      >
        <div class="cal__pick-in">{@render dayBody(iso, plan.tours.find((x) => x.first <= iso && iso <= x.last) ?? null, showCard)}</div>
      </div>
    {/if}
  {/each}
  <div class="cal__foot" bind:this={footEl} aria-hidden="true"></div>
</div>
  {#if desktop && dayBody && !picked}
    <aside class="cal__side cal__index" aria-label={label}>
      <strong>{label}</strong>
      {#each monthIndex as item (item.day)}
        <button type="button" class="cal__index-day" onclick={() => openOrPick(item.day)}>
          <span>{formatDay(item.day, { locale })}</span>
          <span>{item.places}</span>
        </button>
      {:else}
        <span>{loading ? loadingLabel : t('planner.empty_month', L)}</span>
      {/each}
    </aside>
  {:else if desktop && dayBody && picked}
    {@const iso = picked}
    {#key iso}
      <aside class="cal__side" data-testid="month-pick" data-peek-day={iso} aria-label={openDayLabel(iso)}>
        {@render dayBody(iso, plan.tours.find((x) => x.first <= iso && iso <= x.last) ?? null, showCard)}
        {#if onDayCreate}
          <Button size="s" variant="secondary" onclick={() => onDayCreate?.(iso)}>{t('palette.new_date', L)}</Button>
        {/if}
      </aside>
    {/key}
  {/if}
</div>

{#snippet mark(project: PerformanceEvent['project'] | undefined, small = false)}
  {#if project}
    <IdentityMark size={small ? '1.125rem' : '1.25rem'} accent={accentVarFor(project)} name={project.name} initials={project.initials} icon={project.icon} markMode={project.mark_mode} markUrl={project.mark_url} markStyle={project.mark_style} slug={project.slug} />
  {/if}
{/snippet}

{#snippet showCard(row: DayOpenRow)}
  {@const perf = perfById.get(row.refId)}
  {#if perf}
    {@const city = perf.city || perf.venue?.city || null}
    {@const extra = row.sub?.split(' · ').filter((part) => part !== city).join(' · ')}
    <div class="cal__detail" class:cal__piece--past={perf.performed_at.slice(0, 10) < todayIso}>
      {@render monthCard({
        key: row.key, perf, city, date: null, travel: false, hour: row.at ?? '', held: row.leans, setups: []
      }, perf.performed_at.slice(0, 10), extra ?? '')}
    </div>
  {/if}
{/snippet}

{#snippet monthCard(r: Omit<Card, 'sort'>, iso: string, detail?: string)}
  {@const project = r.perf?.project ?? r.date?.project}
  {#if r.travel && r.date}
    {@const trip = monthTrip(r.date)}
    {@const direction = trip.direction ? t(trip.direction, L) : ''}
    {@const mode = trip.mode === 'other' ? direction || t('planner.kind_travel_day', L)
      : [t(`planner.mode_${trip.mode}`, L), direction].filter(Boolean).join(' · ')}
    <div class="cal__leg" data-testid="month-leg" class:guess={r.held}>
      <span class="cal__leg-head">
        <TransportIcon mode={trip.mode} /><span>{mode}</span><i class="cal__trace"></i>{@render mark(project, true)}
      </span>
      {#if trip.destination}<span class="cal__leg-to">{trip.destination}</span>{/if}
      {#if r.hour}<span class="cal__hh">{r.hour}</span>{/if}
    </div>
  {:else if r.date?.kind === 'day_off'}
    <span class="cal__off" data-testid="month-off">{whatOfDate(r.date)}</span>
  {:else}
    {@const space = spaces.get((r.perf ? perfWorkspaceId(r.perf) : project?.workspace_id) ?? '')}
    {@const showLabel = project?.name || space?.name || null}
    {@const showTitle = project?.name && space?.name && project.name !== space.name ? `${project.name} · ${space.name}` : showLabel ?? undefined}
    {@const venue = r.perf?.venue_name || r.perf?.venue?.name || r.date?.venue_name}
    {@const city = r.city || venue || (r.date && !setup(r.date) ? whatOfDate(r.date) : null)}
    {@const what = r.date && !setup(r.date) ? whatOfDate(r.date) : null}
    <div class="cal__stop" class:cal__stop--hold={r.held} class:grain={r.held} data-testid={detail === undefined ? 'month-stop' : 'day-show'} data-first={iso}
      style:--stop-ink={project ? accentVarFor(project) : undefined}>
      <span class="cal__stop-head cal__stop-day" data-day={iso}>
        {@render mark(project)}
        {#if showLabel}<span class="cal__company" title={showTitle}>{showLabel}</span>{/if}
        {#if r.hour}<span class="cal__hh">{r.hour}</span>{/if}
      </span>
      {#if city}<span class="cal__stop-city">{city}</span>{/if}
      {#if venue && venue !== city}<span class="cal__stop-venue">{venue}</span>{/if}
      {#if what && what !== city && what !== venue}<span class="cal__stop-venue">{what}</span>{/if}
      {#each setup(r.date) ? [r] : r.setups as item (item.key)}
        <span class="cal__setup"><TransportIcon mode="setup" /><span>{whatOfDate(item.date!)}{item !== r && item.hour ? ' · ' + item.hour : ''}</span></span>
      {/each}
      {#if r.held}<em>{optionWord}</em>{/if}
      {#if detail && (!r.held || detail !== optionWord)}<span class="cal__stop-venue">{detail}</span>{/if}
      {#if detail === undefined && hurry && r.perf?.id === hurry.id}
        <span class="cal__due" class:cal__due--urgent={urgent.holds} data-testid="month-due"
          ><i class="missing-dot missing-dot--s" class:missing-dot--urgent={urgent.holds} aria-hidden="true"></i>{dueWord}</span>
      {/if}
    </div>
  {/if}
{/snippet}

<style>
  @layer components {
    /* A calendar's lines are structure, not state: nothing to fade (the
       global colour transition flashed a rule six times too dark, `_tasks.md § 39`). */
    .cal__wk,
    .cal__wkh,
    .cal__wkc,
    .cal__day {
      transition: none;
    }

    .cal__side.cal__index { gap: var(--space-2xs); }
    .cal__side.cal__index > strong::first-letter { text-transform: uppercase; }
    .cal__index-day {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--space-s);
      align-items: center;
      min-block-size: var(--touch-target);
      padding: var(--space-xs);
      text-align: start;
      border: 0;
      border-block-start: var(--divider-light);
      background: transparent;
      color: var(--text-color);
      font-size: var(--text-s);
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    @media (hover: hover) { .cal__index-day:hover { background: var(--bg-hover); } }
    .cal__index-day span:first-child { font-variant-numeric: tabular-nums; color: var(--text-muted); }
    .cal__month-body--split {
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(18rem, 30%, 25rem);
      gap: var(--space-m);
    }
    .cal__side {
      --side-top: calc(var(--month-axis-top, var(--header-height)) + var(--space-s));
      padding-inline-start: var(--space-m);
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      --day-panel-pad: 0;
      --day-panel-paper: var(--bg);
      --day-panel-rule: 0;
      position: sticky;
      inset-block-start: var(--side-top);
      align-self: start;
      display: grid;
      gap: var(--space-m);
      max-block-size: calc(100dvh - var(--side-top) - var(--space-s));
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .cal__grid {
      --cal-pad: var(--space-xs);
      --cal-head-pad: var(--space-s);
      --cal-ink: calc(var(--cal-pad) + var(--cal-head-pad));
      display: flex;
      flex-direction: column;
      transition: opacity var(--transition);
    }
    .cal__grid--loading {
      opacity: 0.6;
    }
    /* Hard stop at this week: quiet top border door to step backwards intentionally. */
    .cal__past {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--space-l);
      margin: 0;
      padding-block: var(--space-2xs);
      text-align: center;
      color: var(--text-faint);
    }
    .cal__past-note {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .cal__past-btn {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .cal__past-btn:hover {
        background: var(--bg-hover);
        color: var(--text-color);
      }
    }
    .cal__past-btn:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }
    .cal__past-arrow {
      font-size: var(--text-xs);
      line-height: 1;
    }

    /* THE AXIS STAYS, under the stuck title (Marco, 16-11): the page
       measures where it sticks; the weeks pass under it. */
    .cal__wkh {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      position: sticky;
      inset-block-start: var(--month-axis-top, var(--header-height));
      z-index: 2;
      background: var(--bg);
    }
    .cal__weekday {
      text-transform: capitalize;
      padding: var(--space-s) var(--cal-pad) var(--space-s) var(--cal-ink);
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
    }
    .cal__wd--s,
    .cal__mname--s,
    .cal__closed-w--s {
      display: none;
    }

    /* A continuous week lets a multi-day stop span its days. */
    .cal__wk {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .cal__wk:has(+ .cal__foot) {
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .cal__wkc {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      min-block-size: calc(var(--control-size-m) * 2);
    }
    .cal__num[data-month-start] {
      border-inline-start: var(--line-thick) solid var(--heading-color);
      background: var(--bg-light);
    }
    .cal__num[data-month-start] .cal__mname { font-weight: 650; color: inherit; }
    .cal__num {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding: var(--space-xs) var(--cal-pad) var(--space-2xs);
      container-type: inline-size;
    }
    .cal__day {
      min-inline-size: 0;
    }
    .cal__grid--doors .cal__num,
    .cal__grid--doors .cal__day {
      cursor: pointer;
    }

    .cal__day-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--space-xs);
      inline-size: fit-content;
      max-inline-size: 100%;
      padding: var(--space-xs) var(--cal-head-pad);
      border-radius: var(--radius-s);
    }
    .cal__day-num {
      padding: 0;
      border: 0;
      background: none;
      font-family: var(--font-sans);
      font-weight: 500;
      font-size: var(--text-s);
      line-height: 1.1;
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .cal__day--past .cal__day-num {
      color: var(--text-faint);
    }
    button.cal__day-num {
      cursor: pointer;
      transition: color var(--duration-fast);
    }
    .cal__num[data-hover] button.cal__day-num {
      color: var(--text-color);
    }
    @media (hover: hover) {
      button.cal__day-num:hover {
        color: var(--text-color);
      }
    }
    button.cal__day-num:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
      border-radius: var(--radius-xs);
    }
    /* The reach is the `::after`'s (base.css) and the whole column's: the
       number takes no width it does not draw (it pushed «HOY» out, § 4). */
    @media (pointer: coarse) {
      button.cal__day-num {
        min-block-size: 1.5rem;
        text-align: start;
      }
    }

    .cal__mname {
      margin-inline-start: var(--space-2xs);
      font-size: inherit;
      font-weight: 600;
    }
    @container (max-width: 5rem) {
      .cal__mname--l {
        display: none;
      }
      .cal__mname--s {
        display: inline;
      }
    }

    .cal__day--today .cal__day-head { background: var(--text-color); }
    .cal__day--today .cal__day-num,
    .cal__day--today[data-hover] button.cal__day-num,
    .cal__today { color: var(--bg); }
    .cal__today { font-size: var(--text-xs); }
    .cal__num.cal__day--sel .cal__day-head {
      outline: var(--line-hairline) solid var(--text-color);
      outline-offset: 1px;
    }
    .cal__num-clash {
      flex: none;
      display: inline-flex;
      font-size: var(--text-s);
      color: var(--signal-clash);
    }
    @container (max-width: 9rem) {
      .cal__day-head:has(+ .cal__num-clash) .cal__mname--l {
        display: none;
      }
      .cal__day-head:has(+ .cal__num-clash) .cal__mname--s {
        display: inline;
      }
    }

    /* ── THE LANE (ADR-332 § 3) ─────────────────────────────────────────
       Drawn over the day cells and transparent to the pointer: what is on
       it is read; the column under it is the door (ADR-299). */
    .cal__lane {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      min-block-size: var(--touch-target);
      padding-block: var(--space-2xs) var(--space-s);
      pointer-events: none;
    }

    .cal__tray, .cal__rail { margin-inline: var(--cal-pad); }
    .cal__tray {
      border-radius: var(--radius-l);
      background: var(--tour-tray);
    }
    .cal__rail {
      appearance: none;
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      pointer-events: auto;
      cursor: pointer;
      overflow: hidden;
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding: var(--space-xs) var(--cal-head-pad);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
      container-type: inline-size;
    }
    @media (hover: hover) { .cal__rail:hover { background: var(--bg-hover); color: var(--heading-color); } }
    .cal__rail strong {
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
    }
    .cal__line, .cal__trace {
      flex: 1;
      display: flex;
      align-items: center;
      opacity: 0.6;
    }
    .cal__line::before, .cal__trace::before {
      content: '';
      flex: 1;
      border-block-start: var(--line-hairline) solid;
    }
    .cal__line::after, .cal__trace::after {
      content: '';
      inline-size: 0.3rem;
      aspect-ratio: 1;
      border: var(--line-hairline) solid;
      border-radius: var(--radius-circle);
    }
    .cal__line::after { background: currentColor; }
    .cal__rail:has(.cal__continues):not(:has(.cal__cut:first-child)) .cal__line { flex-direction: row-reverse; }
    .cal__trace { min-inline-size: 1.2rem; }
    .cal__cut {
      flex: none;
      inline-size: 0.4rem;
      block-size: 0.75em;
      border-inline: var(--line-thin) solid;
      transform: skewX(-23deg);
    }
    @container (max-width: 20rem) {
      .cal__continues { display: none; }
    }
    @container (max-width: 9rem) {
      .cal__rail span { display: none; }
    }
    @container (max-width: 4rem) {
      .cal__rail strong { display: none; }
    }
    .cal__tray--cutl {
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__tray--cutr {
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }

    /* THE COMPANY CLOSED · the hatch, over its days, named once. */
    .cal__closed {
      display: flex;
      align-items: center;
      min-inline-size: 0;
      /* One closure keeps one body from a week to the next (§ 11). */
      min-block-size: var(--control-size-m);
      margin-inline: var(--cal-pad);
      padding-inline: calc(var(--cal-ink) - var(--cal-pad)) var(--space-xs);
      border-radius: var(--radius-s);
      background: var(--closed-hatch);
      overflow: hidden;
    }
    .cal__closed--cutl {
      margin-inline-start: 0;
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__closed--cutr {
      margin-inline-end: 0;
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .cal__closed--tent {
      border: var(--line-hairline) dashed var(--border-color-dark);
    }
    .cal__closed-w {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .cal__stack {
      min-inline-size: 0;
      align-self: start;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-xs);
      margin-inline: var(--cal-pad);
      font-size: var(--text-s);
      line-height: 1.28;
      overflow-wrap: anywhere;
      container-type: inline-size;
    }
    .cal__stop, .cal__leg {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2xs);
      padding: var(--space-s);
      border-radius: var(--radius-m);
      background: var(--bg-light);
    }
    .cal__stop {
      border-inline-start: var(--line-thick) solid var(--stop-ink, var(--text-faint));
      box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-light);
    }
    .cal__stop-head, .cal__leg-head, .cal__setup {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .cal__stop-head { margin-block-end: var(--space-2xs); }
    .cal__detail { min-inline-size: 0; overflow-wrap: anywhere; padding-block: var(--space-2xs); }
    :is(.cal__stack, .cal__detail) :global(.mark) { flex: none; }
    .cal__company {
      font-size: 0.92em;
      font-weight: 540;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cal__hh {
      font-size: 0.92em;
      font-weight: 595;
      font-variant-numeric: tabular-nums;
    }
    .cal__stop-head .cal__hh { margin-inline-start: auto; flex: none; max-inline-size: 70%; overflow-wrap: normal; }
    .cal__stop-city { font-weight: 625; }
    .cal__stop-venue, .cal__setup, .cal__stop em {
      color: var(--text-muted);
      font-size: 0.92em;
    }
    .cal__setup { font-size: 0.84em; }
    .cal__stop--hold {
      border-inline-start-color: var(--text-faint);
      font-style: italic;
    }
    .cal__stop--hold :is(em, :global(.mark)) { font-style: normal; }
    .cal__stop--hold::after {
      mask-image: linear-gradient(108deg, transparent 42%, currentColor 85%);
      opacity: 1;
    }
    .cal__stop em { font-weight: 550; }
    .cal__stop em::first-letter, .cal__leg-head span::first-letter { text-transform: uppercase; }
    .cal__clash {
      padding-inline: var(--space-s);
      letter-spacing: var(--tracking-tight);
      color: var(--signal-clash);
      font-weight: var(--signal-urgent-weight);
      font-size: 0.86em;
      text-wrap: balance;
    }
    .cal__leg { background: var(--calendar-trip-paper); color: var(--calendar-trip-ink); }
    .cal__leg-head { font-size: 0.93em; font-weight: 600; letter-spacing: var(--tracking-tight); }
    .cal__leg-head span { overflow-wrap: normal; hyphens: auto; }
    /* In a tour the trip draws no box, so its end padding holds nothing: the
       row takes it, and the word stops meeting the project's mark in the
       week's narrowest column (2 px, barrido del 18-12; Marco, 19-12). With
       «Días de viaje» on the trip is a drawn box again: it keeps its padding
       and the box takes the end margin instead. */
    .cal__stack--tour .cal__leg { padding-inline: var(--space-xs) 0; }
    .cal__grid--travel .cal__stack--tour .cal__leg { padding-inline-end: var(--space-xs); margin-inline-end: 0; }
    .cal__stack--tour .cal__leg-head { gap: var(--space-2xs); }
    .cal__leg-to { font-weight: 550; color: var(--text-color); }
    .cal__stack--tour { padding-block-end: var(--space-s); }
    .cal__stack--tour :is(.cal__stop, .cal__leg) {
      padding-block: var(--space-2xs);
      background: transparent;
      box-shadow: none;
      border-radius: var(--radius-xs);
      margin-inline: var(--space-xs);
    }
    .cal__piece--past :is(.cal__stop:not(.cal__stop--hold), .cal__leg) {
      color: var(--text-muted);
      filter: saturate(0.55);
    }
    .cal__piece--past .cal__leg-to { color: inherit; }
    .cal__piece--past :is(.cal__stop:not(.cal__stop--hold), .cal__leg) :global(.mark) { opacity: var(--season-past-opacity); }
    .cal__grid--travel .cal__lane :is(.cal__stop, .cal__rail, .cal__tray, .cal__off) { opacity: 0.42; }
    .cal__grid--travel .cal__leg {
      outline: var(--line-hairline) solid var(--calendar-trip-ink);
      background: var(--calendar-trip-paper);
    }
    @container (max-width: 8.5rem) {
      .cal__stop, .cal__leg { padding-inline: var(--space-xs); }
      .cal__clash { padding-inline: var(--space-xs); }
      .cal__leg-head { gap: var(--space-2xs); }
      .cal__stop-head:has(.cal__hh) { flex-wrap: wrap; row-gap: var(--space-2xs); }
      .cal__stop-head:has(.cal__hh) .cal__company { order: 1; flex-basis: 100%; }
      .cal__trace { display: none; }
      .cal__leg-head span { overflow-wrap: anywhere; }
      .cal__leg-head :global(.mark) { margin-inline-start: auto; }
    }
    /* THE SCREEN'S ONE AMBER (S1): the ring and «vence»; in ink when the
       screen's amber is another block's. */
    .cal__due {
      display: inline-block;
      max-inline-size: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: var(--text-xs);
      line-height: 1.3;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .cal__due--urgent {
      font-weight: var(--signal-urgent-weight);
      color: var(--missing-ink);
    }
    /* A day off, a hole: the margin voice, said where it starts. */
    .cal__off {
      align-self: center;
      min-inline-size: 0;
      margin-inline: var(--cal-pad);
      padding-inline: calc(var(--cal-ink) - var(--cal-pad)) var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    /* A day off's name breaks between words, never inside one, in two lines
       at most; a word longer than its column fades on its trailing air as a
       city does (it was broken letter by letter at 390). */
    .cal__off {
      max-block-size: 2lh;
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xs)), transparent);
    }
    /* ── «QUIÉN FALTA» · a person out: the calm face, the name ──────────── */
    .cal__bar {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      margin: var(--line-hairline) var(--cal-pad) var(--space-2xs);
      padding: var(--line-hairline) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      font-size: var(--text-xs);
      line-height: 1.3;
      color: var(--text-color);
      white-space: nowrap;
      overflow: hidden;
      pointer-events: none;
    }
    .cal__bar :global(.avatar) {
      flex: none;
    }
    /* A long name fades on its own trailing air, as a city does. */
    .cal__bar-n {
      min-inline-size: 0;
      padding-inline-end: var(--space-xs);
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xs)), transparent);
    }
    .cal__bar--cutr {
      margin-inline-end: 0;
      border-inline-end-width: 0;
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .cal__bar--cutl {
      margin-inline-start: 0;
      border-inline-start-width: 0;
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__bar--tent {
      border-style: dashed;
      color: var(--text-muted);
    }
    /* Booked on a confirmed gig while out (Marco, «Sí, en rojo», 16-11). */
    /* Its rule thick enough to be drawn double where colour is not enough
       (rule 23: a 1px double paints single). */
    .cal__bar--hit {
      border-color: var(--signal-clash);
      border-style: var(--signal-clash-style);
      border-width: var(--signal-clash-rule);
      color: var(--signal-clash);
      background: var(--signal-clash-wash);
    }
    .cal__bar--more {
      border-color: transparent;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }

    .cal__pick {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      padding: calc(var(--space-xs) + var(--day-open-notch) / 2) var(--cal-pad) var(--space-s);
    }
    .cal__pick-in {
      --pick-notch-at: var(--pick-at);
      position: relative;
      grid-column: var(--pick-from) / span 3;
      min-inline-size: 0;
    }
    /* The notch: the ficha's own paper and edge, turned, over its border. */
    .cal__pick-in::before {
      content: '';
      position: absolute;
      z-index: 1;
      inset-block-start: calc(var(--day-open-notch) / -2);
      inset-inline-start: calc(var(--pick-notch-at) - var(--day-open-notch) / 2);
      inline-size: var(--day-open-notch);
      block-size: var(--day-open-notch);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
      rotate: 45deg;
    }

    /* The phone keeps the marks and the hold word. Open the column for the full day. */
    @media (max-width: 47.999rem) {
      .cal__grid { --cal-pad: var(--space-2xs); --cal-head-pad: var(--space-2xs); }
      .cal__weekday { text-align: center; padding-inline: 0; }
      .cal__num { flex-direction: column; gap: var(--space-2xs); }
      .cal__num-clash { font-size: var(--text-xs); }
      .cal__day-head { margin-inline: auto; justify-content: center; min-inline-size: 2rem; }
      .cal__mname { font-size: var(--text-2xs); }
      .cal__rail { gap: var(--space-2xs); font-size: var(--text-2xs); }
      /* The cut mark leans: with 2 px each side it touched the band's edge
         and the tour's word. */
      .cal__cut { margin-inline: var(--space-xs); }
      /* Without a cut mark the word and the line's end begin where the mark
         would: the same inset from the band's edge either way (§ 25). */
      .cal__rail:not(:has(.cal__cut:first-child)) { padding-inline-start: var(--space-xs); }
      .cal__rail:not(:has(.cal__cut:last-child)) { padding-inline-end: var(--space-xs); }
      .cal__bar { gap: var(--space-2xs); padding-inline: var(--space-2xs); }
      .cal__wd--l, .cal__closed-w--l, .cal__today, .cal__leg-head :global(.mark) { display: none; }
      .cal__stack .cal__company, .cal__stack .cal__stop-head .cal__hh, .cal__stack .cal__stop-venue,
      .cal__leg-head span, .cal__leg-to, .cal__leg .cal__hh,
      .cal__setup span, .cal__clash, .cal__stack .cal__stop:has(.cal__stop-head :global(.mark)) .cal__stop-city {
        position: absolute;
        inline-size: var(--line-hairline);
        block-size: var(--line-hairline);
        clip-path: inset(50%);
        overflow: hidden;
      }
      .cal__wd--s, .cal__closed-w--s { display: inline; }
      .cal__closed-w--s {
        letter-spacing: var(--tracking-s);
        padding-inline: var(--space-2xs);
      }
      .cal__stack { font-size: var(--text-xs); text-align: center; }
      .cal__stack :is(.cal__stop, .cal__leg) {
        margin: 0;
        padding: var(--space-xs) 0;
        place-items: center;
        border: 0;
        background: transparent;
        box-shadow: none;
      }
      .cal__stack:not(.cal__stack--tour) .cal__leg, .cal__grid--travel .cal__stack .cal__leg {
        background: var(--calendar-trip-paper);
      }
      .cal__stack .cal__stop--hold {
        background: var(--bg-light);
        border-inline-start: var(--line-thin) solid var(--text-faint);
      }
      .cal__stack .cal__stop--hold::after { mask-image: linear-gradient(currentColor, transparent 36% 64%, currentColor); }
      .cal__leg-head { font-size: var(--text-m); }
      .cal__pick-in {
        --pick-notch-at: var(--pick-at-all);
        grid-column: 1 / -1;
      }
    }
  }
</style>
