import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {fixture} from '../m3/reference-fixture.ts';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';

const folder=process.env.ASA_HISTORY_SHOTS??'test-results/history';
await mkdir(folder,{recursive:true});
const sample=fixture();
await sample.run({id:'feature.box',payload:{sizeX:84,sizeY:40,sizeZ:10}});
let sid=await sample.run({id:'sketch.create',payload:{support:'XY'}});
const id=await sample.run({id:'sketch.circle',payload:{sketchId:sid,center:[-24,0],diameter:8}});
await sample.run({id:'sketch.change',payload:{sketchId:sid,mode:'sketch.patternGrid',entityIds:[id],copy:true,
  anchor:[0,0],picks:[],values:{cols:2,rows:1,dx:16,dy:8}}});
await sample.run({id:'feature.cutExtrude',payload:{sketchId:sid,end:'through-all'}});
await sample.run({id:'feature.primitive',payload:{kind:'cylinder',cut:true,x:28,y:0,width:12,length:12,height:10,wall:1,angle:0}});
await sample.build(33600-680*Math.PI);
const original=JSON.parse(sample.save());
sample.app.dispose();
const [base,grid,right]=original.features.map(f=>f.id);

async function check(browser,phone){
  const {ctx,page,src,mem,errs,errorlog,requests}=await setup(browser,phone);
  await page.addInitScript(()=>addEventListener('error',e=>console.error('History UI',e.message,e.filename,e.colno)));
  page.on('console',m=>{if(m.text().startsWith('History UI'))console.error(m.text());});
  const target=mem.draft.document;
  const screen=phone?'phone':'desktop';
  const shot=label=>page.screenshot({path:folder+'/'+screen+'-'+label+'.png'});
  Object.assign(target,structuredClone(original),{documentId:target.documentId,
    metadata:{cadEditor:'fusion'},title:mem.project.title='Монтажная планка'});
  const {click,hit,ready,mode,button}=partActions(page,phone);
  const steps=page.locator('.cad-step-sheet');
  const op=page.locator('dialog.cad-operation-edit');
  const step=id=>steps.locator('[data-step-id="'+id+'"]');
  const action=name=>hit(steps.getByRole('button',{name,exact:true}));
  const settled=()=>steps.locator('.step-model [data-state=ready] canvas').waitFor({timeout:60000});
  const apply=async()=>{
    await hit(op.getByRole('button',{name:'Применить'}));
    await op.waitFor({state:'hidden',timeout:45000});await settled();
  };
  async function save(editor,volume,label){
    const req=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/draft')&&r.ok());
    if(editor==='vassalite')await click('Сохранить');
    else await hit(page.locator((editor==='kompas'?'.k-command-ribbon':'.live-quickbuttons')+' [data-command-id="system.save"]').first());
    await req;
    const doc=mem.draft.document;
    await writeFile(folder+'/'+screen+'-'+label+'.asa-cad.json',JSON.stringify(doc));
    const saved=fixture(structuredClone(doc));
    try{await saved.build(volume);}finally{saved.app.dispose();}
    return doc;
  }
  async function fit(){
    assert.ok(await steps.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth+1));
  }
  try{
    await page.goto(src);await ready('fusion',3);
    const order=await page.locator('[data-timeline-feature],[data-timeline-sketch]').evaluateAll(nodes=>
      nodes.map(e=>e.dataset.timelineFeature||e.dataset.timelineSketch));
    assert.deepEqual(order,original.features.flatMap(f=>[f.parameters.sketchId,f.id]));
    if(phone)await click('Управление операциями');
    else await page.locator('[data-timeline-feature="'+grid+'"]').click({button:'right'});
    await settled();await fit();
    if(!phone)assert.equal(await step(grid).getAttribute('aria-current'),'step');
    await hit(step(base));assert.ok(await button('Отключить').isDisabled());
    await hit(step(grid));await settled();await shot('fusion-history');
    await action('Параметры');
    const count=op.locator('input[name$=".cols"]');
    await count.fill('3');await op.locator('input[name$=".dx"]').fill('18');
    await hit(op.getByRole('button',{name:'Просмотр'}));
    await op.locator('[data-state=ready] canvas').waitFor({timeout:60000});
    await shot('preview');
    await hit(op.getByRole('button',{name:'Отмена'}));
    await op.waitFor({state:'hidden'});assert.deepEqual(requests,[]);
    await action('Параметры');assert.equal(await count.inputValue(),'2');
    await count.fill('3');await op.locator('input[name$=".dx"]').fill('18');await apply();
    await action('Переименовать');
    await steps.getByLabel('Название операции').fill('Крепёж Ø8');await action('Готово');
    await step(grid).filter({hasText:'Крепёж Ø8'}).waitFor();
    await action('Ниже');
    await page.waitForFunction(id=>document.querySelector('.cad-step-sheet li:last-child button')?.dataset.stepId===id,grid);
    await action('Отключить');await step(grid).filter({hasText:'Отключено'}).waitFor();
    await settled();await shot('suppressed');await action('Закрыть операции');
    const saved=await save('fusion',33600-360*Math.PI,'suppressed');
    assert.deepEqual(saved.features.map(f=>f.id),[base,right,grid]);
    assert.equal(saved.features[2].suppressed,true);
    await page.reload();await ready('fusion',3);
    const moved=await page.locator('[data-timeline-feature],[data-timeline-sketch]').evaluateAll(nodes=>
      nodes.map(e=>e.dataset.timelineFeature||e.dataset.timelineSketch));
    assert.deepEqual(moved,saved.features.flatMap(f=>[f.parameters.sketchId,f.id]));
    await mode('kompas',3);
    if(phone)await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await click('Управление операциями');await hit(step(grid));await fit();
    await action('Включить');await step(grid).filter({hasText:'Отключено'}).waitFor({state:'hidden'});
    await settled();await shot('kompas-history');await action('Закрыть операции');
    await save('kompas',33600-840*Math.PI,'restored');
    await mode('vassalite',3);await click('История построения');await click('Управление операциями');
    await hit(step(base));await action('Параметры');
    await op.getByLabel('Высота выдавливания').fill('14');await apply();
    await hit(step(right));await action('Удалить');await action('Отмена');await settled();await shot('asa-history');
    await action('Удалить');await action('Да, удалить');await step(right).waitFor({state:'hidden'});
    await action('Закрыть операции');await click('Закрыть историю');await ready('vassalite',2);
    await click('Отменить');await ready('vassalite',3);
    await click('Повторить');await ready('vassalite',2);
    const end=await save('vassalite',47040-672*Math.PI,'edited');
    assert.deepEqual(end.features.map(f=>f.id),[base,grid]);
    assert.equal(end.features[1].name,'Крепёж Ø8');
    await page.reload();await ready('vassalite',2);await mode('fusion',2);await shot('final');
    await click('В начало истории');
    await click('Изменить шаг');await settled();
    assert.equal(await step(base).getAttribute('aria-current'),'step');
    await action('Закрыть операции');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'preview, cancel, array 2→3, 16→18 mm, rename, reorder, disable, reload, restore, height, delete, undo redo');
  }catch(e){
    await shot('failure');console.error(screen,errs,errorlog,(await page.locator('body').innerText()).slice(-660));throw e;
  }finally{await ctx.close();}
}
const browser=await chromium.launch();
try{for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await check(browser,phone);}
finally{await browser.close();}
