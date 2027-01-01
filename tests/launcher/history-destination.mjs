import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mountingPlate,mountingVolume} from '../m3/history-destination-sample.ts';
import {historyScenario} from './history-scenario.mjs';

const original=await mountingPlate();
const ids=original.features.map(f=>f.id);
const [base,left,pattern,edge,slot,right,bore]=ids;
const moved=[base,slot,right,bore,left,pattern,edge];
async function run({step,steps,shot,action,hit,open,close,fit,save,mode,settled,requests,click}){
  const destination=steps.getByRole('combobox',{name:'Место в истории'});
  const check=async order=>{
    await step(left).waitFor();
    assert.deepEqual(await steps.locator('[data-step-id]').evaluateAll(els=>els.map(e=>e.dataset.stepId)),order);
  };
  const expected=async(order,editor)=>{
    await open(editor,left);await check(order);await close(editor);
  };
  for(const editor of ['fusion','kompas','vassalite']){
    const down=editor!=='kompas',before=down?ids:moved,after=down?moved:ids;
    if(editor!=='fusion')await mode(editor);
    await open(editor,edge);await check(before);
    assert.equal(await destination.count(),0);
    await action('Перейти к началу группы · Левая опора');
    assert.equal(await step(left).getAttribute('aria-current'),'step');
    assert.deepEqual(await destination.locator('option').evaluateAll(options=>options.map(o=>o.value)),['',slot,right]);
    await fit();
    const writes=requests.length;
    const review=async()=>{
      await destination.selectOption(down?right:slot);
      const display=steps.locator('.cad-order-review');
      await display.locator('[data-state=ready] canvas').waitFor({timeout:60000});
      assert.deepEqual(await display.locator('[data-group=true] b').allTextContents(),
        ['Левая опора','Массив отверстий','Фаска']);
      assert.deepEqual(await display.locator('li b').allTextContents(),
        after.slice(1).map(id=>original.features.find(f=>f.id===id).name));
      await fit();
    };
    if(editor==='fusion'){
      await settled();await shot('destination');
      await review();await action('Отмена');await check(before);
      assert.equal(requests.length,writes);
    }
    await review();await shot(editor);await action('Применить порядок');await settled();await check(after);
    await fit();await shot(editor+'-applied');await close(editor);
    if(editor==='vassalite'){
      await click('Отменить');await expected(before,editor);
      await click('Повторить');await expected(after,editor);
    }
    const doc=await save(editor,mountingVolume());
    assert.deepEqual(doc.features.map(f=>f.id),after);
    assert.deepEqual(doc.stableReferences,original.stableReferences);
    assert.deepEqual(doc.sketches,original.sketches);
  }
  await mode('fusion');await expected(moved,'fusion');await shot('reopened');
}
const browser=await chromium.launch();
try{
  for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))
    await historyScenario(browser,phone,original,'Монтажная плита','mounting',run);
}finally{await browser.close();}
