import { describe, expect, test } from 'vitest';
import {
  DEFAULT_PERF_TAB,
  DOOR_TAB,
  PERF_TABS,
  isPerfTab,
  perfPanelId,
  perfTabByKey,
  perfTabHref,
  perfTabOf,
  perfTabOfHash,
} from './perf-tabs';

const url = (href: string) => new URL(href, 'https://app.test');

describe('the tabs of a performance (4 icon sections)', () => {
  test('four tabs, in the order of the day: road sheet first', () => {
    expect(PERF_TABS).toEqual(['hoja', 'viaje', 'equipo', 'gestion']);
    expect(DEFAULT_PERF_TAB).toBe('hoja');
  });

  test('the URL says the tab: no param is the road sheet, legacy aliases fold cleanly', () => {
    expect(perfTabOf(url('/app/ws/performance/x'))).toBe('hoja');
    expect(perfTabOf(url('/app/ws/performance/x?tab=equipo'))).toBe('equipo');
    expect(perfTabOf(url('/app/ws/performance/x?tab=comidas'))).toBe('viaje');
    expect(perfTabOf(url('/app/ws/performance/x?tab=materiales'))).toBe('gestion');
    expect(perfTabOf(url('/app/ws/performance/x?tab=nope'))).toBe('hoja');
  });

  test('a hash of a block from before the tabs opens the tab that holds it, and wins over the param', () => {
    expect(perfTabOfHash('#who-goes')).toBe('equipo');
    expect(perfTabOfHash('#details')).toBe('gestion');
    expect(perfTabOfHash('#papers')).toBe('gestion');
    expect(perfTabOfHash('#eat')).toBe('viaje');
    expect(perfTabOfHash('#running-order')).toBe('hoja');
    expect(perfTabOfHash(`#${perfPanelId('viaje')}`)).toBe('viaje');
    expect(perfTabOfHash('#board')).toBeNull();
    expect(perfTabOfHash('')).toBeNull();
    expect(perfTabOf(url('/app/ws/performance/x?tab=viaje#who-goes'))).toBe('equipo');
    expect(perfTabOf(url('/app/ws/performance/x?tab=viaje#board'))).toBe('viaje');
  });

  test('a tab\'s address keeps the other params, drops the hash, and the road sheet is the bare address', () => {
    const here = url('/app/ws/performance/x?share=1&tab=viaje#who-goes');
    expect(perfTabHref(here, 'gestion')).toBe('/app/ws/performance/x?share=1&tab=gestion');
    expect(perfTabHref(here, 'hoja')).toBe('/app/ws/performance/x?share=1');
    expect(perfTabHref(url('/app/ws/performance/x?tab=equipo'), 'hoja')).toBe('/app/ws/performance/x');
  });

  test('the arrows step and wrap, Home and End go to the ends, other keys are not the bar\'s', () => {
    expect(perfTabByKey('hoja', 'ArrowRight')).toBe('viaje');
    expect(perfTabByKey('gestion', 'ArrowRight')).toBe('hoja');
    expect(perfTabByKey('hoja', 'ArrowLeft')).toBe('gestion');
    expect(perfTabByKey('viaje', 'Home')).toBe('hoja');
    expect(perfTabByKey('viaje', 'End')).toBe('gestion');
    expect(perfTabByKey('viaje', 'Enter')).toBeNull();
  });

  test('every door of the phone\'s dock opens a real tab', () => {
    for (const tab of Object.values(DOOR_TAB)) expect(isPerfTab(tab)).toBe(true);
    expect(DOOR_TAB.papers).toBe('gestion');
    expect(DOOR_TAB.venue).toBe('hoja');
  });
});
