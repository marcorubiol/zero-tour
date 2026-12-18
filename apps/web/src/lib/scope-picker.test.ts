import { describe, expect, it } from 'vitest';
import { projectIconFor } from './project-icon';
import type { NavLine, NavProject, NavWorkspace } from './nav';
import { companySpaces, defaultCreateSpace, filterPickerGroups, pickPins, pickedRow, pickerGroups, pickerRows, pickerTrigger, pinIsLit, toggleScopePin } from './scope-picker';

const ws = (id: string, name: string, kind: 'personal' | 'team' = 'personal', my_role: NavWorkspace['my_role'] = 'owner'): NavWorkspace => ({
  id,
  slug: id,
  name,
  kind,
  my_role,
});
const proj = (id: string, name: string, workspaceId: string): NavProject => ({
  id,
  slug: id,
  name,
  status: 'active',
  workspaceId,
  workspaceSlug: workspaceId,
  workspaceName: '',
  accent: `var(--accent-${id})`,
});
const line = (id: string, name: string, projectId: string, workspaceId: string, kind = 'tour'): NavLine => ({
  id,
  slug: id,
  name,
  kind,
  projectId,
  projectSlug: projectId,
  projectName: '',
  workspaceId,
  workspaceSlug: workspaceId,
  accent: 'var(--accent-x)',
});

const me = ws('me', 'Marco Rubiol');
const cia = ws('cia', 'Cia Demo');
const vr = { ...proj('vr', 'Vol Ras', 'cia'), mark: { accent: 'var(--accent-7)', initials: 'VR' } };
const fp = proj('fp', 'Fil de Pluja', 'cia');
const gira = line('gira', "Gira d'hivern 2026", 'vr', 'cia');
const season = line('t27', 'Temporada 2027', 'vr', 'cia', 'season');

describe('companySpaces', () => {
  it('a space with shows is a company even when the signup wrote it personal', () => {
    expect(companySpaces([me, cia], [vr]).map((w) => w.id)).toEqual(['cia']);
  });
  it('a space you are a member of is a company even with no show in sight (Neon B4)', () => {
    expect(companySpaces([ws('own', 'Anouk'), ws('cia', 'Cia Demo', 'personal', 'member')], []).map((w) => w.id)).toEqual(['cia']);
  });
  it('a team space is a company without shows', () => {
    expect(companySpaces([ws('t', 'T', 'team')], []).map((w) => w.id)).toEqual(['t']);
  });
  it('a personal space with solo shows stays separated under its own row alongside a collective team (ADR-351 P4)', () => {
    const collective = ws('col', 'Colectiva', 'team', 'owner');
    const solo = proj('solo', 'Solo Show', 'me');
    const rows = pickerRows([me, collective], [solo], []);
    expect(rows.filter((r) => r.kind === 'space').map((r) => r.label)).toEqual(['marco rubiol', 'colectiva']);
    expect(rows.find((r) => r.kind === 'project' && r.label === 'Solo Show')?.spaceId).toBe('me');
  });
});

describe('pickerRows', () => {
  it.each([null, 'note'])('uses the rail icon in the menu and trigger (stored icon %s)', (icon) => {
    const project = { ...vr, slug: 'vol-ras', mark: { ...vr.mark, icon } };
    const row = pickerRows([cia], [project], [])[1];
    const trigger = pickerTrigger(row.pins, [cia], [project], [], '');
    for (const mark of [row.mark!, trigger.marks[0]]) {
      expect(mark.slug).toBe(project.slug);
      expect(projectIconFor(mark.icon, mark.slug ?? mark.name)).toBe(projectIconFor(project.mark.icon, project.slug ?? project.name));
    }
  });
  it('one company: Todo, its shows with their tours, then Personal', () => {
    const rows = pickerRows([me, cia], [vr, fp], [gira, season]);
    expect(rows.map((r) => [r.kind, r.label, r.level])).toEqual([
      ['all', '', 0],
      ['project', 'Vol Ras', 1],
      ['line', "Gira d'hivern 2026", 2],
      ['project', 'Fil de Pluja', 1],
      ['personal', '', 0],
    ]);
    expect(rows[1].pins).toEqual(['p:vr']);
    expect(rows[4].pins).toEqual(['s:me']);
  });
  it('several companies each get their own row, by name in lowercase', () => {
    const other = ws('o', 'Other Co', 'team');
    const rows = pickerRows([cia, other], [vr], []);
    expect(rows.filter((r) => r.kind === 'space').map((r) => r.label)).toEqual(['cia demo', 'other co']);
  });
  it('only your own space says Personal; another space without shows says its name', () => {
    const guest = ws('g', 'Repro', 'personal', 'owner');
    const rows = pickerRows([me, guest, cia], [vr], []);
    expect(rows.filter((r) => r.kind === 'personal').map((r) => r.label)).toEqual(['', 'repro']);
  });
});

describe('pickerTrigger', () => {
  const W = [me, cia];
  const P = [vr, fp];
  const L = [gira];
  const words = { marks: [], rest: 0, words: true };
  it('nothing narrowed: the company and Todo', () => {
    expect(pickerTrigger([], W, P, L, '')).toEqual({ company: 'cia demo', what: '', all: true, ...words });
  });
  it('the company pinned reads as Todo too', () => {
    expect(pickerTrigger(['s:cia'], W, P, L, '')).toEqual({ company: 'cia demo', what: '', all: true, ...words });
  });
  it('a show: its company and its name, said by its cell alone', () => {
    expect(pickerTrigger(['p:vr'], W, P, L, '')).toEqual({
      company: 'cia demo',
      what: 'Vol Ras',
      all: false,
      marks: [{ accent: 'var(--accent-7)', initials: 'VR', slug: 'vr', name: 'Vol Ras' }],
      rest: 0,
      words: false,
    });
  });
  it('a show without a mark of its own: the faint cell and letters from its name', () => {
    expect(pickerTrigger(['p:fp'], W, P, L, '').marks).toEqual([{ accent: 'var(--text-faint)', initials: 'FDP', slug: 'fp', name: 'Fil de Pluja' }]);
  });
  it('a tour: its show cell and its own name in words', () => {
    expect(pickerTrigger(['l:gira'], W, P, L, '')).toEqual({
      company: 'cia demo',
      what: "Gira d'hivern 2026",
      all: false,
      marks: [{ accent: 'var(--accent-7)', initials: 'VR', slug: 'vr', name: 'Vol Ras' }],
      rest: 0,
      words: true,
    });
  });
  it('your personal space: no company, the word', () => {
    expect(pickerTrigger(['s:me'], W, P, L, '')).toEqual({ company: null, what: '', all: false, ...words });
  });
  it('two shows from the palette: both cells, no words', () => {
    const head = pickerTrigger(['p:vr', 'p:fp'], W, P, L, 'Vol Ras +1');
    expect(head).toMatchObject({ company: 'cia demo', what: 'Vol Ras +1', rest: 0, words: false });
    expect(head.marks.map((m) => m.initials)).toEqual(['VR', 'FDP']);
  });
  it('three shows or more: the first two cells and «+N»', () => {
    const nu = proj('nu', 'Nus', 'cia');
    const head = pickerTrigger(['p:vr', 'p:fp', 'p:nu'], W, [vr, fp, nu], L, 'Vol Ras +2');
    expect(head.marks).toHaveLength(2);
    expect(head).toMatchObject({ rest: 1, words: false });
  });
  it('a person, or shows with something else: the words, with the company when all of it is one', () => {
    expect(pickerTrigger(['pe:x'], W, P, L, 'Pau Serra')).toEqual({ company: 'cia demo', what: 'Pau Serra', all: false, ...words });
    expect(pickerTrigger(['p:vr', 'pe:x'], W, P, L, 'Vol Ras +1')).toMatchObject({ company: 'cia demo', marks: [], words: true });
  });
  it('a show the nav does not hold: words, never an empty chip', () => {
    expect(pickerTrigger(['p:gone', 'p:vr'], W, P, L, 'Vol Ras +1')).toMatchObject({ marks: [], words: true });
  });
  it('a combination has no row', () => {
    expect(pickedRow(pickerRows(W, P, L), ['p:vr', 'p:fp'], W, P)).toBeNull();
  });
});

describe('defaultCreateSpace', () => {
  it('the one space in view', () => {
    expect(defaultCreateSpace(['me'], [me, cia], [vr])).toBe('me');
  });
  it('else the company, not the empty personal space listed first', () => {
    expect(defaultCreateSpace(['me', 'cia'], [me, cia], [vr])).toBe('cia');
  });
  it('without a company, the first space', () => {
    expect(defaultCreateSpace([], [me], [])).toBe('me');
  });
});

describe('pickPins (review B1)', () => {
  const W = [me, cia];
  const P = [vr, fp];
  const rows = pickerRows(W, P, []);
  const all = rows.find((r) => r.kind === 'all')!;
  const vrRow = rows.find((r) => r.key === 'p:vr')!;
  it('«Todo» clears the company pin that reads as «Todo»', () => {
    const pins = ['s:cia'];
    expect(pickedRow(rows, pins, W, P)?.kind).toBe('all');
    expect(pickPins(all, pickedRow(rows, pins, W, P), pins)).toEqual([]);
  });
  it('«Todo» with nothing pinned changes nothing', () => {
    expect(pickPins(all, all, [])).toBeNull();
  });
  it('a show already chosen changes nothing; another one writes its pin', () => {
    expect(pickPins(vrRow, vrRow, ['p:vr'])).toBeNull();
    expect(pickPins(vrRow, all, [])).toEqual(['p:vr']);
  });
});

describe('unified ScopePicker helpers (pickerGroups, filterPickerGroups, toggleScopePin)', () => {
  const e28 = ws('e28', 'Eléctrico 28', 'team');
  const muk = ws('muk', 'Mük Cia', 'team');
  const kom = proj('kom', 'Komunumo', 'e28');
  const place = proj('place', 'The Place', 'e28');
  const mam = proj('mam', 'MaMeMi', 'muk');
  const g26 = line('g26', 'Gira 2026-27', 'mam', 'muk');
  const W = [me, muk, e28];
  const P = [mam, kom, place];
  const L = [g26];

  it('groups companies first with nested shows & tour lines, then personal spaces', () => {
    const groups = pickerGroups(W, P, L);
    expect(groups.map((g) => [g.kind, g.label, g.isOwnPersonal])).toEqual([
      ['space', 'mük cia', false],
      ['space', 'eléctrico 28', false],
      ['personal', '', true],
    ]);
    expect(groups[0].shows[0].lines.map((l) => l.label)).toEqual(['Gira 2026-27']);
    expect(groups[1].shows.map((s) => s.label)).toEqual(['Komunumo', 'The Place']);
  });

  it('filters accent-insensitively across companies, shows, lines and personal', () => {
    const groups = pickerGroups(W, P, L);
    expect(filterPickerGroups(groups, 'electrico', 'Personal').map((g) => g.slug)).toEqual(['e28']);
    expect(filterPickerGroups(groups, 'muk', 'Personal').map((g) => g.slug)).toEqual(['muk']);
    const byLine = filterPickerGroups(groups, '2026-27', 'Personal');
    expect(byLine).toHaveLength(1);
    expect(byLine[0].shows[0].lines.map((l) => l.id)).toEqual(['g26']);
    expect(filterPickerGroups(groups, 'place', 'Personal')[0].shows.map((s) => s.id)).toEqual(['place']);
    expect(filterPickerGroups(groups, 'pers', 'Personal').map((g) => g.slug)).toEqual(['me']);
  });

  it('toggles pins cleanly: adds, removes, collapses child pins under space, expands space when removing one show', () => {
    expect(toggleScopePin(['p:kom'], 'p:mam', W, P, L)).toEqual(['p:kom', 'p:mam']);
    expect(toggleScopePin(['p:kom', 'p:mam'], 'p:kom', W, P, L)).toEqual(['p:mam']);
    // Adding company collapses its child project pin
    expect(toggleScopePin(['p:kom', 'p:mam'], 's:e28', W, P, L)).toEqual(['p:mam', 's:e28']);
    // Removing a show lit via its parent company expands to sibling shows
    expect(pinIsLit(['s:e28'], 'p:kom', W, P, L)).toBe(true);
    expect(toggleScopePin(['s:e28'], 'p:kom', W, P, L)).toEqual(['p:place']);
    // People toggle orthogonally
    expect(toggleScopePin(['p:kom'], 'pe:pau', W, P, L)).toEqual(['p:kom', 'pe:pau']);
    expect(toggleScopePin(['p:kom', 'pe:pau'], 'pe:pau', W, P, L)).toEqual(['p:kom']);
  });
});
