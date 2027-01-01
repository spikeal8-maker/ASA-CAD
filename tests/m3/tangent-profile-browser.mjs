import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {fixture,near} from './reference-fixture.ts';
import {tangentCap,tangentVolume,shoulderVolume} from './tangent-profile-sample.ts';

const model=await tangentCap();
const folder=process.env.ASA_TANGENT_SHOTS??'test-results/tangent';
await mkdir(folder,{recursive:true});
async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const target=mem.draft.document;
  Object.assign(target,structuredClone(model),{documentId:target.documentId,metadata:{cadEditor:'fusion'},
    title:mem.project.title='Сопряжённые дуги'});
  const {click,hit,mode,ready}=partActions(page,phone);
  const screen=phone?'phone':'desktop';
  const base=folder+'/'+screen+'-tangent-';
  const shot=id=>page.screenshot({path:base+id+'.png'});
  const $=s=>page.locator(s);
  const dialog=$('dialog.a3-profile'),form=dialog.locator('form:visible'),steps=$('dialog.cad-step-sheet');
  const field=name=>form.getByLabel(name,{exact:true});
  const apply=form.locator('button[type=submit]');
  const check=async(r,x,y)=>{
    near(+await field('Радиус').inputValue(),r);near(+await field('Диаметр').inputValue(),2*r);
    near(+await field('Центр X').inputValue(),x);near(+await field('Центр Y').inputValue(),y);
  };
  async function open(editor){
    if(editor==='vassalite'){
      await click('История построения');await hit($('[data-profile]').first());
    }else{
      if(editor==='kompas'&&phone&&!await page.getByRole('button',{name:'Управление операциями'}).isVisible())
        await hit($('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
      await click('Управление операциями');
      await hit(steps.locator('[data-step-id="'+model.features[0].id+'"]'));
      await click('Изменить профиль');
    }
    await field('Радиус').waitFor();
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1));
  }
  async function end(editor){
    await hit(apply);await dialog.waitFor({state:'hidden',timeout:45000});
    if(editor!=='vassalite'){
      await steps.locator('.step-model [data-state=ready] canvas').waitFor({timeout:60000});
      await click('Закрыть операции');
    }
    await ready(editor,1);
  }
  async function save(editor,id,r,x,y,shoulder=4){
    const req=end=>page.waitForResponse(q=>q.url().endsWith(end)&&q.request().method()==='PUT'&&q.ok());
    const draft=req('/draft'),snapshot=req('/snapshot');
    if(editor==='vassalite')await click('Сохранить');
    else await hit($((editor==='kompas'?'.k-command-ribbon':'.live-quickbuttons')+' [data-command-id="system.save"]').first());
    await (await draft).finished();await (await snapshot).finished();
    const p=structuredClone(mem.draft.document),s=p.sketches[0];
    const expected=shoulder===4?tangentVolume(r):shoulderVolume(r);
    assert.deepEqual(p.features.map(f=>f.id),model.features.map(f=>f.id));
    assert.deepEqual(s.entities.map(e=>e.id),model.sketches[0].entities.map(e=>e.id));
    assert.deepEqual(s.constraintIds,model.sketches[0].constraintIds);
    assert.deepEqual(s.dimensionIds,model.sketches[0].dimensionIds);
    assert.deepEqual(p.dimensions.map(d=>d.value),[r,shoulder,4]);
    const [main,left,right,line]=s.entities.map(e=>e.data);
    near(main.center[0],x);near(main.center[1],y);
    for(const [donor,p] of [[left,line.from],[right,line.to]]){
      const [u,v]=donor.center;
      near(Math.hypot(u-x,v-y),r-donor.radius);
      near(p[0],u);near(p[1],v-donor.radius);
    }
    await writeFile(base+id+'.asa-cad.json',JSON.stringify(p));
    const local=fixture(p);
    try{await local.build(expected);}finally{local.app.dispose();}
    await page.reload();await ready(editor,1);await shot(id+'-saved');
  }
  async function edit(editor,before,r,x,y){
    await open(editor);
    near(+await field('Радиус').inputValue(),before);
    if(editor==='fusion'){
      await field('Радиус').fill('3');
      assert.ok(await apply.isDisabled());
      await form.getByRole('alert').waitFor();
      await hit(form.getByRole('button',{name:'Сбросить'}));
      await check(12,0,0);
    }
    await field('Центр X').fill(String(x));await field('Центр Y').fill(String(y));
    if(editor==='kompas')await field('Диаметр').fill(String(2*r));
    else await field('Радиус').fill(String(r));
    await check(r,x,y);
    await shot(editor+'-edit');await end(editor);
    if(editor==='vassalite'){
      await click('Отменить');await ready(editor,1);await open(editor);
      await check(14,-1,0);await click('Закрыть профиль');
      await click('Повторить');await ready(editor,1);
    }
    await save(editor,editor,r,x,y);
  }
  try{
    page.setDefaultTimeout(20000);
    await page.goto(src);await ready('fusion',1);
    await edit('fusion',12,13,1,-1);
    await mode('kompas',1);await edit('kompas',13,14,-1,0);
    await mode('vassalite',1);await edit('vassalite',14,15,2,1);
    await open('vassalite');await check(15,2,1);
    await form.locator('.a3-round-label select').selectOption('1');
    assert.ok(await field('Центр X').isDisabled());
    await field('Радиус').fill('3');
    await check(3,2-Math.sqrt(143),0);await shot('shoulder-edit');
    await end('vassalite');
    await save('vassalite','shoulder',15,2,1,3);
    await mode('kompas',1);
    await hit($('.k-command-ribbon [data-command-id="part.measure"]').first());
    const volume=Number(await $('[data-measure="volume"]').getAttribute('data-value'));
    near(volume,shoulderVolume(15));await shot('volume');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,'Fusion → КОМПАС → ASA 3D, R12→13→14→15, centres, R4→3, undo/redo, four saves + reloads, volume',volume);
  }catch(error){
    await shot('failure');console.error(screen,errs,errorlog,(await $('body').innerText()).slice(-660));throw error;
  }finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await verify(browser,phone);}
finally{await browser.close();}
