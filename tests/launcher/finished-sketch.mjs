import assert from 'node:assert/strict';
import {createFusionPart, saveFusionDocument} from '../m3/FusionBrowserHarness.mjs';
import {home, makeXYRectangleSketch, openExtrude, commitPanel, waitReady, near, measure} from '../m3/fusion-solid-flow-support.mjs';

export async function checkFinishedSketch(browser, phone) {
  const page = await browser.newPage({ viewport:{width:1440,height:900}, isMobile:phone, hasTouch:phone });
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(20000);
  const L = s=>page.locator(s);
  const hit = l=>phone?l.tap():l.click();
  const tap = (x,y)=>phone?page.touchscreen.tap(x,y):page.mouse.click(x,y);
  const shot = name=>page.screenshot({path:'artifacts/launcher-browser/profile-'+(phone?'phone':'desktop')+'-'+name+'.png'});
  const mode = name=>L('.part-editor-select').selectOption(name);
  const v = page.getByTestId('cad-viewport');
  const canvas = v.locator('canvas');
  try {
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    const id = await createFusionPart(page,'Выступ на торце');
    await makeXYRectangleSketch(page,60,40);
    await commitPanel(page,await openExtrude(page));
    await waitReady(page,1);
    await hit(L('.live-viewcube .cube-home'));
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=cad-viewport]').dataset.cameraPosition.split(',')[0])>30);
    if(phone)await page.setViewportSize({width:320,height:568});
    // At the phone breakpoint React remounts the scene. The replacement
    // canvas can exist before its camera has projected the first frame.
    const projected = await page.waitForFunction(()=>{
      const c=document.querySelector('[data-testid=cad-viewport] canvas[data-camera-snapshot]');
      if(!c?.dataset.cameraSnapshot)return false;
      const s=JSON.parse(c.dataset.cameraSnapshot),rect=c.getBoundingClientRect();
      if(!rect.width||!rect.height||s.rect.width>innerWidth||
        Math.abs(rect.width-s.rect.width)>1||Math.abs(rect.height-s.rect.height)>1)return false;
      const mul=(m,v)=>[0,1,2,3].map(i=>m[i]*v[0]+m[4+i]*v[1]+m[8+i]*v[2]+m[12+i]*v[3]);
      const p=mul(s.projectionMatrix,mul(s.viewMatrix,[30,0,5,1]));
      return {x:(1+p[0]/p[3])*s.rect.width/2,y:(1-p[1]/p[3])*s.rect.height/2};
    });
    const position=await projected.jsonValue();
    await projected.dispose();
    if(phone)await canvas.tap({position});else await canvas.click({position});
    await hit(L('[data-surface-action="part.sketch.create"]'));
    await L('.live-workarea[data-workspace=sketch]').waitFor();
    const sid=await L('.cad-app').getAttribute('data-active-sketch-id');
    await hit(L('.live-sketch-ribbon [data-command-id="sketch.circle"]').first());
    const circle=L('.live-parameters[data-command="sketch.circle"]');
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor();
    await tap(...await L('[data-sketch-layer=grid] > g').evaluate(g=>{
      const p=new DOMPoint(0,-5).matrixTransform(g.getScreenCTM());
      return [p.x,p.y];
    }));
    const diameter=circle.getByLabel(/^Диаметр/);
    await diameter.fill('4');
    if(phone)await hit(circle.locator('.live-commit'));
    else await diameter.press('Enter');
    await circle.waitFor({state:'detached'});
    await hit(L('.live-sketch-palette [data-palette-command="sketch.finish"]'));
    const path=L('[data-finished-sketch="'+sid+'"]');
    const state=active=>L('[data-finished-sketch="'+sid+'"][data-active="'+active+'"]').waitFor();
    await state(true);
    if(phone)await page.setViewportSize({width:390,height:844});
    await shot('finished');
    for(const editor of ['fusion','kompas']) {
      if(editor==='kompas')await mode(editor);
      await path.waitFor();
      const point=await canvas.evaluate(c=>{
        const r=c.getBoundingClientRect();
        for(const y of [.24,.78,.18])for(const x of [.4,.6,.25,.75]){
          const a=r.x+x*r.width,b=r.y+y*r.height;
          if(document.elementFromPoint(a,b)===c)return [a,b];
        }
        throw Error('No free canvas area');
      });
      await tap(...point);
      await state(false);
      const b=await path.boundingBox();
      assert.ok(b.width>2&&b.height>2,'circle visible on '+editor);
      await tap(b.x+b.width/2,b.y+b.height/2);
      await state(true);
      if(!phone)await L('[data-sketch-edit-id="'+sid+'"]').waitFor({state:'attached'});
      await shot(editor);
    }
    await hit(L('.k-command-ribbon [data-command-id="part.extrude"]').first());
    const panel=L('.k-extrusion:visible');
    await panel.locator('[data-profile-id="'+sid+'"]').waitFor();
    const input=L('.extrude-preview input');
    await hit(input);
    await input.fill('12');
    await input.press('Enter');
    await L('.extrude-preview[data-length="12"]').waitFor();
    await shot('height');
    await hit(panel.locator('[data-param-commit]'));
    await waitReady(page,2);
    assert.equal(await path.count(),0,'consumed profile does not obscure the solid');
    await mode('fusion');
    const doc=(await saveFusionDocument(page,id)).document;
    assert.equal(doc.features.at(-1).parameters.sketchId,sid);
    await page.reload();
    await waitReady(page,2);
    const saved=(await saveFusionDocument(page,id)).document;
    assert.deepEqual(saved.features,doc.features);
    const r=measure(saved,'boss');
    near(r.volume,24000+48*Math.PI,'volume',.001);
    near(r.cylinders[0].radius,2,'radius');
    assert.deepEqual(errors,[]);
    console.log('PASS profile on face, switch editor, extrude and reopen',phone?'touch':'mouse',r.volume);
  } catch(e){await shot('failed');throw e;}
  finally{await page.close();}
}
