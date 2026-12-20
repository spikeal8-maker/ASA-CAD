import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').origin;
const fixture = JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url)));
const browser = await chromium.launch();
try {
  for(const phone of [false,true]){
    const viewport = phone ? {width:390,height:844} : {width:1440,height:900};
    const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone});
    page.setDefaultTimeout(20000);
    const {draft,project} = structuredClone(fixture.open.response);
    const url = origin+'/cad/projects/'+project.id;
    const path = '/api/projects/'+project.id;
    const errors = [], writes = [], attempts = [];
    let loads = 0, failSave = false, failed = 0;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',async d=>{ errors.push(d.type()); await d.dismiss(); });
    await page.route('**/api/**',route=>{
      const req=route.request(), target=new URL(req.url()).pathname;
      if(target==='/api/class-join/me')return route.fulfill({json:{authenticated:true,student:{seatId:'seat'}}});
      if(target==='/api/projects' && req.method()==='POST'){
        attempts.push({key:req.headers()['idempotency-key'],body:req.postDataJSON()});
        if(attempts.length===1)return route.fulfill({status:503,json:{}});
        return route.fulfill({json:{created:true,project:{...project,id:'new-project'}}});
      }
      if(target===path&&req.method()==='GET'){loads++;return route.fulfill({json:{project,draft}});}
      if(target===path+'/draft'&&req.method()==='PUT'){
        if(failSave){ failed++;return route.fulfill({status:503,json:{}}); }
        const body=req.postDataJSON();
        if(body.baseRevision!==draft.revision) errors.push('stale revision');
        writes.push(body); draft.document=body.document; draft.revision++;
        return route.fulfill({json:{draft}});
      }
      if(target===path+'/snapshot'&&req.method()==='PUT')return route.fulfill({json:{}});
      errors.push(target);
      return route.abort();
    });
    const hit = loc=>phone ? loc.tap() : loc.click();
    const button = name=>hit(page.getByRole('button',{name,exact:true}));
    const editor = page.locator('.part-editor-select');
    const snap = async label=>{
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
      await page.screenshot({path:'artifacts/launcher-browser/lab-'+(phone?'phone':'desktop')+'-'+label+'.png'});
    };
    const ready = async (mode,count=1)=>{
      await page.locator('.asa-editor-root[data-mode="'+mode+'"] .cad-app[data-feature-count="'+count+'"][data-recompute-status="clean"]').waitFor({timeout:60000});
      assert.equal(await editor.inputValue(),mode);
      assert.equal(new URL(page.url()).searchParams.get('editor'),mode);
      assert.ok(await editor.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return r.x>=0 && r.right<=innerWidth+1 && el===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      }),mode);
    };
    const change = async mode=>{await editor.selectOption(mode);await ready(mode);};
    const back=phone?'/projects':'//invalid.example';
    await page.goto(url+'?editor=choose&returnTo='+encodeURIComponent(back));
    await page.locator('.lab-choices .editor-screen').first().waitFor();
    assert.equal(await page.locator('.lab-choices .editor-screen').count(),3);
    await page.evaluate(()=>sessionStorage.setItem('asa-cad:open-local-tabs:v1','["unrelated"]'));
    const pictures=page.locator('.lab-choices .editor-screen img');
    await pictures.evaluateAll(async imgs=>Promise.all(imgs.map(img=>img.decode())));
    assert.deepEqual(await pictures.evaluateAll(imgs=>imgs.map(img=>img.naturalWidth)),[1152,1152,1152]);
    await hit(page.locator('.editor-enlarge').nth(1));
    const zoom=page.locator('dialog.editor-lightbox[open] .editor-zoom');
    const width=(await zoom.boundingBox()).width;
    await hit(zoom);
    assert.ok((await zoom.boundingBox()).width>width);
    await hit(zoom);
    assert.equal((await zoom.boundingBox()).width,width);
    await button('Закрыть превью');
    await snap('choose');
    assert.equal(loads,0);
    await hit(page.locator('.lab-choices [data-editor=vassalite]'));
    await ready('vassalite',0);
    await button('Деталь');
    await button('Брусок');
    await button('Добавить');
    await ready('vassalite');
    const position=()=>page.getByTestId('cad-viewport').getAttribute('data-camera-position');
    const beforeZoom=await position();
    await button('Приблизить');
    await page.waitForFunction(start=>document.querySelector('[data-testid=cad-viewport]')?.dataset.cameraPosition!==start,beforeZoom);
    const zoomed=await position();
    await snap('model');
    await change('kompas');
    await snap('kompas');
    await change('fusion');
    await snap('fusion');
    if(!phone){
      await hit(page.locator('.live-quickbuttons [data-command-id="system.new"]'));
      const dialog=page.getByRole('dialog',{name:'Новая модель в ASA Lab'});
      await dialog.waitFor();
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+s');
      assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'),'1');
      assert.equal(writes.length,0);
      failSave=true;
      await button('Сохранить и создать');
      await dialog.getByRole('alert').waitFor();
      assert.equal(attempts.length,0);
      assert.equal(failed,1);
      await button('Отмена');
      failSave=false;
    }
    await change('vassalite');
    await page.getByTestId('cad-viewport').locator('canvas').waitFor();
    assert.equal(await position(),zoomed);
    await button('Отменить');
    await ready('vassalite',0);
    await button('Повторить');
    await ready('vassalite');
    assert.equal(writes.length,0);
    assert.equal(loads,1);
    await hit(page.locator('.a3-home'));
    await button('Остаться');
    await button('Сохранить');
    await page.locator('.a3-editor[data-document-dirty=false]').waitFor();
    assert.equal(writes.length,1);
    await change('fusion');
    await page.reload();
    await ready('fusion');
    assert.equal(loads,2);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('asa-cad:open-local-tabs:v1')),'["unrelated"]');
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('asa-cad-local-project:')).length),0);
    await hit(page.locator('.live-brand'));
    await page.waitForURL(origin+'/#'+(phone?'/projects':'/home'));
    if(!phone){
      await page.goto(url+'?editor=fusion');
      await ready('fusion');
      await hit(page.locator('.live-quickbuttons [data-command-id="system.new"]'));
      await button('Отмена');
      assert.equal(attempts.length,0);
      await hit(page.locator('.live-quickbuttons [data-command-id="system.new"]'));
      await button('Создать проект');
      await page.locator('dialog [role=alert]').waitFor();
      assert.equal(writes.length,1);
      await button('Создать проект');
      await page.locator('.lab-choices').waitFor();
      assert.equal(attempts.length,2);
      assert.ok(attempts[0].key);
      assert.deepEqual(attempts[1],attempts[0]);
      assert.deepEqual(attempts[1].body,{scope:'personal',classroomId:null,module:'cad',automaticTitle:true});
      assert.equal(new URL(page.url()).pathname,'/cad/projects/new-project');
    }
    assert.deepEqual(errors,[]);
    console.log('ASA Lab 3 editors PASS',viewport);
    await page.close();
  }
} finally { await browser.close(); }
