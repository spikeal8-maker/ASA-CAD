import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {guidedPlate,pathVolume,arc} from './path-pattern-fixture.ts';

const model=await guidedPlate();
async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog,requests}=await setup(browser,phone);
  const doc=()=>mem.draft.document;
  const array=()=>doc().features[0].parameters.objects[1];
  const editor=phone?'kompas':'fusion';
  Object.assign(doc(),structuredClone(model),{documentId:doc().documentId,metadata:{cadEditor:editor},
    title:mem.project.title='Роликовая опора'});
  const {hit,click,ready,mode,button}=partActions(page,phone);
  const screen=phone?'phone':'desktop',folder=process.env.ASA_CAD_PATTERN_EVIDENCE;
  const $=s=>page.locator(s);
  const edit=$('[data-edit-selection]'),source=$('dialog[data-source-objects]');
  const shot=label=>folder&&page.screenshot({path:path.join(folder,screen+'-path-'+label+'.png')});
  async function save(){
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    if(folder)await writeFile(path.join(folder,screen+'-path.asa-cad.json'),JSON.stringify(doc()));
  }
  async function create(){
    if(phone){
      await hit($('[data-menu="Моделирование"]'));
      for(const text of ['Массивы','Массив вдоль кривой'])await hit($('.k-mi[aria-label="'+text+'"]'));
    }else{
      const group=$('[data-native-group="SolidCreatePanel"]');
      await group.scrollIntoViewIfNeeded();await hit(group);
      for(const id of ['PatternDropDown','PatternOnPath'])await hit($('.live-ribbon-menu [data-item="'+id+'"]'));
    }
    await edit.waitFor();
    for(const input of await edit.locator('.fb-seeds input').all()){
      const wanted=await input.getAttribute('aria-label')==='Ролик';
      if(wanted!==await input.isChecked())await hit(input);
    }
    for(const [i,name] of ['Подвод','Поворот','Спуск'].entries()){
      const select=edit.getByLabel(i?'Добавить участок':'Траектория',{exact:true});
      const paths=await select.locator('option').allTextContents();
      const index=paths.findIndex(s=>s.includes(name));
      assert.ok(index>=0,JSON.stringify(paths));
      await select.selectOption({index});
    }
    await edit.getByLabel('Количество').fill('6');
    await edit.getByLabel('Шаг по пути, мм').fill('8');
    await shot('create');
    await hit(edit.locator('[type=submit]'));
    await edit.waitFor({state:'hidden'});await ready(editor,3);
  }
  async function open(current){
    if(phone&&current==='kompas')await hit($('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await hit($('button[data-edit-objects]:visible').first());
    await source.getByLabel('Фигура или массив').selectOption(array().id);
  }
  const apply=()=>hit(source.getByRole('button',{name:'Применить'}));
  async function change(current){
    assert.ok(await source.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await apply();await source.waitFor({state:'hidden'});await ready(current,3);
  }
  const curve=(root,name)=>root.locator('.pattern-section').filter({hasText:name}).locator('textarea');
  try{
    page.setDefaultTimeout(16000);
    await page.goto(src);await ready(editor,3);
    await create();if(phone)await mode('fusion',3);await save();
    const group=array();
    assert.equal(group.pattern.route.pieces.length,3);
    assert.equal(group.pattern.spacing,8);
    assert.equal(group.children.length,6);
    await page.reload();await ready('fusion',3);await mode('kompas',3);await open('kompas');
    const before=JSON.stringify(mem.draft),n=requests.length;
    await hit(source.locator('.pattern-route summary'));
    const turn=curve(source,'Поворот');
    await turn.fill('-34 4 11; -30 11 11; -25 4 11');
    await apply();await source.getByText(/Разрыв траектории/).waitFor();
    await shot('rejected');
    assert.equal(JSON.stringify(mem.draft),before);assert.equal(requests.length,n);
    await turn.fill(arc(12));
    await source.getByLabel('Всего фигур').fill('7');await source.getByLabel('Шаг по пути, мм').fill('7');
    await shot('kompas');await change('kompas');
    await mode('vassalite',3);
    if(await button('Показать исходные фигуры').isVisible())await click('Показать исходные фигуры');
    await click('Список объектов');await click('Выбрать · По траектории × 7');await click('Массив');
    const asa=$('.a3-pattern .pattern-coordinates:visible');
    await asa.getByLabel('Шаг по пути, мм').fill('6');
    await hit(asa.locator('.pattern-route summary'));
    const slope='-25 4 11; -28 -4 14; -24 -14 11';
    await curve(asa,'Спуск').fill(slope);await shot('asa3d');
    await click('Обновить массив');
    await ready('vassalite',3);await mode('fusion',3);await save();
    assert.equal(array().pattern.count,7);assert.equal(array().pattern.spacing,6);
    assert.equal(doc().constructions[1].values[0],arc(12));
    assert.equal(doc().constructions[2].values[0],slope);
    await open('fusion');await source.getByLabel('Всего фигур').fill('8');
    await shot('fusion');await change('fusion');await save();
    const ids=g=>g.children.map(c=>c.id);
    assert.deepEqual(ids(array()).slice(0,6),ids(group));
    await page.reload();await ready('fusion',3);await mode('kompas',3);
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const v=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(v-pathVolume(8))<1e-4,String(v));
    await shot('volume');
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));await shot('final');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'line, arc, spline, rejected gap, 6×8→7×7→7×6→8×6, reload, OCC volume',v);
  }catch(e){
    await shot('failure');
    console.error(screen,errs,errorlog,await $('[role=alert]').allTextContents());
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await verify(browser,phone);}
finally{await browser.close();}
