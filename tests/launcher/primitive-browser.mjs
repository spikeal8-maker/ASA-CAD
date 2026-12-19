import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const url = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/');
const browser = await chromium.launch();
const artifacts = 'artifacts/launcher-browser';
await mkdir(artifacts, {recursive:true});
const fixture = JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url)));
try {
  for (const phone of [false, true]) {
    const viewport = phone ? {width:390,height:844} : {width:1440,height:900};
    const page = await browser.newPage({viewport, hasTouch:phone, isMobile:phone});
    const errors = [], writes = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(20000);
    const button = name=>page.getByRole('button',{name,exact:true});
    const press = name=>phone ? button(name).tap() : button(name).click();
    const field = name=>page.getByRole('spinbutton',{name,exact:true});
    const built = n=>page.locator('.a3-editor[data-recompute-status="clean"][data-feature-count="'+n+'"]').waitFor({timeout:60000});
    const saved = ()=>page.locator('.a3-editor[data-document-dirty="false"]').waitFor();
    const canvas = page.locator('.a3-stage canvas');
    const {project,draft} = structuredClone(fixture.open.response);
    if (phone) {
      // Existing ASA Lab project contract, no access to a real account or a server.
      const path = '/api/projects/' + project.id;
      await page.route('**/api/**', async route=>{
        const req = route.request(), endpoint = new URL(req.url()).pathname;
        if (endpoint === '/api/class-join/me') return route.fulfill({json:{authenticated:true,student:{seatId:'seat'}}});
        if (endpoint === path && req.method() === 'GET') return route.fulfill({json:{project,draft}});
        if (endpoint === path + '/draft' && req.method() === 'PUT') {
          const body = req.postDataJSON();
          if (body.baseRevision !== draft.revision) errors.push('stale write');
          writes.push(body);
          draft.document = body.document;
          draft.revision++;
          return route.fulfill({json:{draft}});
        }
        if (endpoint === path + '/snapshot' && req.method() === 'PUT') return route.fulfill({json:{}});
        errors.push(endpoint);
        return route.abort();
      });
      await page.goto(new URL('/cad/projects/'+project.id+'?editor=vassalite',url).href);
    } else {
      await page.goto(url.href);
      await press('Создать проект — ASA 3D');
      await page.getByLabel('Название проекта',{exact:true}).fill('Монтажная пластина');
      await press('Создать и открыть');
    }
    await canvas.waitFor();
    assert.equal(await page.locator('.a3-tile').count(),16);
    await page.locator('.a3-tile img').first().waitFor();
    await press('В избранное · Брусок');
    await press('Избранное');
    assert.equal(await page.locator('.a3-tile').count(),1);
    await press('Избранное');
    await press('Линейка на плоскости');
    const mat = await canvas.boundingBox();
    for(const delta of [-24,24]) {
      const xy=[mat.x+mat.width/2+delta,mat.y+mat.height/2];
      if(phone) await page.touchscreen.tap(...xy); else await page.mouse.click(...xy);
    }
    assert.match(await button('Закрыть линейку').innerText(),/XY.*мм/);
    await press('Закрыть линейку');
    if (!phone) await button('Брусок').dragTo(canvas);
    else await press('Брусок');
    const grip = page.locator('[data-grip="height"]');
    await grip.waitFor();
    const bounds = await grip.boundingBox();
    const start = {x:bounds.x+bounds.width/2, y:bounds.y+bounds.height/2};
    if (phone) {
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...start, y:start.y-28}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await touch.detach();
    } else {
      await page.mouse.move(start.x,start.y);
      await page.mouse.down();
      await page.mouse.move(start.x,start.y-28,{steps:4});
      await page.mouse.up();
    }
    assert.ok(Number(await field('Высота Z').inputValue())>10);
    await field('Высота Z').fill('10');
    await press('В центр');
    await press('Добавить');
    await built(1);
    await press('Цвет тела');
    await press('#009fd7');
    await press('Закрыть параметры');
    await press('Круглое отверстие');
    await press('Сверху');
    await page.getByLabel('Шаг сетки').selectOption('5');
    const box = await canvas.boundingBox();
    const x = box.x + box.width/2 + Math.min(box.width,box.height)*.12, y = box.y + box.height/2;
    if (phone) await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    const offset = Number(await field('Центр X').inputValue());
    assert.ok(offset>0 && offset%5===0 && offset<24, 'placement on grid: '+offset);
    await field('Центр X').fill('90');
    await press('Вырезать');
    await built(1);
    await field('Центр X').fill(String(offset));
    await press('Вырезать');
    await built(2);
    await press('Отменить');
    await built(1);
    await press('Повторить');
    await built(2);
    await press('Сохранить');
    await saved();
    await page.reload({waitUntil:'networkidle'});
    await built(2);
    await canvas.waitFor();
    await press('Изометрия');
    assert.equal(await page.locator('.a3-actions i').evaluate(el=>el.style.background),'rgb(0, 159, 215)');
    await page.screenshot({path:artifacts+'/plate-'+(phone?'phone':'desktop')+'.png'});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    if (phone) {
      assert.equal(writes.length,1);
      assert.equal(draft.document.features[1].type,'cut-extrude');
      assert.equal(draft.document.sketches[1].entities[0].data.center[0],offset);
    } else {
      const file = page.waitForEvent('download');
      await press('Скачать деталь');
      const path = await (await file).path();
      const doc = JSON.parse(await readFile(path,'utf8'));
      assert.equal(doc.features[1].type,'cut-extrude');
      const old = page.url();
      await press('Открыть проект');
      await page.locator('input[type=file]').last().setInputFiles(path);
      await page.getByText('Открыть копию',{exact:false}).click();
      await page.waitForURL(next=>next.href !== old && next.pathname.includes('/cad/vassalite/'));
      await built(2);
      await press('Цвет тела');
      await press('#f5831f');
      await page.goto(old);
      await built(2);
      assert.equal(await page.locator('.a3-actions i').evaluate(el=>el.style.background),'rgb(0, 159, 215)');
    }
    await page.locator('.a3-sizes button').filter({hasText:'Диаметр'}).click();
    await field('Э2 · Диаметр').fill('9');
    await press('Применить');
    await page.locator('.a3-sizes button').filter({hasText:'9 мм'}).waitFor();
    await built(2);
    await page.close();
    console.log('PASS ASA 3D '+(phone?'touch hosted fixture':'desktop local'));
  }
} finally { await browser.close(); }
