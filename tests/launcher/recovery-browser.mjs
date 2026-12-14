import assert from 'node:assert/strict';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import { QUICK } from '../m2/shell-selectors.mjs';
import { createXYSketch } from '../m3/M3BrowserHarness.mjs';

const home = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const errors = [];
context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
const save = p => p.locator(QUICK + ' [data-command-id="system.save"]').first().click();

async function open(url) {
  const page = await context.newPage();
  await page.goto(url);
  await page.locator('.cad-app').waitFor();
  return page;
}

try {
  const a = await context.newPage();
  await a.goto(home);
  await a.getByRole('button', { name: 'Создать проект — Компас', exact: true }).click();
  const create = a.getByRole('dialog', { name: 'Создать проект · Компас' });
  await create.getByRole('textbox', { name: 'Название проекта' }).fill('Два варианта');
  await create.getByRole('button', { name: 'Создать и открыть' }).click();
  await a.locator('.cad-app').waitFor();
  const url = a.url();
  const key = 'asa-cad-local-project:' + new URL(url).pathname.split('/').at(-1) + ':state';
  const state = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const b = await open(url);
  await createXYSketch(a);
  await save(a);
  await a.waitForFunction(k => JSON.parse(localStorage.getItem(k)).revision === 1, key);
  const saved = await state(a);
  await createXYSketch(b);
  const pendingId = await b.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(pendingId && pendingId !== JSON.parse(saved.serializedDocument).sketches[0].id);
  await save(b);
  await b.getByText(/revision conflict|конфликт/i).first().waitFor();
  assert.deepEqual(await state(b), saved);
  await b.close();

  // An editor already open before the conflict must not silently replace it either.
  const prompt = p => p.getByRole('dialog', { name: 'Остались несохранённые изменения' });
  await save(a);
  await prompt(a).getByRole('button', { name: 'Позже' }).click();
  assert.deepEqual(await state(a), saved);
  await a.close();

  const reopened = await open(url);
  await prompt(reopened).waitFor();
  await reopened.screenshot({ path: 'artifacts/launcher-browser/recovery.png' });
  await reopened.keyboard.press('Escape');
  await save(reopened);
  await prompt(reopened).waitFor();
  assert.deepEqual(await state(reopened), saved);
  // Only the fresh copy is out of quota. The source must stay available after another reopen.
  await reopened.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith('asa-cad-local-project:') && !this.getItem(k)) throw new DOMException('Нет места', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  });
  const copy = p => prompt(p).getByRole('button', { name: 'Создать копию' }).click();
  await copy(reopened);
  await prompt(reopened).getByRole('alert').filter({ hasText: /Нет места/ }).waitFor();
  assert.deepEqual(await state(reopened), saved);
  await reopened.close();

  const last = await open(url);
  await copy(last);
  await prompt(last).waitFor({ state: 'detached' });
  assert.deepEqual(await state(last), saved);
  const copies = await last.evaluate(k => Object.keys(localStorage)
    .filter(x => x !== k && x.startsWith('asa-cad-local-project:') && x.endsWith(':state')), key);
  assert.equal(copies.length, 1);
  const copyId = copies[0].split(':')[1];
  const restored = await open(new URL('cad/kompas/' + copyId, home).href);
  await restored.locator('.cad-app[data-sketch-count="1"]').waitFor();
  const doc = await restored.evaluate(k => JSON.parse(JSON.parse(localStorage.getItem(k)).serializedDocument), copies[0]);
  assert.equal(doc.sketches[0].id, pendingId);
  assert.match(doc.title, /восстановлено/);
  await save(last);
  await last.waitForFunction(k => JSON.parse(localStorage.getItem(k)).revision === 2, key);
  assert.equal((await state(last)).serializedDocument, saved.serializedDocument);
  assert.deepEqual(errors, []);
  console.log('PASS local conflict, protected recovery, quota failure and separate copy');
} finally { await browser.close(); }
