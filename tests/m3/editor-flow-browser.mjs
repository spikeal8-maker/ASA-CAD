import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {fixture} from './reference-fixture.ts';

const model=fixture();
await model.run({id:'feature.box',payload:{sizeX:80,sizeY:50,sizeZ:12}});
await model.build(48000);
const original=JSON.parse(model.save());
model.app.dispose();

async function mixed(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const doc=()=>mem.draft.document;
  const editor=phone?'kompas':'fusion';
  Object.assign(doc(),structuredClone(original),{documentId:doc().documentId,metadata:{cadEditor:editor},
    title:mem.project.title='Табличка с надписью'});
  const {hit,click,ready,mode,button}=partActions(page,phone);
  const screen=phone?'phone':'desktop',folder=process.env.ASA_CAD_FLOW_EVIDENCE;
  const $=s=>page.locator(s);
  const shot=label=>folder&&page.screenshot({path:path.join(folder,screen+'-'+label+'.png')});
  async function action(name){
    if(name==='Импорт 3D'&&await button('Все инструменты').isVisible())await click('Все инструменты');
    await click(name);
  }
  async function save(){
    const saved=page.waitForResponse(r=>r.url().endsWith('/snapshot')&&r.request().method()==='PUT'&&r.ok());
    await action('Сохранить');
    await (await saved).finished();
    if(folder)await writeFile(path.join(folder,screen+'.asa-cad.json'),JSON.stringify(doc()));
  }
  try{
    await page.goto(src);await ready(editor,1);
    await mode('vassalite',1);
    await click('Рабочая плоскость');
    await hit($('.a3-stage canvas').first());
    await button('Вернуться к XY').waitFor();
    await click('Текст');
    await hit($('.a3-stage canvas').first());
    await ready('vassalite',2);
    await shot('text');
    await action('Импорт 3D');
    const file=page.getByLabel('Выберите 3D-файлы');
    await file.setInputFiles({name:'Ограничитель.obj',mimeType:'text/plain',buffer:Buffer.from(
      'v 45 0 0\nv 55 0 0\nv 45 10 0\nv 45 0 10\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n')});
    const layout=page.getByRole('checkbox',{name:/Разложить файлы/});
    await layout.uncheck();await click('Добавить в деталь');
    await $('.a3-editor[data-objects="2"][data-recompute-status=clean]').waitFor();
    await action('История построения');
    await hit($('[data-edit-operation]').first());
    const modal=$('dialog[data-operation=extrude]');
    await modal.getByLabel('Высота выдавливания').fill('10');
    await hit(modal.getByRole('button',{name:'Применить'}));
    await modal.waitFor({state:'hidden'});await ready('vassalite',2);
    await save();
    assert.equal(doc().features[0].parameters.distance,10);
    assert.deepEqual(doc().sketches,original.sketches);
    const [label,body]=doc().features[1].parameters.objects;
    assert.equal(label.shape.kind,'text');
    assert.ok(Math.abs(label.z-10)<.001,'text placed at '+label.z);
    assert.equal(body.shape.source.format,'obj');
    const check=fixture(structuredClone(doc()));
    await check.build();const v=check.core.getLastAnalysis().volume;check.app.dispose();
    assert.ok(v>40_000+1000/6);
    await page.reload();await ready('vassalite',2);
    await mode('fusion',2);await shot('fusion');await mode('kompas',2);await shot('kompas');
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const result=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(result-v)<.001,result+' vs '+v);
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));
    await mode('vassalite',2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,editor,'→ ASA 3D → text follows Z12→10, OBJ, height edit, save, reopen, Fusion, Kompas, ASA 3D',v);
  }catch(error){
    await shot('failure');console.error(screen,errs,errorlog,(await $('body').innerText()).slice(-900));throw error;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await mixed(browser,phone);}
finally{await browser.close();}
