import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {plate,volume} from './perforated-mesh.ts';

async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const doc=()=>mem.draft.document;
  const items=()=>doc().features[0].parameters.objects;
  doc().title=mem.project.title='Пластина с окном';
  doc().features[0].parameters.objects=[{id:'pin',name:'Штифт',color:'#ca282b',z:0,
    shape:{kind:'box',width:2,length:2,height:2,x:-36,y:28,wall:1,angle:0,cut:false}}];
  const {hit,click,ready,mode}=partActions(page,phone);
  const screen=phone?'phone':'desktop',folder=process.env.ASA_SHARED_PROOF;
  const $=s=>page.locator(s);
  const shot=id=>folder&&page.screenshot({path:path.join(folder,screen+'-edge-'+id+'.png')});
  async function save(){
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    if(folder)await writeFile(path.join(folder,screen+'-edge.asa-cad.json'),JSON.stringify(doc()));
  }
  async function choose(select,distance){
    const paths=await select.locator('option').allTextContents();
    const index=paths.findIndex(s=>s.includes('Рамка')&&s.endsWith('· '+distance+' мм'));
    assert.ok(index>=0,JSON.stringify(paths.slice(0,20)));
    await select.selectOption({index});
  }
  const importing=$('dialog.body-import'),edit=$('[data-edit-selection]'),source=$('dialog[data-source-objects]');
  try{
    page.setDefaultTimeout(30000);
    await page.goto(src);await ready('vassalite',1);
    await click('Импорт 3D');
    await importing.locator('input[type=file]').setInputFiles({name:'Рамка.stl',mimeType:'model/stl',buffer:Buffer.from(plate())});
    await importing.getByText(/включите упрощение/).waitFor();
    assert.ok(await importing.locator('[type=submit]').isDisabled());
    await importing.getByLabel('Упрощение STL и OBJ').selectOption('4');
    await importing.getByText(/32768 →/).waitFor();
    await importing.getByText(/из 8 МиБ/).waitFor();
    assert.ok(await importing.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await shot('import');
    await hit(importing.locator('[type=submit]'));
    await importing.waitFor({state:'hidden'});await ready('vassalite',1);
    await mode('fusion',1);
    const group=$('[data-native-group="SolidCreatePanel"]');
    await group.scrollIntoViewIfNeeded();await hit(group);
    for(const id of ['PatternDropDown','PatternOnPath'])await hit($('.live-ribbon-menu [data-item="'+id+'"]'));
    for(const input of await edit.locator('.fb-seeds input').all()){
      const wanted=await input.getAttribute('aria-label')==='Штифт';
      if(wanted!==await input.isChecked())await hit(input);
    }
    await choose(edit.getByLabel('Траектория'),6);
    await edit.getByText(/Связь с ребром активна/).waitFor();await shot('guide');
    await hit(edit.locator('[type=submit]'));await edit.waitFor({state:'hidden'});
    await ready('fusion',1);await save();
    const [frame,array]=items();
    assert.equal(array.pattern.guide.kind,'import');
    assert.equal(frame.shape.source.format,'stl');
    assert.equal(Math.abs(array.children[2].z-array.children[0].z),6);
    await page.reload();await ready('fusion',1);await mode('kompas',1);
    if(phone)await hit($('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await hit($('button[data-edit-objects]:visible').first());
    const select=source.getByLabel('Фигура или массив');
    await select.selectOption(array.id);
    await source.getByText(/Связь с ребром активна/).waitFor();
    await select.selectOption(frame.id);await source.getByLabel('Высота Z',{exact:true}).fill('12');
    await hit(source.getByRole('button',{name:'Применить'}));
    await source.waitFor({state:'hidden'});await ready('kompas',1);
    await mode('fusion',1);await save();
    const current=items()[1];
    assert.equal(current.children[2].id,array.children[2].id);
    assert.equal(Math.abs(current.children[2].z-current.children[0].z),12);
    await mode('vassalite',1);
    await click('Список объектов');await click('Выбрать · '+current.name);await click('Массив');
    const asa=$('.a3-pattern .pattern-coordinates:visible');
    await hit(asa.getByRole('button',{name:'Выбрать другое ребро'}));
    await choose(asa.getByLabel('Новое ребро'),40);
    await asa.getByLabel('Всего фигур').fill('4');
    await asa.getByLabel('Шаг по пути, мм').fill('8');
    await shot('rebind');
    await click('Обновить массив');await ready('vassalite',1);
    await mode('fusion',1);await save();
    const moved=items()[1],last=moved.children[3].shape;
    assert.equal(moved.id,array.id);assert.equal(moved.pattern.spacing,8);
    assert.equal(moved.children[2].id,array.children[2].id);
    assert.ok(Math.abs(Math.hypot(last.x+36,last.y-28)-24)<.00001);
    await page.reload();await ready('fusion',1);await mode('kompas',1);
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const v=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(v-(volume*2+32))<1e-4,String(v));
    await shot('volume');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'32768 →',frame.shape.source.indices.length/3,'linked STL path 6→12, rebind, 4 pins, volume',v);
  }catch(e){
    await shot('error');console.error(screen,errs,errorlog,await $('[role=alert]').allTextContents());
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await verify(browser,phone);}
finally{await browser.close();}
