import assert from 'node:assert/strict';
import {createFusionPart, clickFusionPlane, saveFusionDocument} from '../m3/FusionBrowserHarness.mjs';
import {circleSketch, openParameters, panel, closeParameters, circle} from '../m3/fusion-parameters-support.mjs';
import {home, finishSketch, waitReady, measure} from '../m3/fusion-solid-flow-support.mjs';

export async function checkSolvedProfiles(browser,phone) {
  // Build the fixture through ordinary sketch commands. Reopen it at the target viewport.
  const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:phone,isMobile:phone});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const L=s=>page.locator(s);
  const hit=l=>phone?l.tap():l.click();
  const mode=phone?'phone':'desktop';
  const shot=name=>page.screenshot({path:'artifacts/launcher-browser/solved-'+mode+'-'+name+'.png'});
  try {
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    const id=await createFusionPart(page,'Два эскиза · управляющий диаметр');
    await circleSketch(page,12);
    await openParameters(page,'sketch','search');
    await panel(page).locator('[data-parameter-type="diameter"] input').fill('24');
    await hit(panel(page).locator('[data-parameters-apply]'));
    await page.waitForFunction(()=>document.querySelector('.cad-app')?.dataset.recomputeStatus==='clean' &&
      Math.abs(Number(document.querySelector('circle[data-sketch-entity-id]')?.getAttribute('r'))-12)<.01);
    await closeParameters(page,'escape');
    await finishSketch(page);
    await hit(L('.live-top [data-command-id="part.sketch.create"]'));
    await clickFusionPlane(page,'XY');
    await L('.cad-app[data-sketch-count="2"]').waitFor();
    await circle(page,[32,0],8,1);
    await finishSketch(page);
    const source=(await saveFusionDocument(page,id)).document;
    const [first,second]=source.sketches;
    const raw=first.entities[0].data;
    assert.equal(raw.diameter,12);
    assert.equal(source.dimensions[0].value,24);
    assert.equal(source.dimensions[0].driving,true);
    assert.deepEqual(source.dimensions[0].entityIds,[first.entities[0].id]);
    assert.ok(second.entities[0].data.center[0]>25,'non-overlapping secondary sketch');
    if(phone)await page.setViewportSize({width:390,height:844});
    await page.reload({waitUntil:'networkidle',timeout:60000});
    const path=sketch=>L('[data-finished-sketch="'+sketch.id+'"]');
    await path(first).waitFor();
    await path(second).waitFor();
    const view=page.getByTestId('cad-viewport');
    const canvas=view.locator('canvas[data-camera-snapshot]');
    await canvas.waitFor();
    const selected=(sketch,active=true)=>L('[data-finished-sketch="'+sketch.id+'"][data-active="'+active+'"]').waitFor();
    await selected(first,false);
    const zoom=L('.live-navigation [aria-label="Приблизить"]');
    for(let i=0;i<2;i++)await hit(zoom);

    // Use world coordinates and the actual camera, independent of SVG size.
    // R10 lies outside raw Ø12 including the touch hit margin, inside solved Ø24.
    const sample=()=>path(first).evaluate(async (node,center)=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const c=document.querySelector('.cad-viewport canvas');
      const {projectionMatrix,viewMatrix,rect}=JSON.parse(c.dataset.cameraSnapshot);
      const multiply=(m,v)=>[0,1,2,3].map(i=>m[i]*v[0]+m[i+4]*v[1]+m[i+8]*v[2]+m[i+12]*v[3]);
      const project=(r,angle)=>{
        const x=center[0]+r*Math.cos(angle),y=center[1]+r*Math.sin(angle);
        const p=multiply(projectionMatrix,multiply(viewMatrix,[x,y,0,1]));
        return new DOMPoint((1+p[0]/p[3])*rect.width/2,(1-p[1]/p[3])*rect.height/2);
      };
      const ring=Array.from({length:256},(_,i)=>project(12,i*Math.PI/128));
      const x=ring.map(p=>p.x),y=ring.map(p=>p.y);
      const box=node.getBBox(), click=project(10,Math.PI/4), raw=project(6,Math.PI/4);
      return {x:click.x+rect.left,y:click.y+rect.top,inside:node.isPointInFill(click),
        clearance:Math.hypot(click.x-raw.x,click.y-raw.y),
        error:Math.max(Math.abs(box.width-(Math.max(...x)-Math.min(...x))),
          Math.abs(box.height-(Math.max(...y)-Math.min(...y))))};
    },raw.center);
    const p=await sample();
    assert.ok(p.inside && p.error<.25 && p.clearance>9,JSON.stringify(p));
    await shot('saved');
    if(phone)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
    await selected(first);
    await selected(second,false);
    await hit(L('.live-top [data-native-command="Extrude"]').first());
    const form=L('.live-parameters[data-command="part.extrude"]');
    await form.locator('[data-profile-id="'+first.id+'"]').waitFor();
    await form.getByLabel('Расстояние',{exact:true}).fill('10');
    await L('.extrude-preview[data-operation=add][data-length="10"]').waitFor();
    const preview=await sample();
    assert.ok(preview.error<.25,JSON.stringify(preview));
    await shot('preview');
    await hit(form.locator('.live-commit'));
    await waitReady(page,1);
    const bounds=(await view.getAttribute('data-bounds')).split(',').map(Number);
    const expected=[-12,-12,0,12,12,10];
    assert.ok(expected.every((v,i)=>Math.abs(v-bounds[i])<.001),'visible cylinder Ø24 × 10: '+bounds);
    const solid=(await saveFusionDocument(page,id)).document;
    assert.equal(solid.features[0].parameters.sketchId,first.id);
    assert.equal(solid.sketches[0].entities[0].data.diameter,12);
    assert.equal(solid.dimensions[0].value,24);
    const r=measure(solid,'solved-'+mode);
    assert.ok(Math.abs(r.volume-1440*Math.PI)<.001);
    assert.ok(r.cylinders.some(c=>Math.abs(c.radius-12)<.001));
    await shot('solid');
    console.log('Ø12 driven to Ø24, pick R10 and rebuild PASS',mode,{screenError:p.error,volume:r.volume});
    assert.deepEqual(errors,[]);
  }catch(error){
    await shot('failure');
    console.log(errors,(await L('body').innerText()).slice(-200));
    throw error;
  }finally{await page.close();}
}
