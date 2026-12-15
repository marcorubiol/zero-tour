/**
 * The promoter of a gig (236, ADR-349 block 7): who contracts it when it is
 * not the venue. Its name and public contact are the team's (the road sheet);
 * the deal and every figure stay behind `read:money`.
 */

export interface PerformancePromoter {
  organization_id: string;
  name: string;
  city: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
}

/** The contact line under the name: what the team can call or write, in order. */
export function promoterContact(p: Pick<PerformancePromoter, 'email' | 'phone' | 'city'>): string[] {
  return [p.phone, p.email, p.city].map((x) => (x ?? '').trim()).filter((x) => x !== '');
}

export const promoterQueryKey = (performanceId: string) => ['performance-promoter', performanceId] as const;
