import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {historyScenario} from './history-scenario.mjs';
import {near} from '../m3/reference-fixture.ts';
import {fixedSegment,segmentVolume} from '../m3/tangent-profile-fixed-sample.ts';
import assert from 'node:assert/strict';

const browser=await chromium.launch();
try{
  for(const major of [false,true]){
    const kind=major?'major':'chord';
    if(process.argv[3]&&process.argv[3]!==kind)continue;
    const original=await fixedSegment({major});
    const chord=original.sketches[0].entities.find(e=>e.type==='line').data;
    // Retain the branch through a semicircle, including an editor switch
    // while the centre is exactly on the chord.
    const radii=major?[5,3,6,7]:[5,6,7,8];
    for(const phone of [true,false]){
      if(process.argv[2]&&process.argv[2]!==(phone?'phone':'desktop'))continue;
      await historyScenario(browser,phone,original,major?'Большая дуга':'Фиксированная хорда',kind,async t=>{
        const id=original.features[0].id,form=t.page.locator('dialog.a3-profile form:visible');
        const get=label=>form.getByLabel(label,{exact:true});
        for(const [i,mode] of ['fusion','kompas','vassalite','fusion'].entries()){
          if(i)await t.mode(mode);
          await t.open(mode,id);await t.action('Изменить профиль');
          const r=get('Радиус'),x=get('Центр X'),y=get('Центр Y');
          near(+await r.inputValue(),radii[i]);
          assert.ok(await x.isDisabled()&&await y.isDisabled());
          if(i===3)break;
          if(!i){await r.fill('2');assert.ok(await form.locator('[type=submit]').isDisabled());await t.shot('blocked');}
          const value=radii[i+1];
          await r.fill(String(value));
          const h=(major?1:-1)*Math.sqrt(value*value-9);
          near(+await x.inputValue(),0);near(+await y.inputValue(),h);
          await t.shot(mode);
          await t.hit(form.locator('[type=submit]'));await form.waitFor({state:'hidden'});await t.settled();await t.shot(mode+'-result');await t.close(mode);
          const doc=await t.save(mode,segmentVolume(value,major));
          const sketch=doc.sketches[0],e=sketch.entities.find(e=>e.type==='arc').data;
          assert.deepEqual(sketch.entities.find(e=>e.type==='line').data,chord);
          near(e.center[0],0);near(e.center[1],h);near(e.radius,value);
          assert.deepEqual(sketch.constraintIds,original.sketches[0].constraintIds);
          assert.equal(doc.dimensions[0].value,value);
        }
      });
    }
  }
}finally{await browser.close();}
