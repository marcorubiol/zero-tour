import { expect, it } from 'vitest';
import { rosterLabels } from './performance-team';

it('shows roles for this performance, accounting for substitutions and people doing several jobs', () => {
  const absent = { id: 'a', full_name: 'Ada' };
  const substitute = { id: 'b', full_name: 'Bea' };
  const sound = { id: 'c', full_name: 'Cam' };
  const team = rosterLabels({
    performance: {
      id: 'show',
      workspace_id: 'workspace',
      project: { id: 'project' },
      cast_override: [{ person: substitute, role: 'Lead', replaces_person: absent }],
      crew_assignment: [
        { person: substitute, role: ' Lights ' },
        { person: sound, role: 'Sound' },
        { person: null, role: 'Backline' },
      ],
    },
    cast_members: [
      { person: absent, role: 'Lead' },
      { person: sound, role: 'Sound' },
    ],
  });
  expect(team.roles).toEqual(new Map([['b', 'Lead · Lights'], ['c', 'Sound']]));
  expect(team.names.get('b')).toBe('Bea');
});
