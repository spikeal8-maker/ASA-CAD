import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {support,expected} from './profile-cap-sample.ts';
import {cap} from './cap-sample.ts';

const model=await support();
async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const doc=()=>mem.draft.document;
  Object.assign(doc(),structuredClone(model),{documentId:doc().documentId,metadata:{cadEditor:'vassalite'},
    title:mem.project.title='Площадка и крышка'});
  const {hit,click,ready,mode}=partActions(page,phone);
  const screen=phone?'phone':'desktop',folder=process.env.ASA_SHARED_PROOF;
  const $=s=>page.locator(s);
  const shot=id=>folder&&page.screenshot({path:path.join(folder,screen+'-profile-'+id+'.png')});
  async function save(){
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    if(folder)await writeFile(path.join(folder,screen+'-profile.asa-cad.json'),JSON.stringify(doc()));
  }
  async function open(){
    await click('История построения');await hit($('[data-profile]').first());
    const form=$('dialog.a3-profile');await form.waitFor();
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    return form;
  }
  async function volume(z){
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const amount=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(amount-expected(-4,z))<1e-4,String(amount));
    await shot('volume'+z);
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));
  }
  try{
    page.setDefaultTimeout(18000);
    await page.goto(src);await ready('vassalite',3);
    const form=await open();
    const marker=form.locator('[data-vertex="3"]');
    const box=await marker.boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    if(phone){
      const session=await ctx.newCDPSession(page);
      const touch=(type,dx)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]});
      await touch('touchStart',0);await touch('touchMove',18);await touch('touchEnd',0);
      await session.detach();
    }else{
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+18,y,{steps:5});await page.mouse.up();
    }
    const field=form.getByLabel('X вершины');
    await page.waitForFunction(()=>Number(document.querySelector('[aria-label="X вершины"]').value)>-10);
    await hit(field);await field.fill('-4');
    const height=form.getByLabel('Y вершины');
    await hit(height);await height.fill('15');
    await shot('edit');
    await hit(form.locator('[type=submit]'));await form.waitFor({state:'hidden'});
    await ready('vassalite',3);await mode('fusion',3);await save();
    assert.deepEqual(doc().features.map(f=>f.id),model.features.map(f=>f.id));
    assert.deepEqual(doc().sketches[0].entities[1].data.to,[-4,15]);
    await page.reload();await ready('fusion',3);await mode('kompas',3);await volume(16.4);
    await hit($('[data-toolset="surfaces"]'));
    await hit($('.k-command-ribbon [data-command-id="part.datum.netCurves"]').first());
    const dlg=$('.cad-construction');
    await dlg.getByLabel('Сохранённые построения').selectOption(model.constructions[0].id);
    await dlg.getByText(/Связь активна/).waitFor();
    await dlg.locator('#datum-field-1').fill(cap(22.8)[0].values[1]);await shot('lid');
    await hit(dlg.getByRole('button',{name:'Применить',exact:true}));
    await dlg.waitFor({state:'hidden'});await ready('kompas',3);
    await mode('fusion',3);await save();
    const body=d=>d.features.find(f=>f.type==='objects').parameters.objects[0];
    assert.equal(body(doc()).id,body(model).id);
    assert.ok(body(doc()).shape.source.shell);
    assert.notEqual(body(doc()).shape.source.text,body(model).shape.source.text);
    assert.deepEqual(doc().features.map(f=>f.id),model.features.map(f=>f.id));
    await page.reload();await ready('fusion',3);await mode('kompas',3);await volume(22.8);
    await mode('vassalite',3);await shot('final');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'ASA 3D drag + coordinate, raised lid, saved hole, reload × 2, OCC volume',expected(-4,22.8));
  }catch(e){
    await shot('error');console.error(screen,errs,errorlog,await $('[role=alert]').allTextContents());
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await verify(browser,phone);}
finally{await browser.close();}
