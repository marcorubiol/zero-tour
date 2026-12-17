import { SvelteMap } from 'svelte/reactivity';
import { SHOW_MOTIFS, type ShowMotifKind } from './show-motif';

// Private to this browser. Only the artwork choice is local. The colour and
// the identity of the show still come from the project, for everyone.
const choices = new SvelteMap<string, ShowMotifKind | null>();
const key = (id: string) => 'zerotour.cover.' + id;

export function coverChoice(id: string): ShowMotifKind | null {
  if (choices.has(id)) return choices.get(id) ?? null;
  try {
    const saved = localStorage.getItem(key(id));
    return SHOW_MOTIFS.find((kind) => kind === saved) ?? null;
  } catch {
    return null;
  }
}

export function saveCoverChoice(id: string, kind: ShowMotifKind | null): boolean {
  try {
    if (kind) localStorage.setItem(key(id), kind);
    else localStorage.removeItem(key(id));
    choices.set(id, kind);
    return true;
  } catch {
    return false;
  }
}
