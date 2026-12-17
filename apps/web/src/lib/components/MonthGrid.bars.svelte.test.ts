/** Monthly cards, continuous tours, clashes, closures and absences. */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import MonthGrid from './MonthGrid.svelte';
import { monthSpanWeeks } from '$lib/planner';
import type { BlackoutBandVM, ClashVM, DateEvent, PerformanceEvent } from '$lib/month-events';
import type { TourLine } from '$lib/tour-strip';

if (!Element.prototype.animate) {
  Element.prototype.animate = function () {
    return { cancel() {}, finished: Promise.resolve(), onfinish: null } as unknown as Animation;
  };
}

const dummyDayBody = createRawSnippet((iso: () => string) => ({
  render: () => `<p data-testid="open-body">${iso()}</p>`,
}));

const project = { id: 'p1', name: 'Gota', slug: 'gota', initials: 'GO', accent: null, workspace_id: 'w1' };
const other = { id: 'p2', name: 'Fil', slug: 'fil', initials: 'FP', accent: null, workspace_id: 'w1' };
const WINTER: TourLine = { id: 'l1', name: 'Gira de invierno', projectId: 'p1' };

function absence(id: string, from: string, to: string, who: string, over: Partial<BlackoutBandVM> = {}): BlackoutBandVM {
  return { id, from, to, company: false, tentative: false, label: `${who} · no disponible`, subject: who, ...over };
}

const closure: BlackoutBandVM = {
  id: 'shut',
  from: '2026-11-23',
  to: '2026-11-29',
  company: true,
  tentative: false,
  label: 'Muk Cia',
  subject: 'Muk Cia',
};

let seq = 0;
function gig(day: string, city: string, over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  seq += 1;
  return {
    id: `g${seq}`,
    slug: `g${seq}`,
    performed_at: day,
    status: 'confirmed',
    start_at: `${day}T19:00:00Z`,
    venue_name: `Teatre ${city}`,
    city,
    country: 'es',
    line_id: null,
    project,
    workspace_id: 'w1',
    venue: { name: `Teatre ${city}`, city, timezone: 'Europe/Madrid' },
    ...over,
  } as unknown as PerformanceEvent;
}
function trip(day: string, to: string, over: Partial<DateEvent> = {}): DateEvent {
  seq += 1;
  return {
    id: `t${seq}`,
    kind: 'travel_day',
    status: 'confirmed',
    title: null,
    starts_at: `${day}T00:00:00Z`,
    ends_at: null,
    all_day: true,
    venue_name: null,
    city: to,
    destination_city: to,
    line_id: 'l1',
    project,
    venue: null,
    ...over,
  } as unknown as DateEvent;
}

// A tour from Fri 6 to Tue 10 Nov: train to Girona, Girona Sat 7 and Sun 8, Lleida Mon 9, back Tue 10.
const tour = {
  performances: [gig('2026-11-07', 'Girona', { line_id: 'l1' }), gig('2026-11-08', 'Girona', { line_id: 'l1' }), gig('2026-11-09', 'Lleida', { line_id: 'l1' })],
  dates: [trip('2026-11-06', 'Girona'), trip('2026-11-10', 'Barcelona', { status: 'tentative' })],
};
const loose = gig('2026-11-16', 'Manresa');
const both = [gig('2026-11-19', 'Vic'), gig('2026-11-19', 'Vic', { project: other as never, start_at: '2026-11-19T10:00:00Z' })];

const absences = [
  absence('a1', '2026-11-16', '2026-11-18', 'Clara', { hit: true }),
  absence('a2', '2026-11-17', '2026-11-17', 'Iván', { tentative: true }),
  absence('a3', '2026-11-18', '2026-11-19', 'Noa'),
  absence('a4', '2026-11-20', '2026-11-20', 'Txell'),
];

function mount(over: Record<string, unknown> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  client.setQueryData(['workspaces'], { items: [{ id: 'w1', name: 'MüK Cia' }] });
  return render(MonthGrid, {
    props: {
      rows: monthSpanWeeks({ year: 2026, month: 11 }, { year: 2026, month: 11 }),
      shownMonth: { year: 2026, month: 11 },
      performances: [...tour.performances, loose, ...both],
      dates: tour.dates,
      tourLines: [WINTER],
      locale: 'es-ES',
      blackouts: [...absences, closure],
      closedWord: 'compañía cerrada',
      closedShortWord: 'cerrado',
      tourWord: 'gira',
      moreAbsentLabel: (n: number) => `+${n} más`,
      ...over,
    },
    context: new Map([['$$_queryClient', client]]),
  });
}

const texts = (root: HTMLElement, sel: string) =>
  [...root.querySelectorAll<HTMLElement>(sel)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
const col = (el: Element) => (el as HTMLElement).style.gridColumn.replace(/\s/g, '');
const weekOf = (root: HTMLElement, monday: string) => root.querySelector<HTMLElement>(`.cal__wk[data-mon="${monday}"]`)!;

describe('MonthGrid — el Mes en tira', () => {
  it('no ruled cells: the old chips, runs and day marks are gone', () => {
    const { container } = mount();
    expect(container.querySelector('.slip, .cal__run, .cal__mark, [data-testid="month-more"]')).toBeNull();
  });

  it('keeps the show name beside each hour, with the company in its title, even with one project', () => {
    const { container } = mount({ performances: tour.performances });
    const wk = weekOf(container, '2026-11-02');
    expect(texts(wk, '.cal__stop-city')).toEqual(['Girona', 'Girona']);
    expect(texts(wk, '.cal__stop-venue')).toEqual(['Teatre Girona', 'Teatre Girona']);
    expect(texts(wk, '.cal__company')).toEqual(['Gota', 'Gota']);
    expect(wk.querySelector('.cal__company')?.getAttribute('title')).toBe('Gota · MüK Cia');
    expect(texts(wk, '.cal__stop-head .cal__hh')).toEqual(['20h', '20h']);
    expect(wk.querySelectorAll('.cal__stop-head .mark')).toHaveLength(2);
  });

  it('keeps a tour continuous from Sunday into Monday, including destinations', () => {
    const { container } = mount();
    const first = weekOf(container, '2026-11-02').querySelector<HTMLElement>('[data-testid="month-tray"]')!;
    const next = weekOf(container, '2026-11-09').querySelector<HTMLElement>('[data-testid="month-tray"]')!;
    expect([col(first), first.classList.contains('cal__tray--cutr')]).toEqual(['5/span3', true]);
    expect([col(next), next.classList.contains('cal__tray--cutl')]).toEqual(['1/span2', true]);
    const legs = [...container.querySelectorAll<HTMLElement>('[data-testid="month-leg"]')];
    expect(legs.map((l) => [col(l.parentElement!), l.querySelector('.cal__leg-to')?.textContent])).toEqual([
      ['5/span1', 'Girona'], ['2/span1', 'Barcelona'],
    ]);
    expect(legs[0].querySelector('[data-icon="other"]')).not.toBeNull();
    expect(texts(container, '[data-testid="month-tray-word"]')).toEqual(['gira', 'gira']);
    expect(container.querySelectorAll('.cal__cut')).toHaveLength(2);
    expect(container.querySelector('.cal__continues')?.textContent).toContain('9');
  });

  it('abre el itinerario entero desde su continuación y lleva al día elegido', async () => {
    const proto = HTMLDialogElement.prototype;
    const modal = proto.showModal;
    proto.showModal = function () { this.open = true; };
    try {
      const onDayOpen = vi.fn();
      const { container } = mount({ onDayOpen });
      const next = weekOf(container, '2026-11-09').querySelector<HTMLButtonElement>('.cal__rail')!;
      expect(next.getAttribute('aria-haspopup')).toBe('dialog');
      await fireEvent.click(next);
      const review = container.querySelector('dialog[open]')!;
      expect(review.textContent).toContain(WINTER.name);
      const stops = review.querySelectorAll<HTMLButtonElement>('.review__day');
      expect(stops).toHaveLength(5);
      const destination = container.querySelector<HTMLElement>('.cal__num[data-day="2026-11-07"]')!;
      destination.scrollIntoView = vi.fn();
      await fireEvent.click(stops[1]);
      expect(destination.scrollIntoView).toHaveBeenCalled();
      expect(onDayOpen).toHaveBeenCalledWith('2026-11-07');
      expect(container.querySelector('dialog[open]')).toBeNull();
    } finally {
      proto.showModal = modal;
    }
  });

  it('keeps a trip and a rehearsal at a show stop without creating another show', () => {
    const show = gig('2026-11-12', 'Vic');
    const ride = trip('2026-11-12', 'Vic', { line_id: null, stages: [{ mode: 'van' }] as DateEvent['stages'] });
    const setup = { ...ride, id: 'setup', kind: 'rehearsal', stages: [], title: 'Muntatge', performance_id: show.id };
    const { container } = mount({ performances: [show], dates: [ride, setup], travelDays: true });
    expect(container.querySelectorAll('.cal__stop')).toHaveLength(1);
    expect(texts(container, '.cal__stop .cal__setup')).toEqual(['Muntatge']);
    expect(container.querySelector('.cal__grid--travel .cal__leg [data-icon="van"]')).not.toBeNull();
    expect(container.querySelector('.cal__leg .cal__trace')).not.toBeNull();
  });

  it('a tour that opens with a ficha says «gira» too, and its fichas stand in from the tray', () => {
    const AUTUMN: TourLine = { id: 'l2', name: 'Gira de otoño', projectId: 'p1' };
    const { container } = mount({
      performances: [gig('2026-12-02', 'Reus', { line_id: 'l2' }), gig('2026-12-03', 'Tarragona', { line_id: 'l2' })],
      dates: [],
      tourLines: [AUTUMN],
    });
    const wk = weekOf(container, '2026-11-30');
    expect(texts(wk, '[data-testid="month-tray-word"]')).toEqual(['gira']);
    const stops = [...wk.querySelectorAll<HTMLElement>('[data-testid="month-stop"]')];
    expect(stops.map((s) => s.parentElement!.classList.contains('cal__stack--tour'))).toEqual([true, true]);
    // The head row comes first: the fichas go on the lane's second row.
    expect(stops.map((s) => s.parentElement!.style.gridRow.trim())).toEqual(['2', '2']);
  });

  it('gives each option grain and a word, with or without a time', () => {
    const { container } = mount({
      performances: [
        gig('2026-11-12', 'Manresa', { status: 'hold_1' }),
        gig('2026-11-13', 'Vic', { status: 'hold_1', start_at: null }),
        gig('2026-11-13', 'Vic', { start_at: '2026-11-13T19:00:00Z' }),
      ],
      dates: [],
    });
    const options = [...container.querySelectorAll<HTMLElement>('.cal__stop--hold.grain')];
    expect(options).toHaveLength(2);
    expect(texts(options[0], '.cal__hh')).toEqual(['20h']);
    expect(texts(options[1], '.cal__hh')).toEqual([]);
    for (const card of options) {
      expect(card.querySelector('em')?.textContent).toBeTruthy();
      expect(card.textContent).not.toContain('?');
      expect(card.querySelector('.mark')).not.toBeNull();
    }
  });

  it('the option whose «decide by» passed holds the screen\'s one amber: the ring and «vence»', () => {
    // «Decide by» counts from today: the clock pinned before both gigs (the
    // test was written on 3-12; once they passed, nothing was due any more).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
    try {
      const { container } = mount({
        performances: [gig('2026-12-05', 'Manresa', { status: 'hold_1', hold_notice_days: 30 } as never), gig('2026-12-06', 'Vic', { status: 'hold_1', hold_notice_days: 1 } as never)],
        dates: [],
      });
      const due = [...container.querySelectorAll<HTMLElement>('[data-testid="month-due"]')];
      expect(due).toHaveLength(1);
      expect(due[0].closest('[data-testid="month-stop"]')?.textContent).toMatch(/Manresa/);
      expect(due[0].classList.contains('cal__due--urgent')).toBe(true);
      expect(due[0].querySelector('.missing-dot--urgent')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a loose trip says where it goes and whose it is; a meeting says what it is', () => {
    const { container } = mount({
      performances: [gig('2026-11-02', 'Reus')],
      dates: [
        trip('2026-11-12', 'Lisboa', { line_id: null }),
        { ...trip('2026-11-13', 'Barcelona', { line_id: null }), kind: 'meeting', title: 'Reunió de producció', all_day: false, starts_at: '2026-11-13T09:00:00Z' } as DateEvent,
      ],
      tourLines: [],
    });
    const leg = container.querySelector<HTMLElement>('[data-testid="month-leg"]')!;
    expect(leg.querySelector('.cal__leg-to')?.textContent).toMatch(/Lisboa/);
    const meeting = [...container.querySelectorAll<HTMLElement>('[data-testid="month-stop"]')].find((s) => s.dataset.first === '2026-11-13')!;
    expect(meeting.querySelector('.cal__stop-venue')?.textContent).toBe('Reunió de producció');
  });

  it('a loose date is a ficha with no tray; two shows in one city each get a header', () => {
    const { container } = mount();
    const wk = weekOf(container, '2026-11-16');
    expect(wk.querySelector('[data-testid="month-tray"]')).toBeNull();
    const stops = [...wk.querySelectorAll<HTMLElement>('[data-testid="month-stop"]')];
    expect(stops.map((s) => s.querySelector('.cal__stop-city')?.textContent)).toEqual(['Manresa', 'Vic', 'Vic']);
    expect(stops[1].querySelectorAll('.mark').length).toBe(1);
    expect(texts(stops[1].parentElement!, '.cal__hh')).toEqual(['11h', '20h']);
  });

  it('the company closure is hatched and named, always', () => {
    const { container } = mount();
    expect(texts(container, '[data-testid="month-bar-closed"] .cal__closed-w--l')).toEqual(['compañía cerrada']);
  });

  it('absences are off the sheet until «Quién falta» is on', () => {
    const { container } = mount();
    expect(container.querySelector('[data-testid="month-bar-absence"]')).toBeNull();
    expect(container.querySelector('[data-testid="month-bar-more"]')).toBeNull();
  });

  it('on: the face and the name, two a week then «+N más», a «?» when not sure, red when they had a show', () => {
    const { container } = mount({ showAbsences: true });
    const bars = [...container.querySelectorAll<HTMLElement>('[data-testid="month-bar-absence"]')];
    expect(bars.map((b) => b.textContent?.trim())).toEqual(['Clara', 'Iván?']);
    expect(bars.every((b) => b.querySelector('.avatar'))).toBe(true);
    expect(bars[0].classList.contains('cal__bar--hit')).toBe(true);
    expect(bars[1].classList.contains('cal__bar--tent')).toBe(true);
    expect(bars[1].querySelector('.guess')).not.toBeNull();
    const more = container.querySelector<HTMLElement>('[data-testid="month-bar-more"]')!;
    expect(more.textContent).toBe('+2 más');
    expect(more.title).toMatch(/Noa/);
    expect(more.title).toMatch(/Txell/);
  });

  it('the bars sit between the numbers and the lane', () => {
    const { container } = mount({ showAbsences: true });
    const wk = weekOf(container, '2026-11-16');
    const lane = wk.querySelector<HTMLElement>('.cal__lane')!;
    // Two absence rows (the «+N» packs beside Iván), then the lane.
    expect(lane.style.gridRow.replace(/\s/g, '')).toBe('4');
  });

  it('one warning above both cities, keeping the hours plain', () => {
    const clash = (severity: ClashVM['severity'], ids: string[]): ClashVM => ({
      severity,
      event_ids: ids,
      title: 'x',
      body: 'x',
      rows: [],
      who: 'Pau Serra',
    });
    const { container } = mount({
      performances: [loose, gig('2026-11-16', 'Vic', { id: 'second', project: other })],
      clashesByDay: new Map([
        ['2026-11-16', [clash('people', [loose.id, 'second'])]],
        // An option or a maybe is the decisions queue's, not this.
        ['2026-11-19', [clash('possible', [both[0].id])]],
      ]),
    });
    const said = [...container.querySelectorAll<HTMLElement>('[data-testid="month-clash"]')];
    expect(said).toHaveLength(1);
    expect(said[0].textContent).toContain('Pau Serra');
    expect(said[0].querySelector('[data-icon="clash"]')).toBeNull();
    const mark = container.querySelector<HTMLElement>('.cal__num[data-day="2026-11-16"] [data-testid="month-clash-mark"]');
    expect(mark?.querySelector('[data-icon="clash"]')).not.toBeNull();
    expect(said[0].parentElement!.firstElementChild).toBe(said[0]);
    expect(texts(said[0].parentElement!, '.cal__hh')).toEqual(['20h', '20h']);
    expect(container.querySelector('.cal__hh--clash')).toBeNull();
  });

  it('keeps the clash mark and message visible even when the day is picked', () => {
    const clash = (ids: string[]): ClashVM => ({
      severity: 'people',
      event_ids: ids,
      title: 'x',
      body: 'x',
      rows: [],
      who: 'Pau Serra',
    });
    const { container } = mount({
      performances: [loose, gig('2026-11-16', 'Vic', { id: 'second', project: other })],
      clashesByDay: new Map([['2026-11-16', [clash([loose.id, 'second'])]]]),
      pick: '2026-11-16',
      dayBody: dummyDayBody,
    });
    expect(container.querySelector('.cal__num[data-day="2026-11-16"] [data-testid="month-clash-mark"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="month-clash"]')?.textContent).toContain('Pau Serra');
  });
});
