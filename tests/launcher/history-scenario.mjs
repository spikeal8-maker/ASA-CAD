import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {fixture} from '../m3/reference-fixture.ts';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';

export async function historyScenario(browser,phone,model,title,kind,test){
  const folder=process.env.ASA_HISTORY_SHOTS??'test-results/history';
  await mkdir(folder,{recursive:true});
  const screen=phone?'phone':'desktop';
  const file=folder+'/'+screen+'-'+kind+'-';
  const {ctx,page,src,mem,errs,errorlog,requests}=await setup(browser,phone);
  const target=mem.draft.document;
  Object.assign(target,structuredClone(model),{documentId:target.documentId,
    metadata:{...model.metadata,cadEditor:'fusion'},title:mem.project.title=title});
  const {click,hit,mode,ready}=partActions(page,phone);
  const shot=label=>page.screenshot({path:file+label+'.png'});
  const steps=page.locator('dialog.cad-step-sheet');
  const step=id=>steps.locator('[data-step-id="'+id+'"]');
  const action=name=>hit(steps.getByRole('button',{name,exact:true}));
  const settled=()=>steps.locator('.step-model [data-state=ready] canvas').waitFor({timeout:60000});
  const n=model.features.length;
  async function fit(loc=steps){
    assert.ok(await loc.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.scrollWidth<=el.clientWidth+1&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
    }),'Dialog outside the viewport');
  }
  async function open(editor,id){
    if(editor==='kompas'&&phone&&!await page.locator('.k-tree-panel').isVisible())
      await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
    if(editor==='vassalite')await click('История построения');
    await click('Управление операциями');
    await hit(step(id));await fit();
  }
  async function close(editor){
    await action('Закрыть операции');
    if(editor==='vassalite')await click('Закрыть историю');
    await ready(editor,n);
  }
  async function save(editor,volume){
    const req=end=>page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(end)&&r.ok());
    const both=Promise.all([req('/draft'),req('/snapshot')]);
    if(editor==='vassalite')await click('Сохранить');
    else await hit(page.locator((editor==='kompas'?'.k-command-ribbon':'.live-quickbuttons')+' [data-command-id="system.save"]').first());
    for(const res of await both)await res.finished();
    const doc=mem.draft.document;
    assert.equal(doc.metadata.cadEditor,editor);
    await writeFile(file+editor+'.asa-cad.json',JSON.stringify(doc));
    const saved=fixture(structuredClone(doc));
    try{await saved.build(typeof volume==='function'?volume(doc):volume);}finally{saved.app.dispose();}
    await page.reload();await ready(editor,n);
    return doc;
  }
  try{
    page.setDefaultTimeout(25000);
    await page.goto(src);await ready('fusion',n);
    await test({page,shot,step,steps,open,close,action,hit,click,fit,save,settled,requests,mode:m=>mode(m,n)});
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',screen,title,'Fusion → КОМПАС → ASA 3D → Fusion · save, snapshot, reload, OCC');
  }catch(e){
    await shot('failure');
    console.error(screen,errs,errorlog,(await page.locator('body').innerText()).slice(-800));
    throw e;
  }finally{await ctx.close();}
}
