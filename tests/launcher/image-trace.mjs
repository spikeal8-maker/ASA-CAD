import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {fixture} from '../m3/reference-fixture.ts';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';

const dir=process.env.ASA_TRACE_SHOTS;
if(dir)await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
async function test(phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const model=mem.draft.document;
  Object.assign(model,{title:mem.project.title='Обводка · ступенчатая пластина',metadata:{cadEditor:'fusion'},features:[],bodies:[]});
  const device=phone?'phone':'desktop';
  const shot=async label=>{if(dir)await page.screenshot({path:dir+'/'+device+'-'+label+'.png'});};
  const {hit,click,ready,mode}=partActions(page,phone);
  const $=s=>page.locator(s);
  const form=$('.cad-construction'),pane=$('.trace-panel'),surface=pane.locator('svg');
  const tap=async(x,y)=>{
    const b=await surface.locator('image').boundingBox();
    const u=b.x+x*b.width,v=b.y+y*b.height;
    if(phone)await page.touchscreen.tap(u,v);else await page.mouse.click(u,v);
  };
  const button=async name=>hit(pane.getByRole('button',{name,exact:true}));
  const settled=()=>$('.cad-app[data-recompute-status=clean] canvas').first().waitFor({timeout:60000});
  const save=async label=>{
    const waits=['/draft','/snapshot'].map(end=>page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(end)&&r.ok()));
    await hit($('.live-quickbuttons [data-command-id="system.save"]').first());
    await Promise.all(waits);
    const doc=structuredClone(mem.draft.document);
    if(dir)await writeFile(dir+'/'+device+'-'+label+'.asa-cad.json',JSON.stringify(doc));
    return doc;
  };
  async function checkVolume(doc){
    const t=fixture(doc);
    try{
      await t.build();
      const v=t.app.getModelVolume();
      assert.ok(Math.abs(v-2675*5)<.001,'plate '+v);
    }finally{t.app.dispose();}
  }
  try{
    await page.goto(src);await settled();
    const data=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=240;
      const brush=canvas.getContext('2d');
      brush.fillStyle='white';brush.fillRect(0,0,400,240);
      brush.fillStyle='#135f92';brush.fillRect(40,40,180,160);brush.fillRect(220,100,140,100);
      return canvas.toDataURL().split(',')[1];
    });
    const file={name:'plate.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
    if(dir)await writeFile(dir+'/plate.png',file.buffer);
    await hit($('[data-native-group="InsertPanel"]'));
    await hit($('.live-ribbon-menu [data-item="FusionAddCanvasCommand"]'));
    await form.locator('#construction-image').setInputFiles(file);
    await form.locator('img').waitFor();
    await shot('input');
    await hit(form.getByRole('button',{name:'Обвести'}));
    await button('Масштаб');
    await tap(.1,.5);await tap(.9,.5);
    await pane.getByLabel('Длина, мм').fill('80');
    await shot('scale');await button('Калибровать');
    await button('По цвету');await tap(.3,.4);
    await pane.locator('[data-point-count="6"]').waitFor();
    await pane.getByLabel('Высота, мм').fill('5');
    await shot('outline');await button('Выдавить');
    await form.waitFor({state:'detached',timeout:45000});await ready('fusion',1);
    await shot('fusion');
    const doc=await save('fusion');
    assert.equal(doc.sketches.length,1);assert.equal(doc.sketches[0].entities.length,6);
    const canvas=doc.constructions.find(o=>o.tool==='canvas');
    assert.equal(canvas.sketchId,doc.sketches[0].id);assert.ok(Math.abs(+canvas.values[2]-100)<1e-6);
    await checkVolume(doc);
    await page.reload();await ready('fusion',1);await mode('kompas',1);
    await shot('kompas');
    await mode('vassalite',1);await shot('vassalite');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',device,'calibration, colour outline, extrusion, save, reopen, KOMPAS, ASA 3D');
  }catch(e){
    await shot('failure');
    console.log(errs,errorlog,(await $('body').innerText()).slice(-487));throw e;
  }finally{await ctx.close();}
}
try{for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await test(phone);}
finally{await browser.close();}
