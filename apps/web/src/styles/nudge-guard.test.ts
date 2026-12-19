/**
 * NO PIXEL NUDGES TO ALIGN (design-system § 25, ADR-354; Marco, 2026-12-19).
 *
 * An icon beside its word, a figure beside its title, a mark in a row: they
 * are aligned by the row (`align-items`, `align-content`, a baseline), never
 * by pushing one of them a pixel or two. A nudge is right in the one place it
 * was measured and wrong everywhere else the piece is used: `ThreadIcon`'s
 * `translateY(2px)` sat on the baseline in running text and hung under its
 * label in every row that already centred it.
 *
 * Scans every CSS and Svelte file under `apps/web/src/` (comments stripped)
 * for a vertical move in px: `translateY(Npx)`, `translate: 0 Npx`,
 * `vertical-align: Npx`, or `top` / `margin-top` / `margin-block-start` /
 * `inset-block-start` of 1 to 3 px. What is listed in ALLOWED is motion (a
 * hover lift, an enter animation) or a drawn ornament, not alignment. A new
 * one fails here: align it by its row, or add it below saying why it is not
 * alignment.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

const ALLOWED: ReadonlySet<string> = new Set([
  // Motion: the piece moves when it enters or is hovered.
  'styles/base.css: transform: translateY(4px) scale(0.985);',
  'lib/components/desk/DeskDay.svelte: transform: translateY(-1px);',
  'lib/components/create/ProjectIconPicker.svelte: transform: translateY(-1px);',
  'routes/app/projects/+page.svelte: transform: translateY(-2px);',
  // Ornament: the day strip's ticks, drawn around its line.
  'lib/components/planner/DayStrip.svelte: inset-block-start: 2px;',
  'lib/components/planner/DayStrip.svelte: inset-block-start: -3px;',
  // Debt: the chevron of «por decidir». Align it by its row when that line is next touched.
  'routes/app/planner/+page.svelte: vertical-align: 1px;',
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    // The dev gallery is a workbench, not the app.
    if (entry.isDirectory()) {
      if (full.endsWith(join('routes', 'dev'))) continue;
      walk(full, out);
    } else if (/\.(css|svelte)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function cssOf(file: string): string {
  const raw = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) return raw;
  const blocks: string[] = [];
  for (const m of raw.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) blocks.push(m[1]!);
  return blocks.join('\n');
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const NUDGE =
  /translateY\(\s*-?[0-9.]+px\s*\)|translate\s*:\s*0\s+-?[0-9.]+px|vertical-align\s*:\s*-?[0-9.]+px|(?:^|[\s;{])(?:top|margin-top|margin-block-start|inset-block-start)\s*:\s*-?[123](?:\.[0-9]+)?px/;

describe('nudge guard', () => {
  test('nothing is aligned by a vertical move in px', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const css = stripComments(cssOf(file));
      for (const line of css.split('\n')) {
        if (!NUDGE.test(line)) continue;
        const key = `${file.slice(SRC.length + 1)}: ${line.trim()}`;
        if (!ALLOWED.has(key)) offenders.push(key);
      }
    }
    expect(offenders).toEqual([]);
  });
});
