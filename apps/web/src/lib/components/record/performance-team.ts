import type { Commitment } from '$lib/people';

type Assignment = { person: { id: string; full_name: string } | null; role: string };

/** Minimal projection shared by Info and the full record. */
export interface TeamBundle {
  performance: {
    id: string;
    workspace_id: string;
    project: { id: string } | null;
    commitments?: Commitment[];
    cast_override: (Assignment & { replaces_person: { id: string } | null })[];
    crew_assignment: Assignment[];
  };
  cast_members: Assignment[];
}

export function rosterLabels(bundle: TeamBundle) {
  const perf = bundle.performance;
  const names = new Map<string, string>();
  for (const { person } of [...bundle.cast_members, ...perf.cast_override, ...perf.crew_assignment]) {
    if (person) names.set(person.id, person.full_name);
  }
  const map = new Map<string, string[]>();
  const add = (pid: string, role: string | null | undefined) => {
    const r = role?.trim();
    if (!r) return;
    const list = map.get(pid) ?? [];
    if (!list.includes(r)) list.push(r);
    map.set(pid, list);
  };
  const replaced = new Set(
    perf.cast_override.flatMap((o) => (o.replaces_person ? [o.replaces_person.id] : [])),
  );
  for (const m of bundle.cast_members) if (m.person && !replaced.has(m.person.id)) add(m.person.id, m.role);
  for (const o of perf.cast_override) if (o.person) add(o.person.id, o.role);
  for (const c of perf.crew_assignment) if (c.person) add(c.person.id, c.role);
  return { names, roles: new Map([...map].map(([id, jobs]) => [id, jobs.join(' · ')])) };
}
