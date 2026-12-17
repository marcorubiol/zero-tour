import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E — Round 3 polish contracts (READ ONLY: every write to `/api/` is aborted
 * so the test never mutates fixture data):
 *
 *  1. 1-click show identity editor (`EditProjectDialog` opened directly from
 *     `project-settings` on a project page): live `ShowBanner` preview, 12 icon
 *     buttons, 10 accent swatches, and unsaved-changes guard on Escape after
 *     changing a non-input picker.
 *  2. Planner Agenda «Por cerrar» (`ProductionBoard`): `todo=1` filter,
 *     14d / 30d horizon toggle synced to URL, opening a performance Peek from a
 *     production row (and full-bleed tinted header flush at top of Peek), then
 *     returning via Escape with `production-board` and `todo=1` intact.
 */

async function readOnly(page: Page) {
  await page.route('**/api/**', (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    return route.abort();
  });
}

test.describe('round 3 polish: 1-click show editor and production board', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('show settings open EditProjectDialog in one click with preview, pickers and dirty guard', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await readOnly(page);

    // Find a project in the playwright workspace.
    await page.goto('/app/projects?scope=s:playwright');
    await waitForLoaded(page);
    const projectLink = page.locator('main a[href*="/project/"]').first();
    if ((await projectLink.count()) === 0) test.skip(true, 'no project in playwright fixture workspace');
    const href = await projectLink.getAttribute('href');
    expect(href).toBeTruthy();

    await page.goto(href!);
    await waitForLoaded(page);

    const trigger = page.getByTestId('project-settings');
    if ((await trigger.count()) === 0) test.skip(true, 'project identity is not editable for current user');

    const name = page.locator('.cover [data-edit="text"]');
    const original = await name.innerText();
    await name.click();
    const editor = page.locator('.cover__editor');
    const field = editor.locator('input[name="project-name"]');
    await expect(field).toBeFocused();
    await field.fill('Temporary title');
    await expect(page.locator('.cover h1')).toHaveText('Temporary title');
    await field.press('Escape');
    await expect(name).toHaveText(original);
    await expect(name).toBeFocused();

    const banner = page.locator('.cover .show-banner--hero');
    const motif = await banner.getAttribute('data-motif');
    await banner.hover();
    await page.locator('.cover [data-edit="cover"]').click();
    const choices = editor.locator('.cover__choices button');
    await expect(choices).toHaveCount(7);
    await choices.nth(motif === 'route' ? 1 : 2).click();
    await expect(banner).not.toHaveAttribute('data-motif', motif!);
    await page.keyboard.press('Escape');
    await expect(banner).toHaveAttribute('data-motif', motif!);

    await page.locator('.cover [data-edit="icon"]').click();
    await expect(editor.locator('.icon-picker__btn')).toHaveCount(12);
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await expect(editor).toHaveCount(0);

    await trigger.click();

    const dialog = page.locator('dialog[open]').last();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(dialog.locator('.epj__stage')).toBeVisible();
    await expect(dialog.locator('.icon-picker__btn')).toHaveCount(12);
    await expect(dialog.locator('.swatches [role="radio"]')).toHaveCount(10);

    // Pick a different swatch (non-input control) and verify the dirty guard fires on Escape.
    const unselectedSwatch = dialog.locator('.swatches [role="radio"][aria-checked="false"]').first();
    await unselectedSwatch.click();
    await page.keyboard.press('Escape');

    const ask = dialog.locator('.dialog__ask[role="alert"]');
    await expect(ask).toBeVisible();

    // Discard closes the dialog cleanly.
    await dialog.locator('.dialog__actions .is-warn').click();
    await expect(dialog).toBeHidden();
  });

  test('Planner Agenda «Por cerrar» switches 14d/30d and keeps filter intact across Peek open/close', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await readOnly(page);

    await page.goto('/app/planner?view=agenda&todo=1&scope=s:playwright');
    await waitForLoaded(page);

    const board = page.getByTestId('production-board');
    await expect(board).toBeVisible({ timeout: 15_000 });

    const btn14 = board.getByTestId('prod-days-14');
    const btn30 = board.getByTestId('prod-days-30');
    await expect(btn14).toHaveAttribute('aria-pressed', 'true');
    await expect(btn30).toHaveAttribute('aria-pressed', 'false');

    // Toggle to 30 days and verify URL + button state.
    await btn30.click();
    await expect(btn30).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/todo=30/);

    // Toggle back to 14 days.
    await btn14.click();
    await expect(btn14).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/todo=1\b/);

    // Switch to 30d to maximize chance of finding a row to open in Peek.
    await btn30.click();
    const row = board.locator('a[data-testid="production-row"]').first();
    if ((await row.count()) > 0) {
      await row.click();
      const peek = page.getByTestId('peek');
      await expect(peek).toBeVisible({ timeout: 15_000 });
      await expect(peek.getByTestId('ficha-pin')).toBeVisible({ timeout: 15_000 });

      // Full-bleed header check: `.ficha__pin` must start flush with `.peek__sheet` top (<= 2px tolerance).
      const gap = await page.evaluate(() => {
        const p = document.querySelector('[data-testid="peek"] .peek__sheet')?.getBoundingClientRect();
        const h = document.querySelector('[data-testid="peek"] [data-testid="ficha-pin"]')?.getBoundingClientRect();
        return p && h ? Math.abs(h.top - p.top) : null;
      });
      expect(gap).not.toBeNull();
      expect(gap!).toBeLessThanOrEqual(2);

      // Escape returns to the board with `todo=30` still active.
      await page.keyboard.press('Escape');
      await expect(peek).toBeHidden();
      await expect(board).toBeVisible();
      await expect(page).toHaveURL(/todo=30/);
    }
  });
});
