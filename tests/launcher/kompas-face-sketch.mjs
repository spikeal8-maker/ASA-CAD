import assert from 'node:assert/strict';
import { createFusionPart } from '../m3/FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, openExtrude, commitPanel, waitReady, clickWorld } from '../m3/fusion-solid-flow-support.mjs';

export async function checkKompasFaceSketch(browser,phone) {
  const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:phone,isMobile:phone});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(13000);
  const hit=l=>phone?l.tap():l.click();
  const L=s=>page.locator(s);
  const qa=id=>hit(L('.k-qa [data-qa="'+id+'"]'));
  const command=id=>hit(L('.k-command-ribbon [data-command-id="'+id+'"]').first());
  const shot=name=>page.screenshot({path:'artifacts/launcher-browser/'+(phone?'phone':'desktop')+'-support-'+name+'.png'});
  const closePanel=async()=>{
    const tab=L('.k-mobile-navigation [aria-pressed="true"]');
    if(phone && await tab.count())await hit(tab);
  };
  const path=page.getByTestId('kompas-sketch-support').locator('path');
  const face=async(y,hole)=>{
    await closePanel();
    await qa('iso');
    await L('[data-testid=cad-viewport][data-view-name=isometric]').waitFor();
    await clickWorld(page,[30,y,5],phone);
    const pick=(await L('.cad-app').getAttribute('data-selected-point')).split(',').map(Number);
    assert.ok(Math.abs(pick[0]-30)<.1,'expected +X end face: '+pick);
    if(phone!==hole)await hit(L('[data-surface-action="part.sketch.create"]'));
    else await qa('sketch');
    await path.waitFor();
    assert.equal(await L('.cad-app').getAttribute('data-sketch-count'),hole?'3':'2');
    assert.equal(await L('.cad-app').getAttribute('data-stable-reference-count'),hole?'2':'1');
    await closePanel();
    const data=await path.evaluate(node=>{
      const {x,y,width,height}=node.getBBox();
      return {x,y,width,height,solid:node.isPointInFill(new DOMPoint(0,-5)),
        wall:node.isPointInFill(new DOMPoint(10,-5))};
    });
    assert.deepEqual(data,{x:-20,y:-10,width:40,height:10,solid:!hole,wall:true});
  };
  try {
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    await createFusionPart(page,'Опора эскиза на торце');
    await makeXYRectangleSketch(page,60,40);
    const extrude=await openExtrude(page);
    await extrude.getByRole('spinbutton',{name:'Расстояние',exact:true}).fill('10');
    await commitPanel(page,extrude);await waitReady(page,1);
    await L('.part-editor-select').selectOption('kompas');
    if(phone)await page.setViewportSize({width:390,height:844});
    await waitReady(page,1);
    await face(0,false);
    await qa('normal');
    await command('sketch.circle');
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor();
    await closePanel();
    const plate=await path.boundingBox();
    const x=plate.x+plate.width/2,y=plate.y+plate.height/2;
    const tap=(x,y)=>phone?page.touchscreen.tap(x,y):page.mouse.click(x,y);
    await tap(x,y);
    if(phone)await hit(L('.k-mobile-navigation').getByRole('button',{name:'Параметры',exact:true}));
    const panel=page.getByTestId('sketch-circle-numeric');
    await panel.locator('[data-circle-field="diameter"]').fill('4');
    await hit(panel.locator('[data-param-commit]'));
    const circle=L('.cad-sketch-overlay-entity.circle');
    await circle.waitFor();
    assert.equal(Number(await circle.getAttribute('r')),2);
    await closePanel();
    const actual=await circle.boundingBox();
    assert.ok(Math.hypot(actual.x+actual.width/2-x,actual.y+actual.height/2-y)<1.5,'circle off centre');
    assert.ok(Math.abs(actual.width/plate.width*40-4)<.3,'diameter does not match face scale');
    await shot('circle');
    await hit(L('.k-sketch-exit'));
    await waitReady(page,1);
    await command('part.cutExtrude');
    await hit(page.getByRole('button',{name:'Сквозь всё',exact:true}));
    await hit(L('[data-param-commit]:visible'));
    await waitReady(page,2);
    await command('part.measure');
    const volume=Number(await L('.k-measure [data-measure=volume]').getAttribute('data-value'));
    assert.ok(Math.abs(volume-(24000-60*4*Math.PI))<.001,'volume '+volume);
    await hit(L('.k-measure').getByRole('button',{name:'Закрыть измерения'}));
    await face(10,true);
    await shot('hole');
    // The other order still starts with a chooser and enters on the first face tap.
    await hit(L('.k-sketch-exit'));
    await waitReady(page,2);
    await qa('iso');
    await qa('sketch');
    await L('[data-testid=cad-viewport][data-selection-mode=face]').waitFor();
    await closePanel();
    await clickWorld(page,[30,10,5],phone);
    await path.waitFor();
    assert.equal(await L('.cad-app').getAttribute('data-sketch-count'),'4');
    assert.deepEqual(errors,[]);
    console.log('KOMPAS 40×10 end face, centre circle and open bore PASS',phone);
  } catch(error) {
    await shot('failed');
    throw error;
  } finally { await page.close(); }
}
