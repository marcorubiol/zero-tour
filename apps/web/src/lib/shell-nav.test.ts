import { describe, expect, test } from 'vitest';
import {
  activeIn,
  isGuestBar,
  isOfficeRoom,
  phoneTabs,
  railProjects,
  railSections,
  sectionLens,
  sectionOf,
  type NavAccess,
} from './shell-nav';
import type { NavProject } from './nav';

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
