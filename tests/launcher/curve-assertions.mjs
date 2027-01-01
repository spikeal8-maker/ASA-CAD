import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {fixture} from '../m3/reference-fixture.ts';

export async function beforeEdit(t,phone,model,type){
  await t.shot('before');
  const dir=process.env.ASA_HISTORY_SHOTS??'test-results/history';
  await writeFile(dir+'/'+(phone?'phone':'desktop')+'-'+type+'-before.asa-cad.json',JSON.stringify(model));
}

export async function windowPlate(){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}});
    await t.run({id:'sketch.shape',payload:{sketchId,mode:'sketch.ellipse',segments:13,
      points:[[-36,0],[-6,0],[-36,18]]}});
    const entityIds=t.doc().sketches[0].curves[0].outputs;
    await t.run({id:'sketch.change',payload:{sketchId,mode:'sketch.patternCircle',entityIds,
      anchor:[0,0],copy:true,picks:[],values:{count:2,angle:360}}});
    await t.run({id:'sketch.shape',payload:{sketchId,mode:'sketch.polyline',
      points:[[-72,-35],[72,-35],[72,35],[-72,35],[-72,-35]]}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await t.build(volume(t.doc()));
    return JSON.parse(t.save());
  }finally{t.app.dispose();}
}

export async function drag(page,phone,handle){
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

// Independent ∫y dx × 10 for these fixtures. Polynomial terms follow by
// integrating the four Catmull–Rom spans, quartic cap or two cubic shoulders.
// The rational cap uses composite Simpson integration, independent of OCC.
export function volume(part){
  const {entities,curves}=part.sketches[0];
  const [curve]=curves,h=curve.points[2][1];
  const chord=5*Math.abs(entities.reduce((sum,{data:{from:[x,y],to:[u,v]}})=>sum+x*v-y*u,0));
  let expected;
  if(curves.length===2)expected=768+188*curve.points.at(-1)[1];
  else if(curve.mode==='sketch.ellipse')expected=10*(144*70-60*Math.PI*h);
  else if(curve.mode==='sketch.spline')expected=9000+h*380/3;
  else if(curve.mode==='sketch.controlSpline')expected=9000+h*592/7;
  else{
    const w=curve.size/(1-curve.size),n=2048;
    let integral=0;
    for(let i=1;i<n;i++){
      const t=i/n,d=1+2*(w-1)*t*(1-t),y=32*w*t*(1-t)/d;
      const dx=40/d+40*(w-1)*(2*t-1)**2/d**2;
      integral+=(i%2?4:2)*y*dx;
    }
    expected=9000+10*integral/(3*n);
  }
  assert.ok(Math.abs(expected-chord)>.1,'Fixture must distinguish exact and polygonal solids');
  return expected;
}

async function paths(form){
  return form.locator('path[data-profile-curve]').evaluateAll(nodes=>nodes.map(el=>{
    const d=el.getAttribute('d');
    const {x,y}=el.getPointAtLength(el.getTotalLength()/2);
    const {width,height}=el.getBBox();
    return {d,x,y,width,height};
  }));
}

export async function checkCurve(form,type,value){
  const all=await paths(form),[p]=all;
  if(type==='ellipse'){
    assert.equal(all.length,2,'Pattern copy must follow the ellipse');
    assert.equal(await form.locator('line').count(),4);
    for(const {d,width,height} of all){
      assert.equal(d.split(' A ').length,5);
      assert.ok(Math.abs(width-60)<.01&&Math.abs(height-2*value)<.01);
    }
    return signature(all);
  }
  const height=type==='controlSpline'?value*3/8:type==='conic'?16*value:value;
  assert.match(p.d,/^M [^L]+ C /);
  assert.ok(Math.abs(p.x)<.03&&Math.abs(p.y+height)<.03,'Spline crown is not on the analytic curve');
  assert.equal(await form.locator('line').count(),5,'Only straight shoulders should be segments');
  const vertex=form.page().locator('svg[aria-label="Вершины профиля"]');
  assert.equal(await vertex.locator('[data-vertex]').count(),6,'Solver chords are not profile vertices');
  assert.equal(await vertex.locator('[data-profile-curve]').count(),1);
  return signature([p]);
}

function signature(paths){
  return paths.map(({d})=>d.match(/[-+.\de]+/gi).map(v=>+Number(v).toFixed(5)));
}

export async function checkJoint(form,[x,y]){
  const curves=await paths(form);
  assert.equal(await form.locator('line').count(),1);
  for(const {d} of curves)assert.equal(d.split(' C ').length,2,'Each shoulder is one exact cubic');
  const [left,right]=signature(curves);
  assert.deepEqual(left.slice(-4),[x-8,-y,x,-y]);
  assert.deepEqual(right.slice(0,4),[x,-y,x+8,-y]);
  return [left,right];
}

export async function undoCurve(t,id,before,after){
  const form=t.page.locator('form[data-curve-control]');
  for(const [command,want] of [['Отменить',before],['Повторить',after]]){
    await t.click(command);
    await t.open('vassalite',id);await t.action('Изменить профиль');
    await form.waitFor();
    assert.deepEqual(signature(await paths(form)),want);
    await t.hit(t.page.getByRole('button',{name:'Закрыть профиль'}));await t.close('vassalite');
  }
}
