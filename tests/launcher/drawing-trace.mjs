import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {createEmptyCadDocument,parseCadDocument} from '../../src/contracts/document.ts';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';

const dir=process.env.ASA_DRAW_TRACE_SHOTS;
if(dir)await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
async function exercise(phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const {hit,click}=partActions(page,phone);
  const device=phone?'phone':'desktop',prefix=dir+'/'+device+'-';
  const title=mem.project.title='Пластина по рисунку';
  const drawing=createEmptyCadDocument('drawing',{title});
  drawing.sheets[0].scale=2;
  drawing.documentId=mem.draft.document.documentId;
  mem.draft.document=drawing;
  const $=s=>page.locator(s);
  const shot=async label=>{if(dir)await page.screenshot({path:prefix+label+'.png'});};
  const picker=$('dialog[aria-label="Обвести рисунок"]'),pane=$('dialog.trace-panel');
  const button=name=>hit(pane.getByRole('button',{name,exact:true}));
  const sheet=$('.kd-canvas [data-model]'),ink=sheet.locator('[data-type="polyline"]');
  const tool=id=>hit($((phone?'.kd-tabs':'.kd-ribbon')+' [data-command-id="system.'+id+'"]').first());
  async function moveGrip(){
    const b=await $('.kd-canvas [data-grip="1"]').boundingBox();
    const x=b.x+b.width/2,y=b.y+b.height/2,dx=10*await sheet.evaluate(g=>g.getScreenCTM().a);
    if(phone){
      const session=await ctx.newCDPSession(page);
      for(const [type,shift] of [['touchStart',0],['touchMove',dx/2],['touchMove',dx],['touchEnd',0]]){
        await session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+shift,y}]});
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      }
      await session.detach();
    }else{
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:5});await page.mouse.up();
    }
    const vertex=x=>page.waitForFunction(v=>
      document.querySelector('.kd-canvas [data-model] polyline').points.getItem(1).x===v,x);
    await vertex(85);await shot('edited');await tool('undo');await vertex(75);
  }
  const point=async(x,y,element=sheet)=>{
    const [u,v]=await element.evaluate((el,[x,y])=>{
      const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());return [p.x,p.y];
    },[x,y]);
    if(phone)await page.touchscreen.tap(u,v);else await page.mouse.click(u,v);
  };
  async function save(label){
    const waits=['/draft','/snapshot'].map(end=>page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(end)&&r.ok()));
    await tool('save');await Promise.all(waits);
    const data=JSON.stringify(mem.draft.document);
    assert.ok(!data.includes('data:image/'),'Reference pixels must stay out of the drawing');
    if(dir)await writeFile(prefix+label+'.asa-cad.json',data);
    return parseCadDocument(data).sheets[0].entities;
  }
  try{
    page.setDefaultTimeout(7500);
    await page.goto(src);await sheet.waitFor({state:'attached'});
    const image=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=400;c.height=240;
      const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,400,240);
      g.fillStyle='#135f92';g.fillRect(40,40,180,160);g.fillRect(220,100,140,100);
      return c.toDataURL().split(',')[1];
    });
    const file={name:'plate.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')};
    async function open(){
      if(phone){
        await click('Все команды · Ещё');
        await hit($('.kd-palette [data-command-id="draft.traceImage"]'));
      }else{
        await hit($('.kd-menu').getByRole('button',{name:'Вставка',exact:true}));
        await hit($('.kd-dropdown [data-command-id="draft.traceImage"]'));
      }
      await picker.locator('input[type=file]').setInputFiles(file);
      await picker.locator('img').waitFor();
      assert.ok(await picker.evaluate(el=>el.clientWidth>=el.scrollWidth-1));
    }
    await open();
    await picker.getByLabel('Ширина рисунка, мм').fill('125');
    await shot('input');await hit(picker.getByRole('button',{name:'Обвести',exact:true}));
    await button('Масштаб');
    const raster=pane.locator('image');
    const b=await raster.boundingBox();
    await point(-.4*b.width,0,raster);await point(.4*b.width,0,raster);
    await pane.getByLabel('Длина, мм').fill('80');
    await shot('scale');await button('Калибровать');await button('По цвету');
    await point(-.2*b.width,0,raster);
    await pane.locator('[data-point-count="6"]').waitFor();
    assert.equal(await pane.getByLabel('Высота, мм').count(),0);
    assert.equal(await pane.getByLabel('Сплайн').count(),0);
    await shot('outline');await button('На лист');
    await $('.kd-canvas[data-mode="traceImage"]').waitFor();
    assert.equal(await ink.count(),0);await shot('place');
    await point(70,70);await ink.waitFor();await shot('placed');
    await tool('undo');await ink.waitFor({state:'detached'});
    await tool('redo');await ink.waitFor();
    const [e]=await save('plate');
    assert.equal(e.type,'polyline');assert.equal(e.points.length,7);
    assert.deepEqual(e.points[0],e.points.at(-1));
    const expected=[[30,90],[75,90],[75,75],[110,75],[110,50],[30,50]];
    for(const [x,y] of expected)assert.ok(e.points.some(([u,v])=>Math.hypot(u-x,v-y)<.001),JSON.stringify(e.points));
    await page.reload();await ink.waitFor();
    assert.equal(await ink.getAttribute('data-entity'),e.id);await shot('reopened');
    await point(50,90);await $('.kd-canvas [data-grip]').first().waitFor();
    await shot('grips');await moveGrip();
    await open();await hit(picker.getByRole('button',{name:'Обвести',exact:true}));
    await button('По точкам');
    const box=await raster.boundingBox();
    await point(-.2*box.width,0,raster);await point(.2*box.width,0,raster);
    await pane.locator('[data-point-count="2"]').waitFor();
    await button('Положение');await pane.getByLabel('Поворот, °').fill('90');
    await button('По точкам');await button('На лист');
    await $('.kd-canvas[data-mode="traceImage"]').waitFor();
    await point(125,40);await ink.nth(1).waitFor({state:'attached'});
    const [first,second]=await save('manual');
    assert.deepEqual(first,e);
    assert.equal(second.points.length,2);
    const [[x,y],[u,v]]=second.points;
    assert.ok(Math.hypot(x-125,y-40,u-125,v-80)<.001,JSON.stringify(second.points));
    await page.reload();await ink.nth(1).waitFor({state:'attached'});await shot('manual');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',device,'drawing trace · calibration, 2:1, placement, undo/redo, handles, 90° open path, ASA Lab save/reload');
  }catch(error){
    await shot('failure');console.error(errs,errorlog,(await $('body').innerText()).slice(-510));throw error;
  }finally{await ctx.close();}
}
try{
  for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await exercise(phone);
}finally{await browser.close();}
