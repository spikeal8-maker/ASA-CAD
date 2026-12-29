import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';

const pad=(id,name,x,y,color,width=4)=>({id,name,color,z:0,
  shape:{kind:id==='guide'?'cylinder':'box',x,y,width,length:width,height:4,cut:false,wall:1,angle:0}});
async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const doc=()=>mem.draft.document;
  const objects=()=>doc().features[0].parameters.objects;
  doc().title=mem.project.title='Крепёж и направляющая';
  doc().metadata.cadEditor='kompas';
  doc().features[0].parameters.objects=[pad('lead','Шпонка',-50,-18,'#d33e32'),
    pad('mate','Упор',-50,-6,'#2863aa'),pad('points','Башмак',-50,6,'#df931a'),
    pad('guide','Оправка',35,0,'#7494ae',20),pad('pin','Штифт',0,-24,'#cb3e64')];
  const {hit,click,ready,mode}=partActions(page,phone);
  const screen=phone?'phone':'desktop',folder=process.env.ASA_CAD_PATTERN_EVIDENCE;
  const $=s=>page.locator(s);
  const dlg=$('.k-pattern'),edit=$('[data-edit-selection]'),source=$('dialog[data-source-objects]');
  const shot=label=>folder&&page.screenshot({path:path.join(folder,screen+'-arrays-'+label+'.png')});
  const save=async()=>{
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    if(folder)await writeFile(path.join(folder,screen+'-arrays.asa-cad.json'),JSON.stringify(doc()));
  };
  async function create(name,id,data){
    await hit($('[data-menu="Моделирование"]'));
    for(const text of ['Массивы','Массив по '+name])await hit($('.k-mi[aria-label="'+text+'"]'));
    await dlg.getByLabel('Исходное тело').selectOption(id);
    const link=dlg.locator('[type=checkbox]');
    assert.ok(await link.isChecked());
    if(data)await dlg.locator('textarea').fill(data);
    await shot(id);
    await hit(dlg.getByRole('button',{name:'Создать массив'}));
    await dlg.waitFor({state:'hidden'});await ready('kompas',1);
  }
  async function trajectory(){
    const group=$('[data-native-group="SolidCreatePanel"]');
    await group.scrollIntoViewIfNeeded();
    await hit(group);
    for(const id of ['PatternDropDown','PatternOnPath'])await hit($('.live-ribbon-menu [data-item="'+id+'"]'));
    for(const input of await edit.locator('.fb-seeds input').all()){
      const wanted=await input.getAttribute('aria-label')==='Штифт';
      if(wanted!==await input.isChecked())await hit(input);
    }
    const select=edit.getByLabel('Траектория');
    const paths=await select.locator('option').allTextContents();
    const index=paths.findIndex(s=>s.includes('Оправка')&&s.includes('контур'));
    assert.ok(index>=0,JSON.stringify(paths));
    await select.selectOption({index});
    await edit.getByLabel('Количество').fill('4');
    await shot('path');
    await hit(edit.locator('[type=submit]'));
    await edit.waitFor({state:'hidden'});await ready('fusion',1);
  }
  const choose=id=>source.getByLabel('Фигура или массив').selectOption(id);
  async function open(editor){
    if(phone&&editor==='kompas')await hit($('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await hit($('button[data-edit-objects]:visible').first());
    await source.waitFor();
  }
  async function apply(editor){
    assert.ok(await source.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await hit(source.getByRole('button',{name:'Применить'}));
    await source.waitFor({state:'hidden'});await ready(editor,1);
  }
  try{
    page.setDefaultTimeout(16000);
    await page.goto(src);await ready('kompas',1);
    await create('таблице','lead','10;0;0\n20;0;0');
    await create('образцу','mate');
    await create('точкам','points','-40;6;2');
    await mode('fusion',1);await trajectory();await save();
    const [table,mate,points,,pathArray]=objects();
    assert.equal(mate.pattern.templateId,table.id);
    assert.equal(points.pattern.layout,'points');
    assert.equal(pathArray.pattern.guide?.kind,'rim');
    await page.reload();await ready('fusion',1);
    await open('fusion');await choose(table.id);
    await source.locator('textarea').fill('9;0;0\n19;0;0\n30;0;0');
    await shot('fusion');
    await choose('lead');await source.getByLabel('Высота Z',{exact:true}).fill('6');
    await apply('fusion');
    await mode('kompas',1);await open('kompas');await choose(pathArray.id);
    await source.getByLabel('Всего фигур').fill('6');
    await shot('kompas');
    await choose('guide');await source.getByLabel('Диаметр',{exact:true}).fill('24');
    await apply('kompas');
    await mode('vassalite',1);
    await click('Список объектов');await click('Выбрать · '+points.name);await click('Массив');
    const asa=$('.a3-pattern .pattern-coordinates:visible');
    await asa.locator('textarea').fill('12;0;0\n25;0;2');
    await page.getByRole('button',{name:'Обновить массив'}).scrollIntoViewIfNeeded();
    await shot('asa3d');
    await click('Обновить массив');
    await ready('vassalite',1);await mode('fusion',1);await save();
    const [lead,copy,tp,,ring]=objects();
    assert.deepEqual(lead.children.map(c=>c.shape.x),[-50,-41,-31,-20]);
    assert.deepEqual(copy.children.map(c=>c.shape.x),[-50,-41,-31,-20]);
    assert.equal(lead.children[1].id,table.children[1].id);
    assert.equal(copy.children[1].id,mate.children[1].id);
    assert.ok(lead.children.every(c=>c.shape.height===6));
    assert.deepEqual(tp.children.map(c=>c.shape.x),[-50,-38,-25]);
    assert.equal(ring.children.length,6);
    assert.equal(ring.name,'По траектории × 6');
    assert.ok(Math.abs(Math.hypot(...ring.pattern.offsets[2])-24)<1e-6);
    await page.reload();await ready('fusion',1);await mode('kompas',1);
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const v=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    assert.ok(Math.abs(v-(4*4*6*4+64*13+Math.PI*144*4))<1e-4,String(v));
    await shot('volume');
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));
    await shot('final');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'K119–121, F011 linked rim Ø20→24, ASA 3D, source edits, reload, OCC volume',v);
  }catch(e){
    await shot('failure');
    console.error(screen,errs,errorlog,await $('[role=alert]').allTextContents());
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await verify(browser,phone);}
finally{await browser.close();}
