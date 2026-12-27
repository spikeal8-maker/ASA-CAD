import assert from 'node:assert/strict';
import { receiveDiagnostic } from './lab-diagnostic-receiver.mjs';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin = new URL(process.env.ASA_CAD_SHELL_URL).origin;
const { open } = JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json', import.meta.url)));
const { draft, project } = structuredClone(open.response);
draft.document.metadata.cadEditor = 'vassalite';
const original = structuredClone(draft.document);
const endpoint = '/api/projects/' + project.id;
const url = origin + '/cad/projects/' + project.id;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], writes = [];
  let seat = 'first-seat', authorized = true;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path === '/api/diagnostics/client') return receiveDiagnostic(route);
    if (path === '/api/class-join/me') return route.fulfill({ json: { authenticated: true, student: { seatId: seat } } });
    if (!authorized) return route.fulfill({ status: 401, json: { error: { code: 'unauthorized' } } });
    if (path === endpoint && req.method() === 'GET') return route.fulfill({ json: { project, draft } });
    if (path === endpoint + '/snapshot' && req.method() === 'PUT') {
      assert.equal(req.postDataJSON().sourceRevision, draft.revision);
      return route.fulfill({ json: {} });
    }
    if (path === endpoint + '/draft' && req.method() === 'PUT') {
      const body = req.postDataJSON();
      writes.push(body);
      if (body.baseRevision !== draft.revision) {
        return route.fulfill({ status: 409, json: { error: { code: 'project_revision_conflict' } } });
      }
      draft.document = body.document;
      draft.revision++;
      return route.fulfill({ json: { draft } });
    }
    errors.push(path);
    await route.abort();
  });
  const save = () => page.locator('.a3-editor [data-command-id="system.save"]').click();
  const dialog = page.getByRole('dialog', { name: 'Две версии проекта' });
  const enter = async () => {
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('.cad-app').waitFor();
  };
  await enter();
  draft.document.title = 'Новая серверная версия';
  draft.revision++;
  await save();
  await dialog.waitFor();
  await dialog.getByText('Позже').click();
  seat = 'second-seat';
  await enter();
  assert.equal(await dialog.count(), 0);
  await page.goto(origin);
  const download = async button => {
    const result = page.waitForEvent('download');
    await button.click();
    return JSON.parse(await readFile(await (await result).path(), 'utf8'));
  };
  const backup = await download(page.getByRole('button', { name: 'Скачать резервную копию' }));
  assert.deepEqual(backup.recovery.records, []);
  assert.ok(!JSON.stringify(backup).includes(original.documentId));
  assert.ok(!JSON.stringify(backup).includes('first-seat'));
  seat = 'first-seat';
  await enter();
  await dialog.waitFor();
  authorized = false;
  const copy = dialog.getByText('Скачать копию');
  await copy.click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await dialog.getByText(/Файл сохранён/).count(), 0);
  authorized = true;
  assert.deepEqual(await download(copy), original);
  assert.equal(writes.length, 1);
  await dialog.getByText('Файл сохранён, продолжить').click();
  await dialog.waitFor({ state: 'detached' });
  const saved = page.waitForResponse(r => r.url().endsWith('/draft') && r.status() === 200);
  await save();
  await saved;
  assert.deepEqual(writes.map(item => item.baseRevision), [7, 8]);
  assert.equal(draft.document.title, 'Новая серверная версия');
  assert.equal(draft.revision, 9);
  assert.deepEqual(errors, []);
  console.log('PASS hosted reload, seat isolation, local backup, revoked access, verified download and resume');
} finally {
  await browser.close();
}
