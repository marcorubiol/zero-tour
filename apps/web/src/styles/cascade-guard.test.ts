/**
 * THE GUARD OF THE CASCADE (2026-12):
 *
 * 1. Every `<style>` block in `src/` and every stylesheet in `src/styles/` wraps
 *    its rules in an explicit `@layer` (declared in `app.html` and `base.css`).
 *    An unlayered `<style>` block beats `@layer overrides` (including the iOS
 *    16px no-zoom rule) and breaks predictable cascade precedence.
 * 2. Every `:hover` rule lives inside `@media (hover: hover)` so touch screens
 *    never leave sticky hover highlights after a tap.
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

function findUnguardedHovers(css: string, file: string, baseLine: number): string[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const out: string[] = [];
  const stack: boolean[] = [];
  let buf = '';
  let bufLine = baseLine;
  let line = baseLine;
  let inStr: string | null = null;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '\n') line++;
    if (inStr) {
      if (ch === '\\' && i + 1 < clean.length) {
        buf += ch + clean[++i];
        continue;
      }
      if (ch === inStr) inStr = null;
      buf += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = ch;
      buf += ch;
      continue;
    }
    if (ch === '{') {
      const header = buf.trim();
      const isHoverMedia = /^@media\b/i.test(header) && /\bhover\s*:\s*hover\b/i.test(header);
      if (!isHoverMedia && !stack.some(Boolean) && /:hover\b/.test(header)) {
        out.push(`${file}:${bufLine}  ${header.replace(/\s+/g, ' ')}`);
      }
      stack.push(isHoverMedia);
      buf = '';
      bufLine = line;
    } else if (ch === '}') {
      stack.pop();
      buf = '';
      bufLine = line;
    } else if (ch === ';') {
      buf = '';
      bufLine = line;
    } else {
      if (buf.trim() === '' && /\S/.test(ch)) bufLine = line;
      buf += ch;
    }
  }
  return out;
}

const files = walk(SRC);

describe('cascade discipline (@layer + hover media)', () => {
  test('every non-empty stylesheet and <style> block declares an explicit @layer', () => {
    const unlayered: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      if (f.endsWith('.css')) {
        if (text.trim() && !/@layer\b/.test(text)) unlayered.push(rel(f));
      } else {
        for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
          if (m[1].trim() && !/@layer\b/.test(m[1])) unlayered.push(rel(f));
        }
      }
    }
    expect(unlayered).toEqual([]);
  });

  test('every :hover selector is guarded inside @media (hover: hover)', () => {
    const unguarded: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      if (f.endsWith('.css')) {
        unguarded.push(...findUnguardedHovers(text, rel(f), 1));
      } else {
        for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
          const startLine = text.slice(0, m.index! + m[0].indexOf(m[1])).split('\n').length;
          unguarded.push(...findUnguardedHovers(m[1], rel(f), startLine));
        }
      }
    }
    expect(unguarded).toEqual([]);
  });
});
