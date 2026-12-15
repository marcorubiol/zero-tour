import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backThroughHistory, hasAppEntryBefore, noteNavigation, resetNavigationDepth } from './back';

const click = (over: Partial<MouseEvent> = {}) =>
  ({ defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn(), ...over }) as unknown as MouseEvent;

beforeEach(() => {
  resetNavigationDepth();
  vi.stubGlobal('history', { back: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

describe('hasAppEntryBefore', () => {
  it('is false on a page that was opened directly (no navigation yet)', () => {
    expect(hasAppEntryBefore()).toBe(false);
  });
  it('is true after a link navigation, false after goto, enter or leave', () => {
    noteNavigation({ type: 'goto' });
    noteNavigation({ type: 'enter' });
    noteNavigation({ type: 'leave' });
    expect(hasAppEntryBefore()).toBe(false);
    noteNavigation({ type: 'link' });
    expect(hasAppEntryBefore()).toBe(true);
  });
  it('follows Back and Forward by their delta, never below 0', () => {
    noteNavigation({ type: 'link' });
    noteNavigation({ type: 'link' });
    noteNavigation({ type: 'popstate', delta: -1 });
    expect(hasAppEntryBefore()).toBe(true);
    noteNavigation({ type: 'popstate', delta: -1 });
    expect(hasAppEntryBefore()).toBe(false);
    noteNavigation({ type: 'popstate', delta: -3 });
    expect(hasAppEntryBefore()).toBe(false);
    noteNavigation({ type: 'popstate', delta: 1 });
    expect(hasAppEntryBefore()).toBe(true);
  });
});

describe('hasAppEntryBefore, by SvelteKit\'s history number', () => {
  // The number starts at a timestamp: only the distance from the first entry counts.
  it('is false on the entry the app opened on', () => {
    noteNavigation({ type: 'enter' }, 1765800000);
    expect(hasAppEntryBefore(1765800000)).toBe(false);
  });
  it('counts a goto that pushes (the palette opening a record)', () => {
    noteNavigation({ type: 'enter' }, 1765800000);
    noteNavigation({ type: 'goto' }, 1765800001);
    expect(hasAppEntryBefore(1765800001)).toBe(true);
  });
  it('does not count a goto that replaces the entry', () => {
    noteNavigation({ type: 'enter' }, 1765800000);
    noteNavigation({ type: 'goto' }, 1765800000);
    expect(hasAppEntryBefore(1765800000)).toBe(false);
  });
  it('follows Back down to the first entry, and no further', () => {
    noteNavigation({ type: 'enter' }, 1765800000);
    noteNavigation({ type: 'link' }, 1765800001);
    noteNavigation({ type: 'popstate', delta: -1 }, 1765800000);
    expect(hasAppEntryBefore(1765800000)).toBe(false);
  });
  it('reads the live entry when asked', () => {
    vi.stubGlobal('history', { back: vi.fn(), state: { 'sveltekit:history': 1765800000 } });
    noteNavigation({ type: 'enter' });
    expect(hasAppEntryBefore()).toBe(false);
    vi.stubGlobal('history', { back: vi.fn(), state: { 'sveltekit:history': 1765800001 } });
    noteNavigation({ type: 'goto' });
    expect(hasAppEntryBefore()).toBe(true);
  });
});

describe('backThroughHistory', () => {
  it('steps back when the app has an entry under this one', () => {
    noteNavigation({ type: 'link' });
    const e = click();
    backThroughHistory(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(history.back).toHaveBeenCalled();
  });
  it('lets the link go to Hoy on a page opened directly', () => {
    const e = click();
    backThroughHistory(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(history.back).not.toHaveBeenCalled();
  });
  it('leaves a modified click to the browser', () => {
    noteNavigation({ type: 'link' });
    backThroughHistory(click({ metaKey: true }));
    expect(history.back).not.toHaveBeenCalled();
  });
});
