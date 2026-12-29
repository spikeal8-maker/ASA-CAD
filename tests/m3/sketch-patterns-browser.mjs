import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {verifyBrokenProfile} from './SketchFinishRegression.mjs';
import {patternPlate,plateVolume} from './sketch-pattern-sample.ts';

const model=await patternPlate();
async function verify(browser,phone,ring){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const title='Пластина 80×40×10 мм';
  mem.project.title=title;
  Object.assign(mem.draft.document,structuredClone(model),{
    documentId:mem.draft.document.documentId,metadata:{cadEditor:'kompas'},title,
  });
  const part=()=>mem.draft.document,sketch=()=>part().sketches[1];
  const sid=sketch().id;
  const {hit,ready,mode}=partActions(page,phone);
  const screen=phone?'phone':'desktop',name=ring?'Circle':'Grid',action='sketch.pattern'+name;
  const $=s=>page.locator(s);
  const form=$('.pattern-entry');
  const shot=async label=>{
    if(process.env.ASA_CAD_PATTERN_EVIDENCE)await page.screenshot({
      path:path.join(process.env.ASA_CAD_PATTERN_EVIDENCE,['pattern',screen,name,label].join('-')+'.png'),
    });
  };
  const save=async()=>{
    const revision=mem.draft.revision;
    const wait=end=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok());
    const saved=wait('/draft'),snapshot=wait('/snapshot');
    await hit($('.live-quickbuttons [data-command-id="system.save"]'));
    await (await saved).finished();await (await snapshot).finished();
    assert.ok(mem.draft.revision>revision);
  };
  const open=async n=>{
    const row=$('.k-tree-panel [data-sketch-id="'+sid+'"]');
    if(phone&&!await row.isVisible())await hit($('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await hit(row);await hit($('[data-sketch-edit-id="'+sid+'"]'));
    await $('[data-testid="cad-sketch-overlay"][data-entity-count="'+n+'"]').waitFor();
    const collapse=$('.k-mobile-navigation button[aria-pressed=true]');
    if(phone&&await collapse.count())await hit(collapse);
  };
  const command=async(id,panel)=>{
    if(panel)await hit($('.k-command-ribbon [aria-label="Показать все команды панели «'+panel+'»"]'));
    await hit($((panel?'.k-panel-drop':'.k-command-ribbon')+' [data-command-id="'+id+'"]').first());
  };
  const checkVolume=async(n,d)=>{
    await ready('kompas',3);
    await command('part.measure');
    const volume=$('.k-measure [data-measure="volume"]');
    const v=Number(await volume.getAttribute('data-value'));
    assert.ok(Math.abs(v-plateVolume(n,d))<1e-4,v+' ≠ '+plateVolume(n,d));
    await shot('volume-'+n+'-'+d);
    await hit($('.k-measure [aria-label="Закрыть измерения"]'));
  };
  const setupForm=async(edit)=>{
    await form.waitFor();
    if(edit)await form.getByLabel('Массив эскиза').selectOption({index:1});
    else await hit(form.getByRole('button',{name:'Все',exact:true}));
    const fields=ring?(edit?{'Число':3,'Угол, °':180}:{'Число':4,'Угол, °':360}):
      (edit?{'Столбцы':3,'Шаг X':8}:{'Столбцы':2,'Строки':1,'Шаг X':7});
    for(const [label,v] of Object.entries(fields))await form.getByLabel(label,{exact:true}).fill(String(v));
    const box=await form.boundingBox();
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=page.viewportSize().width+.5);
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'form overflow');
    await shot(edit?'edit':'create');
    await hit(form.getByRole('button',{name:edit?'Применить':'ОК',exact:true}));
    await form.waitFor({state:'detached'});
  };
  try{
    page.setDefaultTimeout(9500);
    await page.goto(src);await ready('kompas',3);
    await open(1);
    await $('.part-editor-select').selectOption('fusion');
    await hit($('[data-sketch-group="SketchConstraintsPanel"]'));
    await hit($('[data-native-menu-command="SketchAutoConstraintAndDimCmd"]'));
    await hit($('.shape-entry').getByRole('button',{name:'ОК'}));
    await $('.shape-entry').waitFor({state:'detached'});
    await hit($('[data-sketch-group="SketchCreatePanel"]'));
    const native=(ring?'Circular':'Rectangular')+'SketchPatternCommand';
    await hit($('[data-native-menu-command="'+native+'"]'));
    await setupForm(false);
    await hit($('.live-sketch-finish [data-native-command="SketchStop"]'));
    await $('.live-workarea[data-workspace="solid"]').waitFor();
    await ready('fusion',3);await save();
    const p=structuredClone(sketch().patterns[0]);
    assert.equal(p.mode,action);assert.equal(p.copies.length,ring?3:1);
    await page.reload();await ready('fusion',3);
    await mode('kompas',3);
    await checkVolume(ring?4:2,3);
    await open(ring?4:2);
    await command(action,'Изменение');
    await setupForm(true);
    await command('sketch.setDimension','Ограничения');
    await hit($('.k-inspection .k-check-row').first());
    const dimension=$('.parameter-panel:visible').filter({hasText:'Изменить размер'});
    await dimension.locator('input').fill('4');
    await hit(dimension.getByRole('button',{name:'Применить'}));
    await dimension.waitFor({state:'hidden'});
    await hit($('.k-qa [data-command-id="sketch.finish"]'));
    await checkVolume(3,4);
    await mode('fusion',3);await save();
    const q=sketch().patterns[0];
    assert.equal(q.id,p.id);assert.equal(q.copies[0],p.copies[0]);
    assert.equal(q.copies.length,2);
    assert.equal(q.values[ring?'angle':'dx'],ring?180:8);
    assert.equal(part().dimensions.at(-1).value,4);
    if(process.env.ASA_CAD_PATTERN_EVIDENCE)await writeFile(path.join(process.env.ASA_CAD_PATTERN_EVIDENCE,
      screen+'-plate'+(ring?'-ring':'')+'.asa-cad.json'),JSON.stringify(part()));
    for(const c of sketch().entities.slice(1))assert.ok(Math.abs(c.data.diameter-4)<1e-6);
    await page.reload();await ready('fusion',3);
    await mode('vassalite',3);await shot('asa3d');
    await mode('kompas',3);await checkVolume(3,4);
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,name,'ASA Lab mock, 80×40, Ø38 cut, Ø3→4 pin, persisted edit and OCC volume');
  }catch(e){
    await shot('failure');
    console.error(screen,name,await form.allInnerTexts(),errs,errorlog);
    throw e;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{
  for(const phone of [false,true])await verifyBrokenProfile(browser,phone);
  for(const phone of [false,true])for(const ring of [false,true])await verify(browser,phone,ring);
}
finally{await browser.close();}
