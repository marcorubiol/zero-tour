/**
 * «Sin colocar» (163 fase 3): the private notes saved without a day. The same
 * key and shape Hoy reads (`/app/today`), so the rail's count, Office's card
 * and the Apuntes page share one cache with it (ADR-349 § 1).
 */
import { fetchJSON } from './api';
import type { UnplacedNote } from '$lib/components/desk/DeskUnplaced.svelte';

export const UNPLACED_NOTES_KEY = ['notes', 'unplaced'] as const;

export function unplacedNotesQueryOptions(enabled = true) {
  return {
    queryKey: UNPLACED_NOTES_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: UnplacedNote[] }>('/api/notes?unplaced=1', signal).catch(() => ({ items: [] as UnplacedNote[] })),
  };
}
