import assert from 'node:assert/strict';
import {waitSolvedOverlay} from '../m3/M3BrowserHarness.mjs';
import {createFusionPart,clickFusionPlane} from '../m3/FusionBrowserHarness.mjs';
import {home} from '../m3/fusion-solid-flow-support.mjs';

export async function checkSketchSelect(browser,phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone});
  page.setDefaultTimeout(15000);
  const shot=name=>page.screenshot({path:'artifacts/launcher-browser/'+(phone?'phone':'desktop')+'-select-'+name+'.png'});
  const L=s=>page.locator(s);
  const hit=locator=>phone?locator.tap():locator.click();
  const pick=async point=>{if(phone)await page.touchscreen.tap(...point);else await page.mouse.click(...point);};
  const select=L('.live-sketch-ribbon [data-native-command="SelectCommand"]');
  const circle=L('.live-sketch-ribbon [data-native-command="CircleCenterRadius"]');
  const layer=L('.cad-sketch-selection-layer[data-selection-enabled=true]');
  const center=async()=>L('[data-sketch-profile-id]').evaluate(n=>{
    const p=new DOMPoint(n.cx.baseVal.value,n.cy.baseVal.value).matrixTransform(n.getScreenCTM());
    return [p.x,p.y];
  });
  const top=async()=>L('[data-sketch-select-id]').evaluate(n=>{
    const p=new DOMPoint(n.cx.baseVal.value,n.cy.baseVal.value-n.r.baseVal.value).matrixTransform(n.getScreenCTM());
    return [p.x,p.y];
  });
  const active=()=>L('.cad-app').getAttribute('data-active-sketch-id');
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    await createFusionPart(page,'Выбор окружности');
    await hit(L('.live-top [data-command-id="part.sketch.create"]'));
    await clickFusionPlane(page,'XY');
    await L('.live-workarea[data-workspace=sketch]').waitFor();
    const sketch=await active();
    assert.ok(sketch);
    await hit(circle);
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor();
    const origin=await L('[data-sketch-layer=grid]>g').first().evaluate(g=>{
      const p=new DOMPoint(0,0).matrixTransform(g.getScreenCTM());
      return [p.x,p.y];
    });
    await pick(origin);
    const params=L('.live-parameters[data-command="sketch.circle"]');
    await params.getByLabel(/^Диаметр/).fill('32');
    await page.keyboard.press('Enter');
    await waitSolvedOverlay(page,1,'circle');
    const entity=await L('[data-sketch-select-id]').getAttribute('data-sketch-select-id');
    assert.ok(entity);
    const selected=()=>L('.cad-sketch-selection-layer[data-selected-sketch-entity-id="'+entity+'"]').waitFor();
    await hit(L('[aria-label="Панорамирование"]'));
    await hit(L('[data-sketch-group-key=select]'));
    const popup=L('.live-sketch-menu[data-menu-id=SelectPanel]');
    await popup.waitFor();
    await hit(popup.locator('[data-native-menu-command=SelectCommand]'));
    await layer.waitFor();
    assert.equal(await active(),sketch);
    await pick(await center());
    await selected();
    await shot('inside');
    await hit(circle);
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor();
    await pick(await top());
    await L('[data-testid=sketch-circle-center]').waitFor();
    await hit(select);
    await layer.waitFor();
    assert.equal(await active(),sketch);
    assert.equal(await L('[data-sketch-select-id]').count(),1);
    assert.equal(await layer.getAttribute('data-selected-sketch-entity-id'),'');
    await pick(await top());
    await selected();
    await shot('edge');
    await hit(circle);
    await hit(L('[aria-label="Выбор объектов"]'));
    await layer.waitFor();
    assert.equal(await active(),sketch);
    await L('.part-editor-select').selectOption('kompas');
    const choose=async()=>{
      await hit(L('[data-menu="Выделить"]'));
      await hit(L('.k-mi[aria-label="Выбрать объект"]'));
      await layer.waitFor();
      assert.equal(await active(),sketch);
    };
    await choose();
    await hit(L('.k-command-ribbon [data-command-id="sketch.circle"]').first());
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor();
    await pick(await top());
    await L('[data-testid=sketch-circle-center]').waitFor();
    await choose();
    assert.equal(await L('[data-sketch-select-id]').count(),1);
    await pick(await center());
    await selected();
    await choose();
    assert.equal(await L('[data-sketch-select-id]').count(),1);
    await shot('kompas');
    assert.deepEqual(errors,[]);
    console.log('Select in active sketch PASS',phone);
  }catch(e){await shot('failure');throw e;}finally{await page.close();}
}