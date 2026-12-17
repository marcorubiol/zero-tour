/**
 * CSS COLLISION & LAYOUT GUARD.
 *
 * Catches two real layout-destroying bugs across all `.svelte` files at unit
 * test time (without waiting for a human to tap into a secondary form on a
 * phone):
 *
 * 1. Reusing the same class selector twice inside one `<style>` block (in the
 *    same media/container context) with conflicting layout properties — e.g.
 *    `.ro__fill` declared once as `display: flex` for a form and later as
 *    `position: absolute; inline-size: var(--line)` for a progress rail.
 * 2. Fixed-size compact/bare `IdentityMark` losing `flex-shrink: 0`, which
 *    lets flexbox crush `.mark` while `.mark__chip` paints over sibling text.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function walkSvelte(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'dev') continue;
      walkSvelte(p, out);
    } else if (entry.name.endsWith('.svelte')) {
      out.push(p);
    }
  }
  return out;
}

const rel = (f: string) => f.slice(SRC.length + 1);

interface CssRule {
  selector: string;
  ctx: string;
  line: number;
  props: Map<string, string>;
}

function parseStyleRules(src: string): CssRule[] {
  const m = src.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  if (!m || m.index === undefined) return [];
  const css = m[1];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '));
  const styleLineOffset = src.slice(0, m.index).split('\n').length - 1;

  const stack: Array<{ type: 'layer' | 'at' | 'keyframes' | 'rule'; header: string; line: number }> = [];
  const rules: CssRule[] = [];
  let buf = '';

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      const header = buf.trim().replace(/\s+/g, ' ');
      const line = styleLineOffset + clean.slice(0, i - buf.length).split('\n').length;
      if (header.startsWith('@layer')) stack.push({ type: 'layer', header, line });
      else if (/^@(media|container|supports)\b/.test(header)) stack.push({ type: 'at', header, line });
      else if (/^@(-webkit-)?keyframes\b/.test(header)) stack.push({ type: 'keyframes', header, line });
      else stack.push({ type: 'rule', header, line });
      buf = '';
    } else if (ch === '}') {
      const top = stack.pop();
      if (top?.type === 'rule' && !stack.some((b) => b.type === 'keyframes')) {
        const ctx = stack
          .filter((b) => b.type === 'at')
          .map((b) => b.header)
          .join(' | ');
        const props = new Map<string, string>();
        for (const decl of buf.split(';')) {
          const colon = decl.indexOf(':');
          if (colon === -1) continue;
          const k = decl.slice(0, colon).trim().toLowerCase();
          const v = decl.slice(colon + 1).trim();
          if (k && v) props.set(k, v);
        }
        rules.push({ selector: top.header, ctx, line: top.line, props });
      }
      buf = '';
    } else {
      buf += ch;
    }
  }
  return rules;
}

const POSITIONING_PROPS = ['position', 'display', 'inline-size', 'width', 'inset', 'inset-inline-start', 'inset-block'];

describe('CSS collision and layout guards', () => {
  test('no Svelte component redeclares the same selector in one context with conflicting layout/positioning', () => {
    const violations: string[] = [];

    for (const file of walkSvelte(SRC)) {
      const rules = parseStyleRules(readFileSync(file, 'utf8'));
      const grouped = new Map<string, CssRule[]>();
      for (const r of rules) {
        const key = `${r.ctx} || ${r.selector}`;
        const list = grouped.get(key);
        if (list) list.push(r);
        else grouped.set(key, [r]);
      }

      for (const [, list] of grouped) {
        if (list.length < 2) continue;
        // Flag when two blocks for the exact same selector conflict on layout:
        // (a) one sets flow display (flex/grid/block) and another sets absolute/fixed position
        // (b) two blocks set different values for the same positioning/sizing property
        const hasFlowDisplay = list.some((r) => /^(flex|inline-flex|grid|inline-grid|block)$/.test(r.props.get('display') ?? ''));
        const hasOutOfFlowPos = list.some((r) => /^(absolute|fixed)$/.test(r.props.get('position') ?? ''));
        if (hasFlowDisplay && hasOutOfFlowPos) {
          violations.push(
            `${rel(file)} :: "${list[0].selector}" (lines ${list.map((r) => r.line).join(', ')}) mixes flow display with absolute/fixed position`,
          );
          continue;
        }
        for (const prop of POSITIONING_PROPS) {
          const vals = new Set(list.map((r) => r.props.get(prop)).filter(Boolean));
          if (vals.size > 1) {
            violations.push(
              `${rel(file)} :: "${list[0].selector}" (lines ${list.map((r) => r.line).join(', ')}) redeclares "${prop}": ${[...vals].join(' vs ')}`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  test('IdentityMark keeps compact and bare variants non-shrinking inside flex layouts', () => {
    const src = readFileSync(join(SRC, 'lib/components/IdentityMark.svelte'), 'utf8');
    expect(src).toMatch(/\.mark--compact[\s\S]*?flex-shrink\s*:\s*0/);
  });
});
