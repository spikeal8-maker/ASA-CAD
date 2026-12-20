import { checkKompasFaceSketch } from './kompas-face-sketch.mjs';
import { checkSideCut } from './side-cut.mjs';
import { checkFullRound } from './full-round.mjs';
import { checkDraftAngle } from './draft-angle.mjs';
import { checkEdgeTools } from './edge-tools.mjs';
import { checkKompasSolids } from './kompas-solids.mjs';
import { checkPanelControls } from './panel-controls.mjs';
import { checkKompasSketch } from './kompas-sketch-tools.mjs';
import { checkKompasRevolve } from './kompas-revolve.mjs';
import { checkKompasHoles } from './kompas-holes.mjs';
import { checkSavePart } from './save-part.mjs';
import { checkAsaTabs } from './asa-tabs.mjs';
import assert from 'node:assert/strict';
import { checkMeasurements } from './kompas-measure.mjs';
import { checkRoundWire } from './kompas-wireframe.mjs';
import { checkKompasPlanes } from './kompas-planes.mjs';
import { checkFloatingBrowser } from './fusion-browser.mjs';
import { checkBodyGuides } from './body-guides.mjs';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const baseURL = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const browser = await chromium.launch();
async function run(phone) {
  const viewport = phone ? {width:390,height:844} : {width:1440,height:900};
  const page = await browser.newPage({viewport, hasTouch:phone, isMobile:phone});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(30000);
  const hit = loc=>phone ? loc.tap() : loc.click();
  const button = name=>page.getByRole('button',{name,exact:true});
  const click = name=>hit(button(name));
  const tab = name=>page.getByRole('tab',{name,exact:true});
  const selector = page.locator('.part-editor-select');
  const mode = async name=>{
    await selector.selectOption(name);
    await page.locator('.asa-editor-root[data-mode='+name+']').waitFor();
  };
  const action = id=>hit(page.locator((phone?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.'+id+'"]').first());
  const sheet = page.locator('.kd-canvas'), view = page.getByTestId('cad-viewport');
  const ready = ()=>page.locator('[data-testid="cad-viewport"][data-bounds*=","] canvas').waitFor({timeout:90000});
  const source = tab('Ступенчатая опора'), part = tab('Ступенчатая опора — Деталь'), copy = tab('Рабочий лист');
  const id = ()=>page.url().split('/').pop();
  const stored = key=>page.evaluate(k=>{
    const record = JSON.parse(localStorage.getItem('asa-cad-local-project:'+k+':state'));
    return {doc:JSON.parse(record.serializedDocument),revision:record.revision};
  },key);
  const pose = ()=>view.evaluate(el=>[el.dataset.cameraPosition,el.dataset.cameraTarget,el.dataset.cameraUp].join(',').split(',').map(Number));
  const equalPose = async expected=>{
    const actual = await pose();
    assert.ok(expected.length===9 && expected.every((n,i)=>Math.abs(n-actual[i])<1e-3), JSON.stringify({expected,actual}));
  };
  const snap = async name=>{
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
    await page.screenshot({path:'artifacts/launcher-browser/'+(phone?'phone':'desktop')+'-'+name+'.png'});
  };
  try {
    await page.goto(baseURL);
    await hit(page.locator('.workshop-lessons button').filter({hasText:'Ступенчатая опора'}));
    await sheet.waitFor();
    const sourceId = id();
    await mode('fusion');
    assert.equal(id(),sourceId);
    assert.equal(await selector.locator('option').count(),2);
    await hit(page.locator('.kd-viewbar .kd-to-part'));
    await click('По проекциям');
    const dlg = page.locator('dialog.kd-solid');
    await hit(dlg.locator('summary'));
    const front = dlg.locator('.kd-cut').filter({hasText:'· Спереди ·'});
    await front.getByLabel(/Способ выреза/).selectOption('blind');
    await front.getByLabel(/Глубина выреза/).fill('7');
    await click('Построить 3D');
    await ready();
    await click('Создать в новой вкладке');
    await dlg.waitFor({state:'detached'});
    await ready();
    const partId = id(), before = await stored(partId);
    assert.equal(await selector.inputValue(),'fusion');
    await checkBodyGuides(page,hit);
    await checkFloatingBrowser(page,hit,phone,snap);
    await hit(page.locator('.live-navigation [aria-label="Приблизить"]'));
    if(!phone) {
      const box = await view.boundingBox();
      await page.mouse.move(box.x+box.width*.52,box.y+box.height*.5);
      await page.mouse.down({button:'right'});
      await page.mouse.move(box.x+box.width*.59,box.y+box.height*.44,{steps:8});
      await page.mouse.up({button:'right'});
    }
    await snap('shared-model');
    await mode('kompas');
    await ready();
    await checkKompasPlanes(page,hit,phone,snap);
    const expected = await pose();
    await mode('fusion');
    await ready();
    await equalPose(expected);
    assert.deepEqual(await stored(partId),before);
    const search = page.locator('.live-search');
    await search.fill('чертеж из детали');
    await hit(page.locator('.live-search-results [data-command-id="part.createDrawing"]'));
    await click('Отмена');
    await mode('kompas');
    await ready();
    await click('Чертёж из детали');
    const preview = page.locator('dialog.part-sheet');
    await preview.getByLabel('Название чертежа').fill('Рабочий лист');
    for(const layout of ['front','top','left','iso','standard']){
      await preview.getByLabel('Виды').selectOption(layout);
      assert.ok(await preview.locator('polyline').count()>0);
    }
    await snap('make-sheet');
    await click('Создать чертёж');
    await sheet.waitFor();
    const copyId = id(), first = await stored(copyId);
    assert.ok(first.doc.sheets[0].entities.length>3);
    assert.notEqual(first.doc.documentId,(await stored(sourceId)).doc.documentId);
    await snap('three-views');
    const second = button('Лист 2 · A4');
    await click('Добавить лист');
    await second.waitFor();
    await mode('fusion');
    await second.waitFor();
    await hit(part);
    await ready();
    assert.equal(await selector.inputValue(),'kompas');
    await equalPose(expected);
    await checkAsaTabs({page,phone,mode,hit,part,snap,ready,expected,equalPose});
    await mode('fusion');
    await ready();
    await hit(copy);
    await sheet.waitFor();
    await second.waitFor();
    assert.equal(await selector.inputValue(),'fusion');
    await action('undo');
    await second.waitFor({state:'hidden'});
    await mode('kompas');
    await action('redo');
    await second.waitFor();
    await action('save');
    await page.locator('.kd-title[data-document-dirty="false"]').waitFor();
    assert.equal((await stored(copyId)).doc.sheets.length,2);
    await hit(source);
    await sheet.waitFor();
    const q = await page.locator('[data-model]').evaluate(g=>{
      const v=new DOMPoint(149,153).matrixTransform(g.getScreenCTM());
      return [v.x,v.y];
    });
    if(phone)await page.touchscreen.tap(...q);else await page.mouse.click(...q);
    if(phone&&!await page.locator('.kd-panel').isVisible())await hit(page.getByLabel('Параметры',{exact:true}).first());
    const radius = page.locator('.kd-panel').getByLabel('Радиус',{exact:true});
    await radius.fill('6');
    await mode('kompas');
    assert.equal(await radius.inputValue(),'6');
    await click('Применить');
    if(phone&&await page.locator('.kd-panel').isVisible())await click('К листу');
    await action('save');
    await page.locator('.asa-link-report').filter({hasText:'Перестроено'}).waitFor({timeout:90000});
    const after = await stored(partId);
    assert.ok(after.revision>before.revision);
    assert.equal(after.doc.documentId,before.doc.documentId);
    assert.ok(after.doc.sketches.flatMap(s=>s.entities).some(e=>e.type==='circle'&&e.data.diameter===12));
    await snap('linked-hole');
    await page.reload();
    await sheet.waitFor();
    await hit(part);
    await ready();
    assert.equal(await selector.inputValue(),'fusion');
    assert.equal(id(),partId);
    await click('Закрыть Рабочий лист');
    await copy.waitFor({state:'detached'});
    assert.equal((await stored(copyId)).doc.sheets.length,2);
    await checkSavePart({page,hit,phone,mode,ready,id,stored,tab,snap});
    assert.deepEqual(errors,[]);
    console.log('KOMPAS ↔ Fusion PASS',viewport);
  } finally { await page.close(); }
}
try {
  await run(false);
  await run(true);
  await checkSideCut(browser);
  for (const phone of [false, true]) {
    await checkKompasHoles(browser, phone);
    await checkKompasSketch(browser, phone);
    await checkKompasFaceSketch(browser, phone);
    await checkKompasRevolve(browser, phone);
    await checkKompasSolids(browser, phone);
    await checkEdgeTools(browser, phone);
    await checkFullRound(browser, phone);
    await checkDraftAngle(browser, phone);
    await checkPanelControls(browser, phone);
    await checkRoundWire(browser, phone);
    await checkMeasurements(browser, phone);
  }
}
finally { await browser.close(); }
await import('../m3/offset-face-browser.mjs');
