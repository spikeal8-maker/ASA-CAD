import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {fixture} from '../m3/reference-fixture.ts';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';

const dir=process.env.ASA_TRACE_SHOTS;
if(dir)await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
const path=[[.125,.5],[.25,.25],[.5,.125],[.75,.25],[.875,.5],[.75,.75],[.5,.875],[.25,.75]];
async function test(phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const target=mem.draft.document;
  Object.assign(target,{title:mem.project.title='Обводка · лепесток',metadata:{cadEditor:'kompas'},features:[],bodies:[]});
  const device=phone?'phone':'desktop';
  const base=dir+'/'+device+'-manual-';
  const shot=async label=>{if(dir)await page.screenshot({path:base+label+'.png'});};
  const {hit,click,ready,mode}=partActions(page,phone);
  const $=s=>page.locator(s);
  const form=$('.cad-construction'),pane=$('.trace-panel'),surface=pane.locator('svg');
  const save=async editor=>{
    const waits=['/draft','/snapshot'].map(end=>page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(end)&&r.ok()));
    if(editor==='kompas')await hit($('.k-command-ribbon [data-command-id="system.save"]').first());
    else await click('Сохранить');
    await Promise.all(waits);
    const doc=structuredClone(mem.draft.document);
    if(dir)await writeFile(base+editor+'.asa-cad.json',JSON.stringify(doc));
    return doc;
  };
  async function volume(doc){
    const t=fixture(doc);
    try{await t.build();return t.app.getModelVolume();}finally{t.app.dispose();}
  }
  try{
    await page.goto(src);await $('.cad-app[data-recompute-status=clean] canvas').first().waitFor({timeout:60000});
    const data=await page.evaluate(points=>{
      const c=document.createElement('canvas');c.width=480;c.height=240;
      const b=c.getContext('2d');b.fillStyle='#fffaed';b.fillRect(0,0,c.width,c.height);
      b.fillStyle='#26795b';b.beginPath();
      b.moveTo(60,120);b.bezierCurveTo(120,1,360,1,420,120);b.bezierCurveTo(360,239,120,239,60,120);b.fill();
      b.fillStyle='#ffd994';
      for(const [x,y] of points){b.beginPath();b.arc(x*480,y*240,4,0,Math.PI*2);b.fill();}
      return c.toDataURL().split(',')[1];
    },path);
    const file={name:'leaf.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
    if(dir)await writeFile(dir+'/leaf.png',file.buffer);
    await hit($('.k-main-menu-items [data-menu="Эскиз"]'));
    await hit($('.k-pop').getByText('Рисунок...',{exact:true}));
    await form.locator('#construction-image').setInputFiles(file);
    await form.locator('img').waitFor();
    await form.locator('#datum-field-2').fill('96');
    await hit(form.getByRole('button',{name:'Обвести'}));
    const b=await surface.locator('image').boundingBox();
    for(const [x,y] of [...path,path[0]]){
      const u=b.x+x*b.width,v=b.y+y*b.height;
      if(phone)await page.touchscreen.tap(u,v);else await page.mouse.click(u,v);
    }
    await pane.locator('[data-point-count="8"]').waitFor();
    assert.ok(await pane.getByLabel('Замкнуть').isChecked());
    await hit(pane.getByLabel('Сплайн'));
    await pane.getByLabel('Высота, мм').fill('4');
    await shot('outline');
    if(phone){
      const size=page.viewportSize();
      for(const [width,height] of [[844,390],[568,320]]){
        await page.setViewportSize({width,height});
        const overlap=await pane.evaluate(d=>{
          const rect=q=>d.querySelector(q).getBoundingClientRect();
          const tip=rect('.trace-status'),controls=rect('fieldset'),zoom=rect('.trace-zoom'),stage=rect('svg');
          return tip.right>controls.left||tip.right>zoom.left||zoom.top<stage.bottom-1||
            rect('.trace-row').bottom>controls.bottom+1||controls.bottom>rect('footer').top+1||stage.height<100||d.scrollWidth>d.clientWidth;
        });
        assert.equal(overlap,false,'Keep hints, zoom and controls separate in landscape');
        await shot('landscape-'+width);
      }
      await page.setViewportSize(size);
    }
    await hit(pane.getByRole('button',{name:'Выдавить'}));
    await form.waitFor({state:'detached',timeout:45000});await ready('kompas',1);
    await shot('kompas');
    const doc=await save('kompas'),cnv=doc.constructions.at(-1),s=doc.sketches[0];
    assert.equal(s.curves[0].mode,'sketch.spline');assert.equal(s.curves[0].points.length,9);
    assert.deepEqual(s.curves[0].points.at(-1),s.curves[0].points[0]);assert.equal(cnv.sketchId,s.id);
    const before=await volume(doc);
    assert.ok(s.curves[0].exact);
    assert.ok(Math.abs(before-7509.6)<1e-5);
    await page.reload();await ready('kompas',1);await mode('vassalite',1);
    if(phone)await click('Все инструменты');
    await click('Обвести рисунок');
    await form.getByLabel('Сохранённые построения').selectOption(cnv.id);
    await form.locator('#datum-field-4').fill('24');await shot('opacity');
    await hit(form.locator('button[type="submit"]'));await form.waitFor({state:'detached'});
    await ready('vassalite',1);
    await $('canvas[data-raster-count="1"]').waitFor({state:'attached'});
    const edited=await save('vassalite');
    assert.equal(edited.constructions.at(-1).values[4],'24');
    assert.deepEqual(edited.sketches,doc.sketches);
    assert.ok(Math.abs((await volume(edited))-before)<1e-5);
    await mode('fusion',1);
    await click('Управление операциями');await click('Изменить профиль');
    await $('dialog.a3-profile image').waitFor({state:'attached'});
    await shot('fusion');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',device,'manual spline · KOMPAS → ASA 3D → Fusion, opacity, reload, volume',before);
  }catch(e){
    await shot('failure');
    console.log(errs,errorlog,(await $('body').innerText()).slice(-485));throw e;
  }finally{await ctx.close();}
}
try{for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await test(phone);}
finally{await browser.close();}
