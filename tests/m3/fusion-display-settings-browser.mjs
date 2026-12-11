import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

// Fusion parity: Display Settings / Grid and Snaps live at the bottom of the
// canvas, the layout grid is toggleable and persists, and hidden origin planes
// only highlight while a command asks to pick a plane.
const workarea = (page) => page.locator('.live-workarea');

async function main() {
  const browser = await launchFusionBrowser();
  const { page, errors } = await newFusionPage(browser);
  try {
    await page.goto(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/', { waitUntil: 'networkidle' });
    const id = await createFusionPart(page, 'Display settings');
    await atFusionEditor(page, id, 0);

    assert.equal(await workarea(page).getAttribute('data-grid-visible'), 'on', 'layout grid is on by default');
    assert.equal(await workarea(page).getAttribute('data-grid-mode'), 'adaptive', 'adaptive grid by default');
    assert.equal(await workarea(page).getAttribute('data-plane-pick'), 'off', 'planes do not highlight on plain hover');
    const status = page.locator('.live-status');
    assert.equal(await status.locator('.live-status-units').textContent(), 'мм', 'units compatibility hook stays in the hidden footer');
    assert.equal(await status.locator('.live-status-runtime').count(), 0, 'no runtime jargon in the status bar');
    // Notices and errors must stay user-visible now that the strip is hidden.
    // Drive the same event LiveBottom listens to and require a visible toast.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('asa-live-error', { detail: 'Тестовая ошибка тоста' })));
    const toast = page.locator('.live-toast');
    await page.waitForFunction(() => /Тестовая ошибка тоста/.test(document.querySelector('.live-toast')?.textContent ?? ''), undefined, { timeout: 8000 });
    await toast.waitFor({ state: 'visible' });
    assert.match((await toast.textContent()) ?? '', /Тестовая ошибка тоста/, 'errors surface as a visible toast');
    assert.equal(await toast.evaluate((el) => getComputedStyle(el).pointerEvents), 'none', 'toast never blocks pointer input');
    await toast.waitFor({ state: 'detached', timeout: 8000 });

    await page.getByRole('button', { name: 'Сетка и привязки', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Показать сетку', exact: true }).uncheck();
    assert.equal(await workarea(page).getAttribute('data-grid-visible'), 'off', 'grid toggle turns the grid off');
    await page.getByRole('radio', { name: 'Фиксированная сетка', exact: true }).check();
    const spacing = page.getByRole('spinbutton', { name: 'Основной шаг сетки', exact: true });
    assert.equal(await spacing.isEnabled(), true, 'fixed spacing becomes editable');
    await spacing.fill('25');
    await spacing.blur();
    assert.equal(await workarea(page).getAttribute('data-grid-mode'), 'fixed', 'fixed grid mode applied');
    // Different vertex counts must not throw: Fixed(25) -> Adaptive(growth) -> Fixed(50).
    await page.getByRole('radio', { name: 'Адаптивная сетка', exact: true }).check();
    assert.equal(await workarea(page).getAttribute('data-grid-mode'), 'adaptive', 'adaptive restores after fixed');
    await page.getByRole('radio', { name: 'Фиксированная сетка', exact: true }).check();
    await spacing.fill('50');
    await spacing.blur();
    assert.equal(await workarea(page).getAttribute('data-grid-mode'), 'fixed', 'fixed grid mode re-applied');
    await page.getByRole('button', { name: 'Закрыть настройки сетки', exact: true }).click();

    await page.reload({ waitUntil: 'networkidle' });
    await atFusionEditor(page, id, 0);
    assert.equal(await workarea(page).getAttribute('data-grid-visible'), 'off', 'grid visibility persists');
    assert.equal(await workarea(page).getAttribute('data-grid-mode'), 'fixed', 'grid mode persists');

    await page.getByRole('button', { name: 'Сетка и привязки', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Показать сетку', exact: true }).check();
    await page.getByRole('button', { name: 'Закрыть настройки сетки', exact: true }).click();
    assert.equal(await workarea(page).getAttribute('data-grid-visible'), 'on', 'grid can be restored');

    await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
    await page.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
    assert.equal(await workarea(page).getAttribute('data-plane-pick'), 'active', 'plane highlight is scoped to plane picking');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.live-workarea')?.getAttribute('data-plane-pick') === 'off');

    await page.getByRole('button', { name: 'Отображение', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Сетка', exact: true }).uncheck();
    assert.equal(await workarea(page).getAttribute('data-grid-visible'), 'off', 'Display Settings grid toggle shares one state');
    await page.getByRole('button', { name: 'Закрыть отображение', exact: true }).click();
    await page.getByRole('button', { name: 'Отображение', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Сетка', exact: true }).check();
    await page.getByRole('button', { name: 'Закрыть отображение', exact: true }).click();

    assertNoPageErrors(errors, 'display settings');
    console.log('  ✓ grid toggle/mode persist; plane hover gate is command-scoped; status bar is Fusion-like');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
