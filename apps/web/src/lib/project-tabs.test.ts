import { describe, expect, test } from 'vitest';
import { TEAM_ANCHOR } from './first-day';
import {
  PROJECT_PANEL_ID,
  PROJECT_TABS,
  projectTabByKey,
  projectTabHref,
  projectTabId,
  projectTabOf,
  projectTabOfHash,
} from './project-tabs';

const at = (rest: string) => new URL(`https://zero.test/app/muk/project/nightshade${rest}`);

describe('the open tab is a fact of the URL', () => {
  test('the bare address is Resumen', () => {
    expect(projectTabOf(at(''))).toBe('resumen');
    expect(projectTabOf(at('/'))).toBe('resumen');
  });

  test('`?tab=` names each tab', () => {
    for (const tab of PROJECT_TABS) expect(projectTabOf(at(`?tab=${tab}`))).toBe(tab);
  });

  test('a tab the page does not have is Resumen, never an empty page', () => {
    expect(projectTabOf(at('?tab=materiales'))).toBe('resumen');
    expect(projectTabOf(at('?tab='))).toBe('resumen');
  });

  test('the links from before the tabs open the tab their block lives in', () => {
    expect(projectTabOf(at('#bolos'))).toBe('bolos');
    expect(projectTabOf(at(`#${TEAM_ANCHOR}`))).toBe('equipo');
    expect(projectTabOf(at('#rider'))).toBe('rider');
    expect(projectTabOf(at('#publico'))).toBe('publico');
  });

  test('a hash names a place: it wins over the param', () => {
    expect(projectTabOf(at('?tab=bolos#publico'))).toBe('publico');
  });

  test('a hash that names no block leaves the param in charge', () => {
    expect(projectTabOf(at('?tab=lineas#rel-stub-title'))).toBe('lineas');
    expect(projectTabOfHash('#rel-stub-title')).toBeNull();
    expect(projectTabOfHash('')).toBeNull();
    expect(projectTabOfHash('#')).toBeNull();
  });
});

describe('each panel keeps the anchor its block had', () => {
  test('one id per tab, none repeated', () => {
    const ids = PROJECT_TABS.map((tab) => PROJECT_PANEL_ID[tab]);
    expect(new Set(ids).size).toBe(PROJECT_TABS.length);
    expect(PROJECT_PANEL_ID.equipo).toBe(TEAM_ANCHOR);
    expect(PROJECT_PANEL_ID.bolos).toBe('bolos');
    expect(PROJECT_PANEL_ID.rider).toBe('rider');
    expect(PROJECT_PANEL_ID.publico).toBe('publico');
  });

  test('a tab and its panel never share an id', () => {
    for (const tab of PROJECT_TABS) expect(projectTabId(tab)).not.toBe(PROJECT_PANEL_ID[tab]);
  });
});

describe('the address of a tab', () => {
  test('Resumen is the bare address; the others say their name', () => {
    expect(projectTabHref(at('?tab=bolos'), 'resumen')).toBe('/app/muk/project/nightshade');
    expect(projectTabHref(at(''), 'bolos')).toBe('/app/muk/project/nightshade?tab=bolos');
  });

  test('the hash that opened another tab is dropped', () => {
    expect(projectTabHref(at('#publico'), 'lineas')).toBe('/app/muk/project/nightshade?tab=lineas');
  });

  test('the other params of the page stay', () => {
    expect(projectTabHref(at('?peek=day/2026-12-15&tab=rider'), 'equipo')).toBe(
      '/app/muk/project/nightshade?peek=day%2F2026-12-15&tab=equipo',
    );
  });

  test('with `anchor` it goes down to the panel, and reads back as that tab', () => {
    const href = projectTabHref(at(''), 'rider', { anchor: true });
    expect(href).toBe('/app/muk/project/nightshade?tab=rider#rider');
    expect(projectTabOf(new URL(href, 'https://zero.test'))).toBe('rider');
    expect(projectTabHref(at('?tab=bolos'), 'equipo', { anchor: true })).toBe(
      `/app/muk/project/nightshade?tab=equipo#${TEAM_ANCHOR}`,
    );
  });
});

describe('the keys of the tab bar', () => {
  test('the arrows step and wrap', () => {
    expect(projectTabByKey('resumen', 'ArrowRight')).toBe('bolos');
    expect(projectTabByKey('publico', 'ArrowRight')).toBe('resumen');
    expect(projectTabByKey('bolos', 'ArrowLeft')).toBe('resumen');
    expect(projectTabByKey('resumen', 'ArrowLeft')).toBe('publico');
  });

  test('Home and End go to the ends', () => {
    expect(projectTabByKey('equipo', 'Home')).toBe('resumen');
    expect(projectTabByKey('equipo', 'End')).toBe('publico');
  });

  test('any other key is not the bar\'s', () => {
    expect(projectTabByKey('equipo', 'Enter')).toBeNull();
    expect(projectTabByKey('equipo', 'a')).toBeNull();
  });
});
