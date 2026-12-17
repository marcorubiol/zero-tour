import { session } from './session.svelte';
import type { PlanTour, TourRule } from './tour-strip';

function read(key: string): TourRule[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter(r => r && typeof r.key === 'string' &&
      typeof r.first === 'string' && typeof r.last === 'string' &&
      (r.action === 'confirm' || r.action === 'separate')) : [];
  } catch {
    return [];
  }
}

/** Personal display choices. Never edit a booking or the company's tour line. */
class TourPreferences {
  private key = $derived(session.user?.sub ? 'zerotour.tours.' + session.user.sub : null);
  private saved = $derived(this.key ? read(this.key) : []);
  private current = $state.raw<{key: string | null; rules: TourRule[]} | null>(null);

  get rules() {
    return this.current?.key === this.key ? this.current.rules : this.saved;
  }

  private write(rules: TourRule[]) {
    this.current = {key: this.key, rules};
    if (!this.key) return;
    try {
      if (rules.length) localStorage.setItem(this.key, JSON.stringify(rules));
      else localStorage.removeItem(this.key);
    } catch { /* The choices still work for this session. */ }
  }

  confirm({key, first, last}: PlanTour) {
    this.write([...this.rules.filter(r => !(r.key === key && r.first === first && r.last === last && r.action === 'confirm')),
      { key, first, last, action: 'confirm' }]);
  }

  separate({key, projectId, first, last}: PlanTour, after?: string) {
    // Otherwise an abandoned line could immediately regroup as a project.
    const keys = new Set([key]);
    if (projectId) keys.add('project:' + projectId);
    const keep = this.rules.filter(r => !(keys.has(r.key) && r.first === first && r.last === last));
    this.write([...keep, ...Array.from(keys, k => ({ key: k, first, last, after, action: 'separate' as const }))]);
  }

  reset() {
    this.write([]);
  }
}

export const tourPreferences = new TourPreferences();
