/** Line kinds (ADR-035) and the one-off date shown alongside them. */
import { createRawSnippet, type Snippet } from 'svelte';
import { appLocale, t, type Locale } from '$lib/i18n';

export type LineKind =
  | 'tour'
  | 'season'
  | 'phase'
  | 'circuit'
  | 'residency'
  | 'creation'
  | 'campaign'
  | 'comms'
  | 'misc'
  | 'other';

// One static snippet per kind. The database value only selects a key.
function icon(drawing: string, stroke = 1.5, size = 16): Snippet {
  const svg = `<svg width="1em" height="1em" viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
  return createRawSnippet(() => ({ render: () => svg }));
}

const ICONS: Record<LineKind | 'oneoff', Snippet> = {
  tour: icon('<circle cx="5" cy="5" r="2" /><circle cx="15" cy="15" r="2" /> <path d="M7 5h7.5a2.5 2.5 0 0 1 0 5h-9a2.5 2.5 0 0 0 0 5H13" />', 1.7, 20),
  season: icon('<rect x="2" y="3.5" width="12" height="10" rx="1.6" /><path d="M5 2v3M11 2v3M5.3 9.5h5.4" stroke-width="1.15" /><circle cx="5.3" cy="9.5" r="1.4" stroke="none" fill="currentColor" /><circle cx="10.7" cy="9.5" r="1.4" stroke="none" fill="currentColor" />'),
  phase: icon('<path d="M2 3h7M5 8h6M8 13h6" />', 2),
  circuit: icon('<circle cx="8" cy="3" r="1.8" /><circle cx="3" cy="12" r="1.8" /><circle cx="13" cy="12" r="1.8" /><path d="M6.9 4.6 3.8 10.3M9 4.6l3.2 5.7M5 12h6" />'),
  residency: icon('<path d="M1.5 7.2 8 1.9l6.5 5.3M3.2 6v7.5h9.6V6M8 13.5V10" />'),
  creation: icon('<path d="M12 21v-6C12 8.5 15.1 4 21 3c0 6.3-2.8 10-9 10M12 17C5.7 17 3 14.2 3 8.5c5.1 0 9 2.7 9 8.5Z" />', 2.1, 24),
  campaign: icon('<path d="M2 6h3.5l6-3v10l-6-3H2zM5.5 6v4M3.5 10l1 3.5M14 6.4a4 4 0 0 1 0 3.2" />'),
  comms: icon('<path d="M8 10v4m-3-4a4.25 4.25 0 0 1 0-6m6 0a4.25 4.25 0 0 1 0 6M3 12A7.07 7.07 0 0 1 3 2m10 0a7.07 7.07 0 0 1 0 10" /><circle cx="8" cy="7" r="1.55" stroke="none" fill="currentColor" />', 1.35),
  misc: icon('<circle cx="4.2" cy="4.2" r="2.3" /><rect x="9.5" y="2" width="4.5" height="4.5" rx=".7" /><path d="m8 8.8 3.2 5.2H4.8Z" />', 1.4),
  other: icon('<circle cx="8" cy="8" r="5.6" stroke-dasharray="2.4 2" transform="rotate(-12 8 8)" />'),
  oneoff: icon('<rect x="2" y="3.5" width="12" height="10" rx="1.6" /><path d="M5 2v3M11 2v3" /><circle cx="8" cy="9.5" r="1.65" stroke="none" fill="currentColor" />'),
};

export function lineKindSvg(kind: string | null | undefined): Snippet {
  return kind && Object.hasOwn(ICONS, kind) ? ICONS[kind as keyof typeof ICONS] : ICONS.other;
}

/** Text-only consumers. */
const GLYPHS: Record<string, string> = {
  tour: '→',
  season: '❍',
  phase: '◑',
  circuit: '◇',
  residency: '⌂',
  creation: '✳',
  campaign: '◈',
  comms: '◌',
  misc: '·',
  other: '·',
  oneoff: '·',
};

/** Dictionary keys of the label (English: tour, season, … comms → press,
    oneoff → one-offs). */
const LABELS: Record<string, string> = {
  tour: 'ui.line_kind_tour',
  season: 'ui.line_kind_season',
  phase: 'ui.line_kind_phase',
  circuit: 'ui.line_kind_circuit',
  residency: 'ui.line_kind_residency',
  creation: 'ui.line_kind_creation',
  campaign: 'ui.line_kind_campaign',
  comms: 'ui.line_kind_comms',
  misc: 'ui.line_kind_misc',
  other: 'ui.line_kind_other',
  oneoff: 'ui.line_kind_oneoff',
};

export function lineKindGlyph(kind: string | null | undefined): string {
  return (kind && GLYPHS[kind]) || '·';
}

export function lineKindLabel(kind: string | null | undefined, locale: Locale = appLocale()): string {
  if (kind && LABELS[kind]) return t(LABELS[kind], locale);
  return kind ?? t('picker.kind_line', locale);
}
