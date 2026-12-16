import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto, pushState, replaceState } from '$app/navigation';
import { MOBILE_QUERY } from './breakpoints';
import { backInPeek, closePeek, currentPeek, openPeek, peekBack, peekClosed, peekDepth, peekSheet } from './peek.svelte';

// Let jsdom traverse the entries itself, including their URL and state on popstate.
vi.mock('$app/navigation', () => ({
  goto: vi.fn(),
  pushState: vi.fn((url: URL, state: App.PageState) => history.pushState(state, '', url)),
  replaceState: vi.fn((url: URL, state: App.PageState) => history.replaceState(state, '', url)),
}));
vi.mock('$app/state', () => ({
  page: {
    get state() { return history.state ?? {}; },
    url: new URL('http://localhost/app/planner'),
  },
}));

const lens = '/app/planner?view=month#agenda';
const day = { kind: 'day', day: '2026-12-15' } as const;
const venue = { kind: 'venue', ws: 'w', slug: 'sala' } as const;
const person = { kind: 'person', ws: 'w', slug: 'laia' } as const;
const org = { kind: 'organization', ws: 'w', slug: 'teatre' } as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  document.body.replaceChildren();
  peekClosed();
});

describe('the peek stack', () => {
  beforeEach(() => {
    history.replaceState(null, '', lens);
  });

  it('keeps four entries, replaces only the last, and restores each title on Back', async () => {
    const sheet = document.createElement('dialog');
    sheet.dataset.testid = 'peek';
    const title = document.createElement('h1');
    sheet.appendChild(title);
    document.body.appendChild(sheet);
    const steps = [day, venue, person, org];
    const titles = ['Martes', 'La Sala', 'Laia', 'Teatre'];
    for (const [i, step] of steps.entries()) {
      openPeek(step);
      expect(peekDepth()).toBe(i + 1);
      expect(peekBack()).toBe(titles[i - 1] ?? null);
      title.textContent = titles[i]!;
    }

    const fifth = { kind: 'performance', ws: 'w', slug: 'funcio' } as const;
    openPeek(fifth);
    expect(pushState).toHaveBeenCalledTimes(4);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(currentPeek()).toEqual(fifth);
    expect(peekDepth()).toBe(4);
    expect(peekBack()).toBe('Laia');

    const back = vi.spyOn(history, 'back');
    for (const i of [2, 1, 0]) {
      const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
      backInPeek();
      await popped;
      expect(currentPeek()).toEqual(steps[i]);
      expect(peekDepth()).toBe(i + 1);
      expect(peekBack()).toBe(titles[i - 1] ?? null);
    }
    backInPeek();
    expect(back).toHaveBeenCalledTimes(3);
  });

  it.each([3, 4])('closes all %i levels and returns focus to the original control', async (depth) => {
    const from = document.createElement('button');
    document.body.appendChild(from);
    openPeek(day, { from });
    openPeek(venue, { back: 'Martes', from: document.createElement('a') });
    openPeek(person, { back: 'La Sala' });
    if (depth === 4) openPeek(org, { back: 'Laia' });
    const go = vi.spyOn(history, 'go');
    await closePeek({ morph: false });
    expect(go).toHaveBeenCalledExactlyOnceWith(-depth);
    expect(location.href).toBe(new URL(lens, location.origin).href);
    expect(peekSheet.from).toBe(from);
    peekClosed();
    await vi.waitFor(() => expect(from).toHaveFocus());
  });

  it('counts a pasted sheet towards the limit without going back past it on close', async () => {
    history.replaceState(null, '', '/app/planner?view=month&peek=day/2026-12-15#agenda');
    const go = vi.spyOn(history, 'go');
    expect(peekDepth()).toBe(1);
    openPeek(venue, { back: 'Martes' });
    expect(peekDepth()).toBe(2);
    openPeek(person, { back: 'La Sala' });
    openPeek(org, { back: 'Laia' });
    openPeek(day, { back: 'Teatre' });
    expect(peekDepth()).toBe(4);
    expect(peekBack()).toBe('Laia');
    await closePeek();
    expect(go).toHaveBeenCalledExactlyOnceWith(-3);
    expect(location.href).toBe(new URL(lens, location.origin).href);
  });

  it('closes a pasted sheet in place, keeping the query and hash of the lens', async () => {
    history.replaceState(null, '', '/app/planner?view=month&peek=day/2026-12-15#agenda');
    const go = vi.spyOn(history, 'go');
    await closePeek();
    expect(go).not.toHaveBeenCalled();
    expect(location.href).toBe(new URL(lens, location.origin).href);
    expect(peekDepth()).toBe(0);
  });

  it('on a phone, openPeek keeps nested details in the sheet and sends chats to their page', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === MOBILE_QUERY }));
    openPeek(venue);
    expect(goto).toHaveBeenCalledWith('/app/w/venue/sala');
    openPeek(day);
    openPeek(venue, { back: 'Martes' });
    openPeek(person, { back: 'La Sala' });
    openPeek(org, { back: 'Laia' });
    expect(currentPeek()).toEqual(org);
    expect(peekDepth()).toBe(4);
    openPeek({ kind: 'conversation', ws: 'w', slug: 'chat' });
    expect(goto).toHaveBeenLastCalledWith('/app/w/conversation/chat');
    expect(goto).toHaveBeenCalledTimes(2);
  });
});

describe('closePeek: one close at a time', () => {
  it('a second close while the first is still leaving does not step back again (29-11: about:blank)', async () => {
    history.replaceState({ peekDepth: 1 }, '', '/app/planner?view=month&peek=date%2Fabc');
    const go = vi.spyOn(history, 'go').mockImplementation(() => {});
    const first = closePeek({ morph: false });
    const second = closePeek({ morph: false });
    expect(second).toBe(first);
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith(-1);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await first;
    // Once it has left, a new close is a new close.
    history.replaceState({ peekDepth: 1 }, '', '/app/planner?view=month&peek=date%2Fdef');
    const third = closePeek({ morph: false });
    expect(third).not.toBe(first);
    expect(go).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await third;
  });

  it('returns focus to the exact clicked trigger inside a [data-peek-from] card and never hides it', async () => {
    const card = document.createElement('div');
    card.setAttribute('data-peek-from', '');
    const title = document.createElement('a');
    title.href = '#title';
    const cta = document.createElement('a');
    cta.href = '#cta';
    card.appendChild(title);
    card.appendChild(cta);
    document.body.appendChild(card);

    openPeek(day, { from: card, trigger: cta });
    expect(card.hasAttribute('data-peek-lifted')).toBe(false);
    expect(cta.hasAttribute('data-peek-lifted')).toBe(false);
    await closePeek({ morph: false });
    peekClosed();
    await vi.waitFor(() => expect(cta).toHaveFocus());
    card.remove();
  });
});
