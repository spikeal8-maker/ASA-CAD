import {sheetChecks} from './sheet-sections.mjs';
import {bottomChecks} from './drawing-bottoms.mjs';
import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

await mkdir(root,{recursive:true});
const browser=await chromium.launch();
async function run(touch){
  const prefix=root+'/'+(touch?'phone':'desktop')+'-pocket';
  const p=await browser.newPage({viewport:touch?{width:360,height:800}:{width:1440,height:900},hasTouch:touch,isMobile:touch});
  p.setDefaultTimeout(20000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const hit=l=>touch?l.tap():l.click();
  const btn=name=>p.getByRole('button',{name,exact:true});
  const snap=id=>p.screenshot({path:prefix+'-'+id+'.png'});
  const canvas=p.locator('.kd-canvas'),d=p.locator('dialog.kd-solid');
  const ready=p.locator('[data-testid="cad-viewport"][data-bounds*=","]');
  const wait=()=>ready.locator('canvas').waitFor({timeout:90000});
  const go3d=()=>hit(p.locator('.kd-viewbar .kd-to-part'));
  const storage=url=>p.evaluate(url=>{
    const v=JSON.parse(localStorage.getItem('asa-cad-local-project:'+url.split('/').pop()+':state'));
    return {revision:v.revision,doc:JSON.parse(v.serializedDocument),link:v.launcher.drawingLink};
  },url);
  const field=(role,label)=>d.locator('.kd-cut').filter({hasText:'· '+role+' ·'}).getByLabel(label);
  const tip=bottomChecks({p,d,field,btn,hit,snap,wait});
  const depth=role=>field(role,/Глубина выреза/);
  async function back(){
    await p.reload();await wait();
    await hit(p.locator('.asa-link-button'));await hit(btn('Открыть чертёж'));await canvas.waitFor();
    await go3d();await d.getByLabel('Связанная деталь').selectOption({index:1});
    await d.locator('.kd-cut-params').first().waitFor();
  }
  try{
    await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await hit(p.locator('.workshop-lessons button').filter({hasText:'Ступенчатая опора'}));
    await canvas.waitFor();const source=p.url();
    await snap('drawing');await go3d();await hit(btn('По проекциям'));await hit(d.locator('summary'));
    for(const role of ['Сверху','Спереди'])assert.equal(await field(role,/Способ выреза/).inputValue(),'trace');
    assert.equal(await depth('Сверху').inputValue(),'12.5');
    assert.equal(await depth('Спереди').inputValue(),'7');
    await d.locator('.kd-cuts').evaluate(el=>el.scrollIntoView({block:'center'}));await snap('automatic');
    await field('Спереди',/Способ выреза/).selectOption('blind');
    await d.getByText(/Ручной выбор меняет только деталь/).waitFor();
    await depth('Спереди').fill('0');
    assert.ok(await btn('Построить 3D').isDisabled());
    await depth('Спереди').fill('7');
    assert.equal(await d.locator('polygon.pocket').count(),2);
    assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await d.locator('.kd-cuts').evaluate(el=>el.scrollIntoView({block:'center'}));await snap('setup');
    await hit(btn('Построить 3D'));await wait();await snap('preview');
    const orient=d.getByLabel('Ориентация модели');
    await orient.selectOption('front');await p.waitForTimeout(350);await snap('front');
    await orient.selectOption('top');await p.waitForTimeout(350);await snap('top');
    await hit(btn('Создать в новой вкладке'));await d.waitFor({state:'detached'});await wait();
    const target=p.url(),before=await storage(target);
    const cuts=doc=>doc.features.filter(f=>f.parameters.end==='blind').map(f=>[f.parameters.entrySide,f.parameters.distance]);
    assert.deepEqual(cuts(before.doc),[['max',12.5],['min',7]]);
    await snap('part');await back();
    assert.equal(await depth('Сверху').inputValue(),'12.5');
    await depth('Спереди').fill('50');await hit(btn('Построить 3D'));
    await d.getByRole('alert').waitFor({timeout:60000});
    assert.match(await d.getByRole('alert').innerText(),/Глубина/);await snap('error');
    assert.deepEqual(await storage(target),before);
    await depth('Спереди').fill('14');await field('Спереди',/Сторона выреза/).selectOption('max');await tip.choose();
    await hit(btn('Построить 3D'));await wait();
    await orient.selectOption('back');await p.waitForTimeout(350);await snap('back');
    await hit(btn('Обновить деталь'));
    await d.waitFor({state:'detached'});await wait();
    assert.equal(p.url(),target);const after=await storage(target);
    assert.equal(after.doc.documentId,before.doc.documentId);
    assert.equal(after.revision,before.revision+1);
    assert.deepEqual(cuts(after.doc),[['max',12.5],['max',14]]);
    await snap('revised');
    await back();assert.equal(await depth('Спереди').inputValue(),'14');
    assert.equal(await field('Спереди',/Сторона выреза/).inputValue(),'max');
    await d.locator('.kd-cuts').evaluate(el=>el.scrollIntoView({block:'center'}));await snap('opened');
    const sheets=sheetChecks({p,hit,d,btn,wait,snap,touch,storage,prefix});
    await sheets.insert(source,after);
    if(touch&&!await p.locator('.kd-panel').isVisible())await hit(p.getByLabel('Параметры',{exact:true}).first());
    await hit(p.locator('.kd-panel-tabs button').first());
    await hit(p.locator('.kd-tree button').filter({hasText:/Ломаная 6$/}));
    if(touch&&!await p.locator('.kd-panel').isVisible())await hit(p.getByLabel('Параметры',{exact:true}).first());
    const height=p.getByLabel('Глубина отверстия, мм');
    assert.equal(await height.inputValue(),'12.5');
    await height.fill('16,5');await tip.point();await snap('depth');await hit(btn('Применить'));
    if(touch&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
    await hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+'[data-command-id="system.save"]').first());
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor({timeout:60000});
    await p.locator('.asa-link-report').waitFor();
    assert.match(await p.locator('.asa-link-report').innerText(),/Перестроено/);await snap('rebuild');
    const changed=await storage(target),drawing=await sheets.verify(source,target,changed);
    assert.equal(changed.doc.documentId,before.doc.documentId);
    assert.deepEqual(cuts(changed.doc),[['max',16.5],['max',14]]);
    const dimension=drawing.sheets[0].entities.find(g=>g.type==='linear'&&g.points[0][0]===105);
    assert.equal(dimension.points[0][1]-dimension.points[1][1],16.5);
    await hit(p.getByRole('tab',{name:/Ступенчатая опора — Деталь/}));
    await wait();assert.equal(p.url(),target);await back();
    assert.equal(await depth('Сверху').inputValue(),'16.5');
    await d.locator('.kd-cuts').evaluate(el=>el.scrollIntoView({block:'center'}));await snap('linked');await tip.check(changed.doc);
    for(const [name,value] of Object.entries({before:before.doc,after:after.doc,source:drawing,changed:changed.doc}))
      await writeFile(prefix+'-'+name+'.asa-cad.json',JSON.stringify(value));
    assert.deepEqual(errors,[]);
    console.log(touch?'phone':'desktop','PASS pockets, local depth, invalid cut, reverse side, original part, reopen');
  }catch(error){await snap('failure');console.log(p.url(),errors,await d.locator('[role=alert]').allTextContents());throw error;}
  finally{await p.close();}
}
try{await run(false);await run(true);}finally{await browser.close();}
