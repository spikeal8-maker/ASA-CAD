import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin=new URL(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/').origin;
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  const requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  const portal=origin+'/portal-fixture';
  await page.route(portal,r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
    <html lang="ru"><meta charset="utf-8"><title>Projects</title>
    <script src="/cad/choose-editor.js"></script>
    <button id="start" onclick="chooseAsaCadEditor().then(mode=>document.body.dataset.result=String(mode))">+ 3D-модель</button></html>`}));
  await page.goto(portal);
  assert.equal(await page.evaluate(()=>typeof window.chooseAsaCadEditor),'function',
    'The portal must load /cad/choose-editor.js from the CAD asset mount');
  const open=()=>page.locator('#start').click();
  const modal=page.locator('dialog.lab-chooser:modal');
  const check=async()=>{
    await modal.waitFor();
    await modal.locator('.editor-screen img').evaluateAll(list=>Promise.all(list.map(img=>img.decode())));
    const size=await modal.evaluate(el=>[el.clientWidth,el.scrollWidth,el.clientHeight,el.scrollHeight]);
    assert.ok(size[0]>=size[1]-1&&size[2]>=size[3]-1,JSON.stringify({size,view:page.viewportSize()}));
    const choices=await modal.locator('.editor-screen').evaluateAll(list=>list.map(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth;
    }));
    assert.deepEqual(choices,[true,true,true]);
  };
  for(const [width,height] of [[1440,900],[820,740],[390,844],[360,640],[320,568],[568,320]]){
    await page.setViewportSize({width,height});
    await open();await check();
    assert.equal(page.url(),portal);
    await page.keyboard.press('Escape');
    await modal.waitFor({state:'detached'});
    assert.equal(await page.locator('body').getAttribute('data-result'),'null');
  }
  for(const mode of ['kompas','fusion','vassalite']){
    await open();
    await modal.locator('[data-editor='+mode+']').click();
    await modal.waitFor({state:'detached'});
    assert.equal(await page.locator('body').getAttribute('data-result'),mode);
  }
  assert.ok(!requests.some(url=>/\.wasm|\/api\/|\/app\./.test(url)),requests.join(' '));
  assert.deepEqual(errors,[]);
  await page.goto(origin);
  for(const [width,height] of [[1440,900],[390,844],[320,568]]){
    await page.setViewportSize({width,height});
    await page.locator('.asa-launcher-modes').waitFor();
    const bottom=await page.locator('.asa-launcher-modes').evaluate(el=>el.getBoundingClientRect().bottom);
    assert.ok(bottom<=height,JSON.stringify({width,height,bottom}));
    await page.locator('.quick-model').click();await check();
    await page.screenshot({path:'artifacts/launcher-browser/plus-'+width+'.png'});
    await page.getByRole('button',{name:'Закрыть выбор редактора'}).click();
    await modal.waitFor({state:'detached'});
  }
  await page.locator('.quick-model').click();
  await modal.locator('[data-editor=fusion]').click();
  await page.getByLabel('Название проекта',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS portal modal, no navigation, single-screen choices 320px to 1440px');
} finally {await browser.close();}
