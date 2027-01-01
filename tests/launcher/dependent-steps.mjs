import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {dependentHistorySample,dependentHistoryVolume} from '../m3/dependent-history-sample.ts';
import {historyScenario} from './history-scenario.mjs';

const original=await dependentHistorySample();
const ids=original.features.map(f=>f.id);
const [base,boss,hub,round,cut,pad]=ids;
const moved=[base,pad,boss,hub,round,cut];
async function run({step,steps,shot,action,hit,open,close,fit,save,mode,settled,requests,click}){
  const check=async order=>{
    await step(boss).waitFor();
    assert.deepEqual(await steps.locator('[data-step-id]').evaluateAll(els=>els.map(e=>e.dataset.stepId)),order);
  };
  const expected=async(order,editor)=>{
    await open(editor,boss);await check(order);await close(editor);
  };
  for(const editor of ['fusion','kompas','vassalite']){
    const down=editor!=='kompas',before=down?ids:moved,after=down?moved:ids;
    if(editor!=='fusion')await mode(editor);
    await open(editor,hub);await check(before);
    assert.ok(await steps.getByRole('button',{name:'Ниже',exact:true}).isDisabled());
    await action('Перейти к началу группы · Бобышка');
    assert.equal(await step(boss).getAttribute('aria-current'),'step');
    async function review(){
      await action(down?'Ниже':'Выше');
      const display=steps.locator('.cad-order-review');
      await display.locator('[data-state=ready] canvas').waitFor({timeout:60000});
      assert.deepEqual(await display.locator('[data-group=true] b').allTextContents(),
        ['Бобышка','Втулка','Скругление','Фаска']);
      assert.deepEqual(await display.locator('li b').allTextContents(),
        after.slice(1).map(id=>original.features.find(f=>f.id===id).name));
      await fit();
    }
    const writes=requests.length;
    await review();await shot(editor);await action('Отмена');await check(before);
    assert.equal(requests.length,writes);
    await review();await action('Применить порядок');await settled();await check(after);
    await shot(editor+'-applied');await close(editor);
    if(editor==='vassalite'){
      await click('Отменить');await expected(before,editor);
      await click('Повторить');await expected(after,editor);
    }
    const doc=await save(editor,dependentHistoryVolume);
    assert.deepEqual(doc.features.map(f=>f.id),after);
    assert.deepEqual(doc.stableReferences.map(r=>r.id),original.stableReferences.map(r=>r.id));
    assert.deepEqual(doc.sketches.map(s=>s.support),original.sketches.map(s=>s.support));
  }
  await mode('fusion');await expected(moved,'fusion');await shot('reopened');
}
const browser=await chromium.launch();
try{
  for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))
    await historyScenario(browser,phone,original,'Опорная плита','branch',run);
}finally{await browser.close();}
