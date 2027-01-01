import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {fixture} from '../m3/reference-fixture.ts';
import {curvePlate} from '../m3/curve-control-sample.ts';
import {historyScenario} from './history-scenario.mjs';

async function drag(page,phone,handle){
  const box=await handle.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  if(phone){
    const session=await page.context().newCDPSession(page);
    await page.evaluate(()=>{
      window.profileDragHandled=false;
      window.addEventListener('touchstart',e=>{window.profileDragHandled=e.defaultPrevented;},{once:true,passive:true});
    });
    for(const [type,dy] of [['touchStart',0],['touchMove',12],['touchMove',24],['touchEnd',0]])
      await session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:y-dy}]});
    // Wait for the drag's pointer capture and refit to finish before tapping
    // controls. Chromium may still coalesce the last two touch moves.
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await session.detach();
    assert.equal(await page.evaluate(()=>window.profileDragHandled),true,'profile gesture must not start a browser fling');
  }else{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y-24,{steps:5});await page.mouse.up();
  }
}
function volume(part){
  const contour=part.sketches[0].entities;
  return 5*Math.abs(contour.reduce((sum,{data:{from:[x,y],to:[u,v]}})=>sum+x*v-y*u,0));
}
async function check(browser,phone,type){
  const original=await curvePlate('sketch.'+type);
  const conic=type==='conic';
  const values=conic?[.6,.7,.5,.75]:[18,28,21,24];
  const id=original.features[0].id;
  await historyScenario(browser,phone,original,'Кронштейн · '+type,type,async t=>{
    const {page,shot,action,hit,open,close,fit,save,mode,settled}=t;
    const profile=page.locator('dialog.a3-profile');
    const form=profile.locator('form[data-curve-control]');
    const y=form.getByLabel('Y точки кривой',{exact:true});
    const field=conic?form.getByLabel('Коэффициент ρ'):y;
    async function edit(editor,expected){
      await open(editor,id);await action('Изменить профиль');
      await form.waitFor();await fit(profile);
      assert.equal(+await field.inputValue(),expected);
    }
    for(const [i,editor] of ['fusion','kompas','vassalite'].entries()){
      if(i)await mode(editor);
      if(editor==='kompas'){
        if(phone)await t.hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'}));
        const entity=page.locator('[data-sketch-entity-type="sketch.'+type+'"]');
        await hit(entity);
        assert.equal(await entity.count(),1);
        assert.equal(+await field.inputValue(),values[i]);
        await hit(profile.getByRole('button',{name:'Закрыть профиль'}));
      }else if(!phone&&editor==='fusion'){
        await page.locator('[data-timeline-sketch]').first().click({button:'right'});
        assert.equal(+await field.inputValue(),values[i]);
        await hit(profile.getByRole('button',{name:'Закрыть профиль'}));
      }
      await edit(editor,values[i]);
      if(!i){
        const prev=await y.inputValue();
        await drag(page,phone,form.locator('[data-pole="3"]'));
        assert.ok(+await y.inputValue()>+prev);
        await hit(form.getByRole('button',{name:'Сбросить'}));
        await page.waitForFunction(([e,v])=>e.value===v,[await y.elementHandle(),prev],{timeout:5000});
        assert.equal(await y.inputValue(),prev);
        await field.fill(String(values[i+1]));
        await hit(profile.getByRole('button',{name:'Закрыть профиль'}));
        await action('Изменить профиль');
        assert.equal(+await field.inputValue(),values[i]);
      }
      await field.fill(String(values[i+1]));await shot(editor);await fit(profile);
      await hit(form.locator('[type=submit]'));
      await profile.waitFor({state:'hidden'});await settled();await shot(editor+'-result');await close(editor);
      const doc=await save(editor,volume);
      const curve=doc.sketches[0].curves[0];
      assert.deepEqual(curve.outputs,original.sketches[0].curves[0].outputs);
      assert.equal(curve.mode,'sketch.'+type);
      assert.equal(conic?curve.size:curve.points[2][1],values[i+1]);
      assert.ok(Math.abs(volume(doc)-volume(original))>1);
      const edges=doc.sketches[0].entities;
      for(const [k,e] of edges.entries()){
        const [u,v]=edges[(k+1)%edges.length].data.from;
        assert.ok(Math.hypot(u-e.data.to[0],v-e.data.to[1])<1e-6,'Open profile');
      }
    }
    await mode('fusion');await edit('fusion',values.at(-1));await shot('reopened');
  });
}
async function junction(browser,phone){
  const source=fixture();
  let model;
  try{
    const sketchId=await source.run({id:'sketch.create',payload:{support:'XY'}});
    for(const points of [[[-20,0],[-10,8],[-8,10],[0,10]],[[0,10],[8,10],[10,8],[20,0]]])
      await source.run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points,segments:12}});
    await source.run({id:'sketch.line',payload:{sketchId,from:[20,0],to:[-20,0]}});
    await source.run({id:'feature.extrude',payload:{sketchId,distance:10}});
    model=JSON.parse(source.save());
  }finally{source.app.dispose();}
  await historyScenario(browser,phone,model,'Сопряжение сплайнов','joined',async t=>{
    const form=t.page.locator('form[data-curve-control]');
    const field=label=>form.getByLabel(label,{exact:true});
    const coords=[[0,10],[1,14],[-2,11],[0,12]];
    for(const [i,editor] of ['fusion','kompas','vassalite','fusion'].entries()){
      if(i)await t.mode(editor);
      await t.open(editor,model.features[0].id);
      await t.action('Изменить профиль');
      await field('Кривая профиля').selectOption(String(i%2));
      await field('Точка кривой').selectOption(i%2?'0':'3');
      const x=field('X точки кривой'),y=field('Y точки кривой');
      assert.deepEqual([+await x.inputValue(),+await y.inputValue()],coords[i]);
      if(i===3)break;
      const [u,v]=coords[i+1];
      await x.fill(String(u));await y.fill(String(v));
      await t.shot(editor);
      await t.hit(form.locator('[type=submit]'));
      await form.waitFor({state:'hidden'});await t.settled();await t.shot(editor+'-result');await t.close(editor);
      const doc=await t.save(editor,volume);
      const {curves,entities}=doc.sketches[0];
      assert.deepEqual(entities.map(e=>e.id),model.sketches[0].entities.map(e=>e.id));
      assert.deepEqual(curves[0].points.slice(-2),[[u-8,v],[u,v]]);
      assert.deepEqual(curves[1].points.slice(0,2),[[u,v],[u+8,v]]);
      for(const k of [11,12])for(const point of ['from','to'])assert.ok(Math.abs(entities[k].data[point][1]-v)<1e-6);
    }
  });
}
const browser=await chromium.launch();
try{
  for(const type of ['controlSpline','spline','conic','joined'])if(!process.argv[3]||process.argv[3]===type)
    for(const phone of [false,true])if(!process.argv[2]||process.argv[2]===(phone?'phone':'desktop'))await (type==='joined'?junction(browser,phone):check(browser,phone,type));
}finally{await browser.close();}
