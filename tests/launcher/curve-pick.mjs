import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {setup} from './lab-house.mjs';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {fixture} from '../m3/reference-fixture.ts';

async function sample(){
  const f=fixture(),{run}=f;
  try{
    await run({id:'feature.box',payload:{sizeX:90,sizeY:72,sizeZ:6}});
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}});
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.ellipse',segments:13,
      points:[[-24,0],[-13,0],[-24,8]]}});
    await run({id:'sketch.line',payload:{sketchId,from:[0,-22],to:[0,22]}});
    await run({id:'sketch.finish',payload:{sketchId}});
    return {sketchId,original:structuredClone(f.doc())};
  }finally{f.app.dispose();}
}
const {sketchId,original}=await sample();
const dir=process.env.ASA_HISTORY_SHOTS??'test-results/history';
await mkdir(dir,{recursive:true});
async function verify(browser,phone){
  const {page,ctx,mem,src,errs,errorlog}=await setup(browser,phone);
  const target=mem.draft.document,screen=phone?'phone':'desktop';
  const file=dir+'/'+screen+'-curve-pick-';
  Object.assign(target,structuredClone(original),{documentId:target.documentId,
    metadata:{cadEditor:'kompas'},title:mem.project.title='Эллипсы и ось'});
  const L=s=>page.locator(s),hit=l=>phone?l.tap():l.click();
  const shot=s=>page.screenshot({path:file+s+'.png'});
  const form=L('.shape-entry'),ok=form.getByRole('button',{name:'ОК',exact:true});
  const svg=L('[data-testid=cad-sketch-interaction][data-tool^="sketch."]');
  const overlay=n=>L('[data-testid="cad-sketch-overlay"][data-entity-count="'+n+'"]').waitFor();
  async function point(x,y){
    const [u,v]=await svg.locator(':scope > g').evaluate((g,[x,y])=>{
      const p=new DOMPoint(x,-y).matrixTransform(g.getScreenCTM());return [p.x,p.y];
    },[x,y]);
    if(phone)await page.touchscreen.tap(u,v);else await page.mouse.click(u,v);
  }
  async function cmd(id){
    await hit(L('.k-command-ribbon [aria-label="Показать все команды панели «Изменение»"]'));
    await hit(L('.k-panel-drop [data-command-id="'+id+'"]').first());
    await form.waitFor();
  }
  async function selected(count,preview){
    await form.locator('small').first().filter({hasText:'· '+count}).waitFor();
    assert.equal(await svg.locator('[data-curve-ghost][transform]').count(),preview);
    assert.ok(await svg.locator('line').count()<=1,'Only the axis may be a line');
  }
  async function apply(n){
    await hit(ok);await form.waitFor({state:'detached'});await overlay(n);
  }
  async function open(n){
    const row=L('.k-tree-panel [data-sketch-id="'+sketchId+'"]');
    await L('.asa-editor-root[data-mode=kompas] .cad-app').waitFor();
    if(phone&&!await row.isVisible())await hit(L('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    await hit(row);await hit(L('[data-sketch-edit-id="'+sketchId+'"]'));
    await overlay(n);
    const collapse=L('.k-mobile-navigation button[aria-pressed=true]');
    if(phone&&await collapse.count())await hit(collapse);
  }
  async function save(){
    await hit(L('.live-sketch-finish [data-native-command="SketchStop"]'));
    await L('.live-workarea[data-workspace="solid"]').waitFor();
    const writes=['/draft','/snapshot'].map(end=>page.waitForResponse(
      r=>r.url().endsWith(end)&&r.request().method()==='PUT'&&r.ok()));
    await hit(L('.live-quickbuttons [data-command-id="system.save"]'));await Promise.all(writes);
  }
  try{
    page.setDefaultTimeout(20000);
    await page.goto(src);
    await open(14);

    for(const mode of ['rotate','scale','patternCircle']){
      await cmd('sketch.'+mode);await point(-24,-8);
      await selected(1,mode==='patternCircle'?3:1);
      await hit(form.getByLabel('Отменить построение'));
      await form.waitFor({state:'detached'});
    }
    await cmd('sketch.mirror');
    await point(-24,8);await selected(1,0);assert.ok(await ok.isDisabled());
    await point(-24,-8);await selected(0,0);
    await point(0,12);await point(-24,8);
    assert.ok(await ok.isDisabled(),'A chord must not become the mirror axis');
    await point(0,12);await point(0,12);await selected(2,1);
    await shot('mirror');await apply(27);
    await cmd('sketch.move');
    await point(24,-8);await selected(1,1);
    await form.getByLabel('ΔX').fill('0');await form.getByLabel('ΔY').fill('4');
    await shot('move');await apply(27);
    await L('.part-editor-select').selectOption('fusion');
    await hit(L('[data-sketch-group="SketchCreatePanel"]'));
    await hit(L('[data-native-menu-command="RectangularSketchPatternCommand"]'));
    await form.waitFor();
    await form.getByLabel('Столбцы').fill('1');await form.getByLabel('Шаг Y').fill('-20');
    await point(-24,-8);await selected(1,1);
    await point(-13,0);await selected(0,0);
    await point(-24,-8);await selected(1,1);
    await shot('array');await apply(40);
    await save();
    const doc=mem.draft.document,sketch=doc.sketches.find(s=>s.id===sketchId);
    const [source,copy]=sketch.curves;
    assert.equal(sketch.curves.length,2);
    assert.equal(source.outputs.length,13);assert.equal(copy.outputs.length,13);
    assert.equal(copy.clockwise,true);
    assert.ok(Math.hypot(copy.points[0][0]-24,copy.points[0][1]-4)<1e-7);
    assert.deepEqual(sketch.patterns[0].sources,source.outputs);
    assert.equal(sketch.patterns[0].copies.length,13);
    assert.deepEqual(sketch.entities[13].data.to,[0,22]);
    await writeFile(file+'array.asa-cad.json',JSON.stringify(doc));
    await page.reload();await L('.asa-editor-root[data-mode=fusion] .cad-app').waitFor();
    await L('.part-editor-select').selectOption('kompas');
    await open(40);await cmd('sketch.patternGrid');
    await form.getByLabel('Массив эскиза').selectOption({index:1});
    await selected(1,1);
    assert.equal(await form.getByLabel('Шаг Y').inputValue(),'-20');
    await form.getByLabel('Шаг Y').fill('19');await shot('edit');
    await hit(form.getByRole('button',{name:'Применить',exact:true}));
    await form.waitFor({state:'detached'});await overlay(40);
    await L('.part-editor-select').selectOption('fusion');await save();
    const fixed=mem.draft.document;
    const updated=fixed.sketches.find(s=>s.id===sketchId).patterns[0];
    assert.equal(updated.values.dy,19);assert.deepEqual(updated.copies,sketch.patterns[0].copies);
    await writeFile(file+'edit.asa-cad.json',JSON.stringify(fixed));
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'whole ellipse toggle, line axis, mirror, move, Fusion array, reload and linked edit in KOMPAS');
  }catch(e){
    await shot('failure');console.error(screen,await form.allInnerTexts(),errs,errorlog);throw e;
  }finally{await ctx.close();}
}
const browser=await chromium.launch();
try{for(const phone of [true,false])await verify(browser,phone);}
finally{await browser.close();}
