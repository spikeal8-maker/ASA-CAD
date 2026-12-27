import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import { receiveDiagnostic } from './lab-diagnostic-receiver.mjs';

// Exercise the real compiled bundle. No test server or authenticated portal.
const dist = path.resolve(process.env.ASA_CAD_DIST ?? 'dist/asa');
const baseURL = 'https://cad-diagnostics.invalid';
const fixture = JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json', import.meta.url)));
const { project, draft } = structuredClone(fixture.open.response);
project.id = draft.projectId = 'private-project';
project.title = 'private-project-title';
const requests = [], attempts = [], delivered = [], errors = [], outside = [];
const responseId = '790462c7-c8b4-45f1-beba-6c8c0eb8c362';
const sessionKey = 'asa-cad:diagnostics:v1';
const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {});
try {
  const page = await browser.newPage({baseURL});
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.clock.install({time:Date.now()-60000});
  await page.clock.pauseAt(Date.now());
  let offline = true;
  await page.route('**/*', async route => {
    const req = route.request(), {origin, pathname} = new URL(req.url());
    if (origin === 'https://other.invalid') {
      outside.push(req.headers());
      return route.fulfill({status:403,headers:{'Access-Control-Allow-Origin':baseURL}});
    }
    if (origin !== baseURL) return route.abort();
    if (pathname === '/api/diagnostics/client') {
      assert.equal(req.headers().referer, undefined);
      assert.doesNotMatch(req.postData(), /private|password|token|document|stack|\/api|\.invalid/i);
      attempts.push(req.postDataJSON());
      if (attempts.length === 1) return route.fulfill({status:429,headers:{'Retry-After':'4'}});
      return receiveDiagnostic(route,delivered);
    }
    if (pathname.startsWith('/api/')) {
      requests.push(req.headers());
      if (pathname === '/api/class-join/me') return route.fulfill({json:{authenticated:true,student:{seatId:'private-id'}}});
      if (pathname === '/api/projects/' + project.id) return offline
        ? route.fulfill({status:503,headers:{'x-request-id':responseId},json:{error:{message:'private-http-error'}}})
        : route.fulfill({json:{project,draft}});
      if (pathname === '/api/projects/failure') return route.abort();
      if (pathname === '/api/projects/unauthorized') return route.fulfill({status:401,headers:{'x-request-id':'private-id'}});
      errors.push(pathname);
      return route.abort();
    }
    if(pathname.startsWith('/assets/avatars/') || pathname.endsWith('favicon.ico')) return route.fulfill({status:204});
    const name = pathname === '/' || pathname.startsWith('/cad/projects/') ? 'index.html' : pathname.slice(1);
    if (!/^[\w./-]+$/.test(name) || name.includes('..')) return route.abort();
    return route.fulfill({path:path.join(dist,name),headers:{
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
    }});
  });
  const inject = () => page.evaluate(() => {
    window.dispatchEvent(new ErrorEvent('error', {message:'private-error',error:new TypeError('private-value'),
      filename:'private.js',lineno:13,colno:7}));
  });
  await page.goto('/');
  await inject();
  await page.clock.fastForward(120000);
  assert.deepEqual([requests,attempts], [[],[]], 'standalone mode must never contact ASA Lab');

  const pending = page.waitForResponse(r => r.url().endsWith('/api/diagnostics/client') && r.status() === 429);
  await page.goto('/cad/projects/' + project.id + '?editor=vassalite&token=private');
  await pending;
  await page.waitForFunction(key => {
    const saved = JSON.parse(sessionStorage.getItem(key));
    return saved?.retryAt > Date.now() && saved.events.some(e => e.code === 'editor_start_failed');
  }, sessionKey);
  const first = attempts[0];
  assert.equal(first.operation,'project_read');
  assert.equal(first.relatedRequestId,responseId);
  assert.equal(first.httpStatus,503);
  assert.ok(requests.some(r => r['x-asa-client-attempt-id'] === first.clientAttemptId &&
    r['x-asa-diagnostic-instance'] === first.instanceId && r['x-asa-diagnostic-module'] === first.module));

  // Malformed persisted events must not become an arbitrary data channel.
  await page.evaluate(key => {
    const state = JSON.parse(sessionStorage.getItem(key));
    state.events.unshift({...state.events[0], unexpected:'private-model'});
    sessionStorage.setItem(key,JSON.stringify(state));
  },sessionKey);
  offline = false;
  await page.reload();
  await page.locator('.a3-editor[data-recompute-status="clean"]').waitFor();
  await page.clock.fastForward(3999);
  assert.equal(attempts.length,1);
  await page.clock.fastForward(1001);
  const drained = () => page.waitForFunction(key => !sessionStorage.getItem(key), sessionKey);
  await drained();
  assert.equal(attempts.length,3);
  assert.deepEqual(delivered[0], first, 'retry after reload must preserve event ID, revision and occurrence time');
  assert.equal(delivered[1].code, 'editor_start_failed');

  for(let i = 0; i < 6; i++) await inject();
  await page.evaluate(async () => {
    const reason = new Error('private-user');
    window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),reason}));
    window.dispatchEvent(new CustomEvent('asa-live-error',{detail:'private-command'}));
    const canvas = document.body.appendChild(document.createElement('canvas'));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.remove();
    const response = await fetch(new Request('/api/projects/unauthorized', {method:'PUT',
      headers:{'x-custom':'preserved'}, body:'private-model'}));
    if(response.status !== 401) throw Error('HTTP response changed');
    await fetch('/api/projects/failure').then(() => { throw Error('expected rejection'); },() => {});
    await fetch('https://other.invalid/api/projects/example');
  });
  await page.clock.fastForward(10000);
  await drained();
  assert.equal(outside.length,1);
  assert.ok(outside.every(h => !Object.keys(h).some(k => k.startsWith('x-asa-'))));
  assert.ok(requests.some(r => r['x-custom'] === 'preserved'));
  const burst = delivered.filter(e => e.code === 'window_error');
  assert.deepEqual(burst.map(e => e.repetitionCount),[1,5]);
  assert.ok(burst.every(e => e.line === 13 && e.column === 7 && e.exception.kind === 'TypeError'));
  assert.ok(delivered.some(e => e.code === 'render_failed'));
  assert.ok(delivered.some(e => e.code === 'editor_runtime_error' && e.category === 'runtime'));
  assert.ok(delivered.some(e => e.code === 'unhandled_rejection' && e.exception.kind === 'Error'));
  assert.ok(delivered.some(e => e.failureKind === 'network' && e.operation === 'project_read'));
  assert.ok(delivered.some(e => e.httpStatus === 401 && !e.relatedRequestId && e.operation === 'project_save'));
  assert.equal(new Set(delivered.map(e => e.eventId)).size,delivered.length);
  assert.equal(new Set(requests.map(h => h['x-asa-client-attempt-id'])).size,requests.length);
  assert.equal(attempts.length,10, 'no diagnostics recursively emitted for the 429 or cross-origin response');
  assert.deepEqual(errors,[]);
  console.log('PASS ASA Lab diagnostics, request context, redaction, aggregation, retry after reload and local isolation');
} finally { await browser.close(); }
