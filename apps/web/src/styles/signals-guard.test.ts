/**
 * THE GUARD OF THE SIGNALS (S1, ADR-284; the table in build/design-system.md
 * § 20 and in tokens.css). One colour, one meaning, held in two halves:
 *
 * 1. A component never names the status palette (--danger*, --warning*,
 *    their --tone-*): it names what it means (--signal-urgent, -clash,
 *    -error, --missing-ink, --suggest-*). The primitives' tones live in
 *    base.css and the values in tokens.css; nothing else reads the palette.
 * 2. Red for the plan is a clash, only a clash: --signal-clash is read by the
 *    pieces that draw two things at once, and by no other.
 * 3. Blue is a proposal, only a proposal: --info and its --tone-info are
 *    read by the proposal piece and the primitives; the rest says
 *    --suggest-* (what Zerø Tour proposes) or ink.
 *
 * Read as text (scripts included: a tone can be returned as a string).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(path, out);
    } else if (entry.name.endsWith('.svelte') || entry.name.endsWith('.css')) {
      out.push(path);
    }
  }
  return out;
}

const rel = (f: string) => f.slice(SRC.length + 1);
const files = walk(SRC).filter((f) => !f.endsWith('styles/tokens.css') && !rel(f).startsWith('lib/dev/'));

/** Where the palette may still be named, and why. */
const PALETTE_OK = new Map<string, string>([
  ['styles/base.css', 'the primitives (button, chip, badge, toast, field) map their tones here'],
  ['lib/components/MailDesignEditor.svelte', 'an email template palette the user picks from, not a signal'],
]);

/**
 * Where the proposal's blue (--info*, --tone-info*) may be named, and why.
 * Blue says one thing: what Zerø Tour puts in front of you and is not yours
 * yet (rule 20, ADR-326). The --suggest-* tokens carry it everywhere else.
 */
const PROPOSAL_BLUE_OK = new Map<string, string>([
  ['styles/base.css', 'the primitives (chip, badge) map their info tone here'],
  ['lib/components/Proposal.svelte', 'the proposal piece itself, mixing its blue into the filled surface'],
]);

/** The pieces that draw a clash: two things at once. */
const CLASH_PIECES = new Set([
  'lib/components/AgendaList.svelte',
  'lib/components/AgendaRoute.svelte',
  'lib/components/MonthGrid.svelte',
  'lib/components/planner/Slip.svelte',
  'lib/components/planner/CalLegend.svelte',
  'lib/components/planner/BoardTable.svelte', // Conflicting bookings in the same column.
  'lib/components/planner/DayBox.svelte',
  'lib/components/planner/DayOpen.svelte',
  'lib/components/planner/PlannerStatus.svelte',
  'lib/components/planner/SeasonRows.svelte',
  'lib/components/create/CreateEventDialog.svelte',
  'lib/components/record/RecordPass.svelte',
  'lib/components/record/PerfClash.svelte',
  'lib/components/record/PerfClashStrip.svelte',
  'lib/components/desk/DeskWaiting.svelte', // Conflicting calls before accepting the group.
  'routes/app/planner/+page.svelte',
]);

const PALETTE = /var\(--(?:tone-)?(?:danger|warning|success)(?:-[a-z-]+)?\)/g;
/** A status prop in colour on a component («success», «warning», «info»): a status is ink (S1). */
const TONE_PROP = /\btone=["'](success|warning|info)["']/g;
const CLASH = /var\(--signal-clash(?:-[a-z]+)?\)/;
/** The proposal's blue, named directly (also inside a fallback or a string). */
const PROPOSAL_BLUE = /var\(--(?:tone-)?info(?:-[a-z-]+)?[,)]/g;

describe('one colour, one meaning (S1)', () => {
  test('no component names the status palette: it names a signal', () => {
    const offenders = files
      .filter((f) => !PALETTE_OK.has(rel(f)))
      .flatMap((f) => {
        const text = readFileSync(f, 'utf8');
        return [...text.matchAll(PALETTE)].map((m) => `${rel(f)}:${text.slice(0, m.index).split('\n').length}  ${m[0]}`);
      });
    expect(offenders).toEqual([]);
  });

  test('no component gives a status a colour: tone="success|warning|info" is not written', () => {
    const offenders = files
      .filter((f) => f.endsWith('.svelte') && !rel(f).startsWith('lib/dev/'))
      .flatMap((f) => {
        const text = readFileSync(f, 'utf8');
        return [...text.matchAll(TONE_PROP)].map((m) => `${rel(f)}:${text.slice(0, m.index).split('\n').length}  ${m[0]}`);
      });
    expect(offenders).toEqual([]);
  });

  test('blue is a proposal: only the proposal piece and the primitives name --info', () => {
    const offenders = files
      .filter((f) => !PROPOSAL_BLUE_OK.has(rel(f)))
      .flatMap((f) => {
        const text = readFileSync(f, 'utf8');
        return [...text.matchAll(PROPOSAL_BLUE)].map((m) => `${rel(f)}:${text.slice(0, m.index).split('\n').length}  ${m[0]}`);
      });
    expect(offenders).toEqual([]);
  });

  test('red for the plan is a clash: only the pieces that draw one read --signal-clash', () => {
    const offenders = files.filter((f) => CLASH.test(readFileSync(f, 'utf8'))).map(rel).filter((f) => !CLASH_PIECES.has(f));
    expect(offenders).toEqual([]);
  });
});
