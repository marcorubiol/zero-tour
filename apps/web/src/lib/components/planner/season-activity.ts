import { dateStatusFamily } from '$lib/date';
import { perfDayKey, perfWorkspaceId, type ProjectLite } from '$lib/month-events';
import { performanceStatusFamily } from '$lib/performance';
import { addDaysIso, dayKeyInTz } from '$lib/planner';
import type { BuildSeasonRowsInput, SeasonRowsModel } from '$lib/season-rows';

type Mark = { project: ProjectLite | null; option: boolean };

/** The census groups by company. Keep the projects on each day for the
 * drawing, including two different shows or an option alongside a booking. */
export function seasonActivity(
  model: SeasonRowsModel,
  { performances, dates, viewerTz, calm }: Pick<BuildSeasonRowsInput, 'performances' | 'dates' | 'viewerTz' | 'calm'>,
) {
  const projects = new Map<string, ProjectLite>();
  const days = new Map<string, Mark[]>();
  const companies = new Set(model.companies.map((c) => c.id));
  function mark(iso: string, project: ProjectLite | null, option: boolean) {
    if (iso < model.start || iso > model.end) return;
    if (project) projects.set(project.id, project);
    const marks = days.get(iso) ?? [];
    if (!marks.some((m) => m.project?.id === project?.id && m.option === option)) {
      marks.push({ project, option });
      days.set(iso, marks);
    }
  }
  for (const p of performances) {
    const family = performanceStatusFamily(p.status);
    if (!companies.has(perfWorkspaceId(p) ?? '') || family === 'released' || (calm && family !== 'confirmed')) continue;
    mark(perfDayKey(p), p.project, family !== 'confirmed');
  }
  for (const d of dates) {
    const family = dateStatusFamily(d.status);
    if (!companies.has(d.project?.workspace_id ?? '') || family === 'released' || (calm && family !== 'confirmed')) continue;
    // Same viewer-day boundaries and span cap as buildSeasonRows, including trips.
    const day = (at: string) => d.all_day ? at.slice(0, 10) : dayKeyInTz(at, viewerTz);
    const from = day(d.starts_at);
    const end = d.ends_at ? day(d.ends_at) : from;
    let iso = from < model.start ? model.start : from;
    for (let n = 0; iso <= end && iso <= model.end && n < 62; n++, iso = addDaysIso(iso, 1)) {
      mark(iso, d.project, family !== 'confirmed');
    }
  }
  return { projects: [...projects.values()], days };
}
