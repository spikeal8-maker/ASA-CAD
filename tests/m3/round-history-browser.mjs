import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {plateWithHoles,halfDisk,plate} from './round-history-sample.ts';

const models=[await plateWithHoles(),await halfDisk()];
async function verify(browser,phone,arc){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const model=models[+arc],n=model.features.length,profile=arc?0:1;
  const doc=()=>mem.draft.document;
  Object.assign(doc(),structuredClone(model),{documentId:doc().documentId,metadata:{cadEditor:'vassalite'},
    title:mem.project.title=arc?'Полудиск':'Пластина с отверстиями'});
  const {click,hit,mode,ready}=partActions(page,phone);
  const folder=process.env.ASA_SHARED_PROOF,prefix=(phone?'phone':'desktop')+(arc?'-arc':'-holes');
  const shot=id=>folder&&page.screenshot({path:path.join(folder,prefix+'-'+id+'.png')});
  const $=s=>page.locator(s);
  const form=$('dialog.a3-profile form:visible');
  const field=name=>form.getByLabel(name,{exact:true});
  async function open(){
    await click('История построения');
    const list=$('[data-profile]');
    await list.first().waitFor();
    assert.equal(await list.count(),n);
    await shot('history');
    await hit(list.nth(profile));await field('Радиус').waitFor();
    assert.ok(await $('dialog.a3-profile').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1));
  }
  async function drag(grip,dx,dy){
    const box=await form.locator('[data-grip='+grip+']').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    if(phone){
      const session=await ctx.newCDPSession(page);
      const touch=(type,p=0)=>session.send('Input.dispatchTouchEvent',{type,
        touchPoints:type==='touchEnd'?[]:[{x:x+dx*p,y:y+dy*p}]});
      await touch('touchStart');await touch('touchMove',.6);await touch('touchMove',1);await touch('touchEnd');
      await session.detach();
    }else{
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
    }
  }
  async function save(){
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    if(folder)await writeFile(path.join(folder,prefix+'.asa-cad.json'),JSON.stringify(doc()));
  }
  try{
    page.setDefaultTimeout(16000);
    await page.goto(src);await ready('vassalite',n);await open();
    const x=arc?2:-11,y=arc?-2:-3,r=arc?14:5;
    await drag('center',15,15);assert.ok(+await field('Центр Y').inputValue()<0);
    await drag('radius',arc?0:15,arc?-15:0);assert.ok(+await field('Радиус').inputValue()>(arc?10:4));
    await field('Центр X').fill(String(x));await field('Центр Y').fill(String(y));
    if(arc)await field('Радиус').fill(String(r));else await field('Диаметр').fill(String(2*r));
    assert.equal(+await field('Радиус').inputValue(),r);
    assert.equal(+await field('Диаметр').inputValue(),r*2);
    await shot('edit');await hit(form.locator('[type=submit]'));
    await form.waitFor({state:'hidden'});await ready('vassalite',n);await shot('result');
    await mode('fusion',n);await save();
    assert.deepEqual(doc().features.map(f=>f.id),model.features.map(f=>f.id));
    const s=doc().sketches[profile];
    assert.deepEqual(s.entities.map(e=>e.id),model.sketches[profile].entities.map(e=>e.id));
    if(!arc)assert.deepEqual(s.entities[1].data.center,[13,-3]);
    await page.reload();await ready('fusion',n);await mode('kompas',n);
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const volume=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(volume-(arc?588*Math.PI:plate(r)))<1e-4,String(volume));
    await shot('volume');
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));
    await mode('vassalite',n);await open();
    assert.equal(+await field('Центр X').inputValue(),x);assert.equal(+await field('Радиус').inputValue(),r);
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',prefix,'mouse/touch · ASA 3D → Fusion → save → reload → KOMPAS → ASA 3D',volume);
  }catch(e){
    await shot('error');console.error(prefix,errs,errorlog,await $('[role=alert]').allTextContents());
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])for(const arc of [false,true])await verify(browser,phone,arc);}
finally{await browser.close();}
