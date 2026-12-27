import assert from 'node:assert/strict';
import { receiveDiagnostic } from './lab-diagnostic-receiver.mjs';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').origin;
const fixture = JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json', import.meta.url)));
const browser = await chromium.launch();
try {
  for (const phone of [false, true]) {
    const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone });
    page.setDefaultTimeout(15000);
    await page.clock.install({ time: Date.now() - 60000 });
    await page.clock.pauseAt(Date.now());
    const advance = milliseconds => page.clock.fastForward(milliseconds);
    const { draft, project } = structuredClone(fixture.open.response);
    const title = draft.document.title;
    project.title = 'Переименовано в ASA Lab';
    const path = '/api/projects/' + project.id;
    const errors = [], writes = [], cards = [], diagnostics = [];
    const first = Promise.withResolvers(), release = Promise.withResolvers();
    let interrupt = false, interruptSession = false, loseReply = false;
    page.on('pageerror', reason => errors.push(reason.message));
    page.on('dialog', async dialog => { errors.push(dialog.type()); await dialog.dismiss(); });
    // This fixture owns only the CAD page. End at a static portal so the
    // next application's startup traffic cannot hit the mock project API.
    await page.route(origin + '/', route => route.fulfill({
      contentType: 'text/html', body: '<title>ASA Lab</title><main>Projects</main>',
    }));
    await page.route('**/api/**', async route => {
      const req = route.request(), target = new URL(req.url()).pathname;
      if (target === '/api/diagnostics/client') return receiveDiagnostic(route, diagnostics);
      if (target === '/api/class-join/me') {
        if (interruptSession) {
          interruptSession = false;
          return phone ? route.fulfill({status: 429, headers:{'Retry-After':'90'}}) : route.abort();
        }
        return route.fulfill({ json: { authenticated: false } });
      }
      if (target === '/api/auth/me') return route.fulfill({ json: { authenticated: true, user: { id: 'user', displayName:'Алексей' } } });
      if (target === '/api/account/avatar') return route.fulfill({ json: { avatarDataUrl:null } });
      if (target === path && req.method() === 'GET') return route.fulfill({ json: { project, draft } });
      if (target === path + '/snapshot' && req.method() === 'PUT') {
        cards.push(req.postDataJSON());
        return route.fulfill({ json: {} });
      }
      if (target === path + '/draft' && req.method() === 'PUT') {
        const data = req.postDataJSON();
        writes.push(data);
        if (writes.length === 1) { first.resolve(); await release.promise; }
        if (interrupt) {
          interrupt = false;
          return phone ? route.fulfill({ status: 429, headers: { 'Retry-After': '90' },
            json: { error: { code: 'too_many_requests' } } }) : route.abort();
        }
        if (data.baseRevision !== draft.revision) {
          return route.fulfill({ status: 409, json: { error: { code: 'project_revision_conflict' } } });
        }
        draft.document = data.document;
        draft.revision++;
        if (loseReply) { loseReply = false; return route.abort(); }
        return route.fulfill({ json: { draft } });
      }
      errors.push(target);
      return route.abort();
    });
    const hit = loc => phone ? loc.tap() : loc.click();
    const press = name => hit(page.getByRole('button', {name, exact: true}));
    const ready = count => page.locator('.a3-editor[data-recompute-status="clean"][data-feature-count="' + count + '"]').waitFor({ timeout: 60000 });
    const saved = () => page.locator('.a3-editor[data-document-dirty=false]').waitFor();
    const next = () => page.waitForResponse(r => r.url().endsWith('/draft') && r.status() === 200);
    await page.goto(origin + '/cad/projects/' + project.id + '?editor=vassalite&returnTo=%2Fprojects');
    await ready(0);
    await saved();
    await page.getByTitle(project.title, {exact:true}).waitFor();
    await advance(120000);
    assert.deepEqual(writes, [], 'opening cannot save a placeholder');
    await press('Деталь');
    await press('Брусок');
    await press('Добавить');
    await ready(1);
    await advance(30000);
    await press('Закрыть параметры');
    await press('Круглое отверстие');
    await press('Вырезать');
    await ready(2);
    await advance(29999);
    await press('Отменить');
    await ready(1);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(writes.length, 0, 'no early save, including on tab changes');
    await advance(1);
    await Promise.race([first.promise, page.waitForTimeout(12000)]);
    assert.equal(writes.length, 1, 'edits and recomputes cannot postpone the first minute');
    const editor = page.locator('.part-editor-select');
    await editor.selectOption('fusion');
    await page.getByText(project.title, {exact:false}).first().waitFor();
    await editor.selectOption('kompas');
    await page.getByText(project.title, {exact:false}).first().waitFor();
    await editor.selectOption('vassalite');
    await ready(1);
    const card = page.waitForRequest(r => r.url().endsWith('/snapshot'));
    // An edit during a PUT must stay dirty and be saved against its new revision.
    await press('Отменить');
    await ready(0);
    await press('Сохранить');
    assert.equal(writes.length, 1, 'manual save joins the active write');
    release.resolve();
    await card;
    await advance(59999);
    assert.equal(writes.length, 1);
    await advance(1);
    await saved();
    assert.deepEqual(writes.map(w => w.document.features.length), [1, 0]);
    assert.deepEqual(writes.map(w => w.baseRevision), [7, 8]);
    assert.equal(cards[0].sourceRevision, 8);
    assert.match(cards[0].imageDataUrl, /^data:image\/(webp|png);base64,/);
    const thumbnail = await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let red = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > pixels[i + 1] + 50) red++;
      return {width: image.width, height: image.height, red};
    }, cards[0].imageDataUrl);
    assert.deepEqual([thumbnail.width, thumbnail.height], [420, 280]);
    assert.ok(thumbnail.red > 100, 'the revision card must contain the red solid, not an empty canvas');
    assert.equal(draft.document.features.length, 0);
    await advance(120000);
    assert.equal(writes.length, 2, 'no writes while clean');
    // A lost write or rate limit must retry with the same key and no new edit.
    interrupt = true;
    await press('Повторить');
    await ready(1);
    await advance(60000);
    await page.getByText('Изменения пока не сохранены на сервере.', {exact:false}).waitFor({state:'attached'});
    if (!phone) await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await advance(phone ? 89999 : 59999);
    assert.equal(writes.length, 3, 'honor the minute and Retry-After');
    const response = next();
    await advance(1);
    await response;
    await saved();
    assert.deepEqual(writes[2], writes[3]);
    assert.ok(diagnostics.some(e => e.code === 'autosave_failed' && e.phase === 'save' && e.operation === 'project_save'));
    assert.ok(diagnostics.some(e => e.code === 'request_failed' && e.operation === 'project_save' &&
      e.method === 'PUT' && (phone ? e.httpStatus === 429 : e.failureKind === 'network')));
    assert.equal(draft.revision, 10);
    assert.equal(draft.document.title, title);
    assert.ok(writes.every(w => Object.keys(w).sort().join(',') === 'baseRevision,document,mutationId'));
    project.title = 'После переименования';
    await page.reload();
    await ready(1);
    await page.getByTitle(project.title, {exact:true}).waitFor();
    assert.equal(writes.length, 4);
    // The response is lost after acceptance. Undoing that change returns
    // to the last known clean document, but the server already moved on.
    loseReply = true;
    if (await page.getByRole('button',{name:'Закрыть параметры'}).isVisible()) await press('Закрыть параметры');
    await press('Круглое отверстие');
    await press('Вырезать');
    await ready(2);
    await advance(60000);
    await page.getByText('Изменения пока не сохранены на сервере.', {exact:false}).waitFor({state:'attached'});
    assert.equal(draft.document.features.length, 2);
    await press('Отменить');
    await ready(1);
    await advance(59999);
    assert.equal(writes.length, 5);
    assert.equal(await page.locator('.a3-editor').getAttribute('data-document-dirty'), 'true');
    await advance(1);
    await saved();
    assert.equal(writes.length, 6);
    assert.equal(writes[5].baseRevision, 11);
    assert.equal(draft.document.features.length, 1);
    // Old CAD formats require a confirmed save, even after the first edit.
    draft.document = { ...fixture.open.response.draft.document, schemaVersion: 3 };
    draft.revision++;
    await page.reload();
    await ready(0);
    await press('Деталь');
    await press('Брусок');
    await press('Добавить');
    await ready(1);
    await advance(120000);
    assert.equal(writes.length, 6);
    assert.equal(draft.document.schemaVersion, 3);
    interruptSession = true;
    await press('Сохранить');
    await page.getByText('Обновление формата не подтверждено.', {exact:false}).waitFor({state:'attached'});
    await advance(120000);
    assert.equal(writes.length, 6, 'migration still requires an explicit save');
    await press('Сохранить');
    await saved();
    assert.equal(draft.document.schemaVersion, 4);
    assert.equal(writes.length, 7);
    await press('Отменить');
    await ready(0);
    interruptSession = true;
    await advance(60000);
    await page.getByText('Изменения пока не сохранены на сервере.', {exact:false}).waitFor({state:'attached'});
    assert.equal(writes.length, 7, 'a failed actor check cannot send a draft');
    if (phone) {
      await advance(89999);
      assert.equal(writes.length, 7, 'respect Retry-After on session verification');
    }
    await hit(page.locator('.a3-home'));
    await page.getByRole('button', {name:'Остаться'}).waitFor();
    await advance(90000);
    assert.equal(writes.length, 7, 'never write through an open leave dialog');
    if (!phone) {
      draft.revision++;
      draft.document.title = 'Параллельная правка';
      const conflict = page.getByRole('dialog', {name: 'Две версии проекта'});
      await press('Остаться');
      await advance(1000);
      await conflict.waitFor();
      assert.equal(writes.length, 8);
      assert.equal(writes[7].baseRevision, draft.revision - 1);
      assert.equal(draft.document.title, 'Параллельная правка');
      await press('Позже');
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await advance(120000);
      assert.equal(writes.length, 8, 'a conflict cannot silently retry');
      assert.equal(await conflict.count(), 0);
      await hit(page.locator('.a3-home'));
    }
    await press('Выйти без сохранения');
    await page.waitForURL(origin + '/#/projects');
    assert.equal(writes.length, phone ? 7 : 8);
    assert.equal(draft.document.features.length, 1);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS minute CAD autosave, shell switch, in-flight Undo, revisioned image and retry', viewport);
  }
} finally { await browser.close(); }
