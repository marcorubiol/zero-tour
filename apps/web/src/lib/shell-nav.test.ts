import { describe, expect, test } from 'vitest';
import {
  activeIn,
  isGuestBar,
  isOfficeRoom,
  phoneTabs,
  railBranch,
  railHere,
  railProjects,
  railSections,
  sectionLens,
  sectionOf,
  type NavAccess,
} from './shell-nav';
import type { NavLine, NavProject } from './nav';

const ALL: NavAccess = { planner: true, conversations: true, books: true, convRead: true, moneyRead: true };
const GUEST: NavAccess = { ...ALL, convRead: false, moneyRead: false };
const q = (s = '') => new URLSearchParams(s);
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe('the rail (desktop)', () => {
  test('lists the six sections for a producer', () => {
    expect(ids(railSections(ALL))).toEqual(['today', 'planner', 'projects', 'team', 'conversations', 'books']);
  });
  test('Equipo goes to the team threads', () => {
    expect(railSections(ALL).find((i) => i.id === 'team')?.href).toBe('/app/conversations?etiqueta=team');
  });
  test('Cuentas keeps its room while money access is unknown, and leaves on a «no»', () => {
    expect(railSections({ ...ALL, moneyRead: undefined }).find((i) => i.id === 'books')).toEqual({
      id: 'books',
      href: '/app/books',
      reserved: true,
    });
    expect(ids(railSections({ ...ALL, moneyRead: false }))).not.toContain('books');
  });
  test('Conversaciones only with read access; Equipo stays', () => {
    const r = ids(railSections({ ...ALL, convRead: false }));
    expect(r).not.toContain('conversations');
    expect(r).toContain('team');
  });
  test('a lens off is gone', () => {
    expect(ids(railSections({ ...ALL, planner: false, books: false, conversations: false }))).toEqual(['today', 'projects']);
  });
});

describe('the bar (phone)', () => {
  test('a producer: Hoy · Planificador · Proyectos · Oficina', () => {
    expect(ids(phoneTabs(ALL))).toEqual(['today', 'planner', 'projects', 'office']);
  });
  test('money alone or sales alone is still production', () => {
    expect(ids(phoneTabs({ ...ALL, moneyRead: false }))).toEqual(['today', 'planner', 'projects', 'office']);
    expect(ids(phoneTabs({ ...ALL, convRead: false }))).toEqual(['today', 'planner', 'projects', 'office']);
  });
  test('a guest: Hoy · Planificador · Equipo', () => {
    expect(isGuestBar(GUEST)).toBe(true);
    expect(ids(phoneTabs(GUEST))).toEqual(['today', 'planner', 'team']);
  });
  test('while access is unknown, the producer bar (never a jump to the guest one)', () => {
    expect(isGuestBar({ convRead: undefined, moneyRead: false })).toBe(false);
    expect(isGuestBar({ convRead: false, moneyRead: undefined })).toBe(false);
    expect(ids(phoneTabs({ ...ALL, convRead: undefined, moneyRead: undefined }))).toEqual(['today', 'planner', 'projects', 'office']);
  });
});

describe('what a list marks', () => {
  const rail = railSections(ALL);
  const bar = phoneTabs(ALL);
  const guest = phoneTabs(GUEST);

  test('the address of a section', () => {
    expect(sectionOf('/app/today', q())).toBe('today');
    expect(sectionOf('/app/planner/', q('view=agenda'))).toBe('planner');
    expect(sectionOf('/app/conversations', q('etiqueta=team'))).toBe('team');
    expect(sectionOf('/app/conversations', q('etiqueta=sales'))).toBe('conversations');
    expect(sectionOf('/app/muk-cia/project/mamemi', q())).toBeNull();
  });
  test('Equipo and Conversaciones are told apart in the rail', () => {
    expect(activeIn(rail, '/app/conversations', q('etiqueta=team'))).toBe('team');
    expect(activeIn(rail, '/app/conversations', q())).toBe('conversations');
    expect(activeIn(rail, '/app/conversations', q('view=envios'))).toBe('conversations');
  });
  test('a rail without Conversaciones marks Equipo there', () => {
    expect(activeIn(railSections({ ...ALL, convRead: false }), '/app/conversations', q())).toBe('team');
  });
  test('on a phone, Oficina is marked on its rooms', () => {
    for (const path of ['/app/office', '/app/conversations', '/app/books', '/app/notes']) {
      expect(activeIn(bar, path, q()), path).toBe('office');
    }
    expect(activeIn(bar, '/app/conversations', q('etiqueta=team'))).toBe('office');
    expect(activeIn(bar, '/app/projects', q())).toBe('projects');
  });
  test('a guest marks Equipo on the conversations', () => {
    expect(activeIn(guest, '/app/conversations', q('etiqueta=team'))).toBe('team');
    expect(activeIn(guest, '/app/conversations', q())).toBe('team');
  });
  test('off a section, nothing is marked', () => {
    expect(activeIn(rail, '/app/muk-cia/settings', q())).toBeNull();
    expect(activeIn(bar, '/app/muk-cia/performance/x', q())).toBeNull();
    expect(activeIn(rail, '/app/office', q())).toBeNull();
  });
  test('Office rooms', () => {
    expect(isOfficeRoom('/app/books', q())).toBe(true);
    expect(isOfficeRoom('/app/office', q())).toBe(false);
    expect(isOfficeRoom('/app/planner', q())).toBe(false);
  });
  test('the lens a section refreshes', () => {
    expect(sectionLens('today')).toBe('desk');
    expect(sectionLens('team')).toBe('conversations');
    expect(sectionLens('projects')).toBeNull();
    expect(sectionLens('office')).toBeNull();
  });
});

describe('the rail’s active shows', () => {
  const p = (id: string, ws: string, status: NavProject['status'] = 'active'): NavProject => ({
    id,
    slug: id,
    name: id,
    status,
    workspaceId: ws,
    workspaceSlug: ws,
    workspaceName: ws,
    accent: 'var(--accent-1)',
  });
  const all = [p('a', 'w1'), p('b', 'w1'), p('c', 'w2'), p('d', 'w2', 'archived')];
  const empty = { isEmpty: true, workspaceIds: [], projectIds: [] };

  test('nothing pinned: the spaces on screen, no archived show', () => {
    expect(railProjects(all, empty, new Set(['w1', 'w2'])).shown.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(railProjects(all, empty, new Set(['w2'])).shown.map((x) => x.id)).toEqual(['c']);
  });
  test('a pinned space or show narrows it', () => {
    expect(railProjects(all, { isEmpty: false, workspaceIds: ['w1'], projectIds: [] }, new Set()).shown.map((x) => x.id)).toEqual(['a', 'b']);
    expect(railProjects(all, { isEmpty: false, workspaceIds: [], projectIds: ['c'] }, new Set()).shown.map((x) => x.id)).toEqual(['c']);
  });
  test('at most eight, and says there are more', () => {
    const many = Array.from({ length: 10 }, (_, i) => p(`p${i}`, 'w1'));
    const r = railProjects(many, empty, new Set(['w1']));
    expect(r.shown).toHaveLength(8);
    expect(r.more).toBe(true);
  });
});

describe('the rail’s open branch (ADR-349 § 3)', () => {
  const p = (id: string, ws = 'muk-cia'): NavProject => ({
    id,
    slug: id,
    name: id,
    status: 'active',
    workspaceId: ws,
    workspaceSlug: ws,
    workspaceName: ws,
    accent: 'var(--accent-1)',
  });
  const l = (id: string, projectId: string, ws = 'muk-cia'): NavLine => ({
    id,
    slug: id,
    name: id.toUpperCase(),
    kind: 'tour',
    projectId,
    projectSlug: projectId,
    projectName: projectId,
    workspaceId: ws,
    workspaceSlug: ws,
    accent: 'var(--accent-1)',
  });
  // The same slug in another space is another show (ADR-024).
  const shown = [p('mamemi'), p('ocells'), { ...p('mamemi', 'altra'), id: 'mamemi-altra' }];
  const lines = [l('gira', 'mamemi'), l('escoles', 'mamemi'), l('vella', 'mamemi'), l('tardor', 'ocells')];
  const open = new Set(['gira', 'escoles', 'tardor']);
  const perf = {
    city: 'Girona',
    venue_name: 'Teatre Municipal',
    project: { id: 'mamemi' },
    line: { id: 'gira', slug: 'gira', name: 'GIRA' },
  };

  test('reads the address: a show, a line of it, a performance; nothing off the tree', () => {
    expect(railHere('/app/muk-cia/project/mamemi/')).toEqual({ kind: 'project', workspaceSlug: 'muk-cia', projectSlug: 'mamemi' });
    expect(railHere('/app/muk-cia/project/mamemi/line/gira')).toEqual({
      kind: 'line',
      workspaceSlug: 'muk-cia',
      projectSlug: 'mamemi',
      lineSlug: 'gira',
    });
    expect(railHere('/app/muk-cia/performance/girona-2026-11-14')).toEqual({
      kind: 'performance',
      workspaceSlug: 'muk-cia',
      performanceSlug: 'girona-2026-11-14',
    });
    expect(railHere('/app/muk-cia/project/gira%20d%27estiu')).toMatchObject({ projectSlug: 'gira d\'estiu' });
    for (const path of ['/app/today', '/app/projects', '/app/muk-cia/settings', '/app/muk-cia/performance/x/roadsheet', '/app/muk-cia/person/y']) {
      expect(railHere(path), path).toBeNull();
    }
  });

  test('on a show: its open lines under it, and the show is the page', () => {
    const b = railBranch(railHere('/app/muk-cia/project/mamemi'), shown, lines, { openLineIds: open });
    expect(b).toMatchObject({ projectId: 'mamemi', here: true, moreHref: null, performance: null });
    expect(b?.lines).toEqual([
      { id: 'gira', name: 'GIRA', href: '/app/muk-cia/project/mamemi/line/gira', here: false, performance: null },
      { id: 'escoles', name: 'ESCOLES', href: '/app/muk-cia/project/mamemi/line/escoles', here: false, performance: null },
    ]);
  });

  test('a show without lines opens to nothing, and still is the one on screen', () => {
    const b = railBranch(railHere('/app/muk-cia/project/ocells'), shown, [], { openLineIds: open });
    expect(b).toMatchObject({ projectId: 'ocells', here: true, lines: [], moreHref: null });
  });

  test('at most six lines, and the way to the rest', () => {
    const many = Array.from({ length: 8 }, (_, i) => l(`l${i}`, 'mamemi'));
    const b = railBranch(railHere('/app/muk-cia/project/mamemi'), shown, many);
    expect(b?.lines.map((x) => x.id)).toEqual(['l0', 'l1', 'l2', 'l3', 'l4', 'l5']);
    expect(b?.moreHref).toBe('/app/muk-cia/project/mamemi?tab=lineas');
  });

  test('on a line: the show open, that line marked, the show no longer the page', () => {
    const b = railBranch(railHere('/app/muk-cia/project/mamemi/line/escoles'), shown, lines, { openLineIds: open });
    expect(b?.here).toBe(false);
    expect(b?.lines.map((x) => [x.id, x.here])).toEqual([
      ['gira', false],
      ['escoles', true],
    ]);
  });

  test('the line you are in is listed even closed or past the cut', () => {
    const closed = railBranch(railHere('/app/muk-cia/project/mamemi/line/vella'), shown, lines, { openLineIds: open });
    expect(closed?.lines.map((x) => [x.id, x.here])).toEqual([
      ['gira', false],
      ['escoles', false],
      ['vella', true],
    ]);
    expect(closed?.moreHref).toBeNull();

    const many = Array.from({ length: 8 }, (_, i) => l(`l${i}`, 'mamemi'));
    const past = railBranch(railHere('/app/muk-cia/project/mamemi/line/l7'), shown, many);
    expect(past?.lines.map((x) => x.id)).toEqual(['l0', 'l1', 'l2', 'l3', 'l4', 'l7']);
    expect(past?.lines.at(-1)?.here).toBe(true);
    expect(past?.moreHref).toBe('/app/muk-cia/project/mamemi?tab=lineas');
  });

  test('on a performance: Project › Line › it, by its city and its venue', () => {
    const b = railBranch(railHere('/app/muk-cia/performance/girona-2026-11-14'), shown, lines, { openLineIds: open, performance: perf });
    expect(b).toMatchObject({ projectId: 'mamemi', here: false, performance: null });
    expect(b?.lines.map((x) => [x.id, x.here, x.performance])).toEqual([
      ['gira', false, { href: '/app/muk-cia/performance/girona-2026-11-14', label: 'Girona', detail: 'Teatre Municipal' }],
      ['escoles', false, null],
    ]);
  });

  test('a performance of no line hangs from the show', () => {
    const b = railBranch(railHere('/app/muk-cia/performance/x'), shown, lines, {
      openLineIds: open,
      performance: { city: ' ', venue: { name: 'La Sala' }, project: { id: 'mamemi' }, line: null },
    });
    expect(b?.performance).toEqual({ href: '/app/muk-cia/performance/x', label: 'La Sala', detail: null });
    expect(b?.lines.every((x) => x.performance === null && !x.here)).toBe(true);
  });

  test('a performance names its line before the lines’ list has come', () => {
    const b = railBranch(railHere('/app/muk-cia/performance/x'), shown, [], { performance: perf });
    expect(b?.lines).toEqual([
      {
        id: 'gira',
        name: 'GIRA',
        href: '/app/muk-cia/project/mamemi/line/gira',
        here: false,
        performance: { href: '/app/muk-cia/performance/x', label: 'Girona', detail: 'Teatre Municipal' },
      },
    ]);
  });

  test('a performance whose page has not answered, or of no show: nothing opens', () => {
    const here = railHere('/app/muk-cia/performance/x');
    expect(railBranch(here, shown, lines, { openLineIds: open })).toBeNull();
    expect(railBranch(here, shown, lines, { performance: { city: 'Girona', project: null, line: null } })).toBeNull();
  });

  test('one branch at most: every other show of the rail stays closed', () => {
    const b = railBranch(railHere('/app/muk-cia/project/mamemi'), shown, lines, { openLineIds: open });
    const opened = shown.filter((s) => s.id === b?.projectId && s.workspaceSlug === 'muk-cia');
    expect(opened).toHaveLength(1);
    // The other show's line is not drawn, nor the same slug in another space.
    expect(b?.lines.map((x) => x.id)).not.toContain('tardor');
    expect(railBranch(railHere('/app/altra/project/mamemi'), shown, lines, { openLineIds: open })?.lines).toEqual([]);
  });

  test('off the tree, or on a show the rail does not list: every show closed', () => {
    expect(railBranch(railHere('/app/planner'), shown, lines)).toBeNull();
    expect(railBranch(railHere('/app/muk-cia/project/arxivat'), shown, lines)).toBeNull();
    expect(railBranch(railHere('/app/muk-cia/performance/x'), [p('ocells')], lines, { performance: perf })).toBeNull();
  });
});
