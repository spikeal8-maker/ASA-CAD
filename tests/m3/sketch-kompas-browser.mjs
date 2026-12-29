import assert from 'node:assert/strict';
import { createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage,
  assertNoPageErrors, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { newTouchPage } from './M3BrowserHarness.mjs';
const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const browser=await launchFusionBrowser();
try {
  for(const phone of [false,true]){
    const {page,errors}=phone?await newTouchPage(browser):await newFusionPage(browser);
    const $=s=>page.locator(s);
    const press=async b=>phone?b.tap():b.click();
    page.setDefaultTimeout(7500);
    const form=$('.shape-entry');
    const activate=async (id,drop=false)=>{
      if(drop)await press($('.k-command-ribbon [aria-label="Показать все команды панели «Изменение»"]'));
      const item=$((drop?'.k-panel-drop':'.k-command-ribbon')+' [data-command-id="'+id+'"]').first();
      await item.waitFor();
      assert.equal(await item.getAttribute('aria-disabled'),null,await item.getAttribute('data-dis'));
      await press(item);
      await form.waitFor();
    };
    const pick=async (x,y)=>{
      const [sx,sy]=await page.evaluate(([x,y])=>{
        const group=document.querySelector('[data-testid="cad-sketch-interaction"] > g');
        const point=new DOMPoint(x,-y).matrixTransform(group.getScreenCTM());
        return [point.x,point.y];
      },[x,y]);
      if(phone)await page.touchscreen.tap(sx,sy);else await page.mouse.click(sx,sy);
    };
    const accept=async()=>{
      await press(form.getByRole('button',{name:'ОК'}));
      await form.waitFor({state:'detached'});
    };
    try{
      await page.goto(base,{waitUntil:'networkidle',timeout:45000});
      const pid=await createFusionPart(page,'Эскиз · совместимость');
      await createFusionXYSketch(page);
      await $('.part-editor-select').selectOption('kompas');
      await activate('sketch.polyline');
      await press(form.getByLabel('Ввести координаты'));
      for(const [x,y] of [[-15,-16],[0,-16],[0,2]]){
        await form.getByLabel('X',{exact:true}).fill(String(x));
        await form.getByLabel('Y',{exact:true}).fill(String(y));
        await press(form.getByLabel('Добавить точку'));
      }
      await press(form.getByRole('button',{name:'Готово'}));
      await $('[data-entity-count="2"]').first().waitFor();
      await activate('sketch.virtualCorner');
      await pick(-8,-16);await pick(0,-6);
      await accept();
      await $('[data-entity-count="6"]').first().waitFor();
      await activate('sketch.stretch',true);
      await form.getByLabel('ΔX').fill('3');
      await accept();
      await activate('sketch.toSpline',true);
      await press(form.getByRole('button',{name:'Все',exact:true}));
      await form.getByLabel('Отрезки').fill('24');
      await accept();
      await $('[data-entity-count="28"]').first().waitFor();
      await $('.part-editor-select').selectOption('fusion');
      const project=await saveFusionDocument(page,pid);
      assert.equal(project.document.sketches[0].entities.length,28);
      assertNoPageErrors(errors,'Kompas sketch tools');
      console.log('PASS',phone?'touch':'desktop','Fusion → КОМПАС → Fusion, virtual corner, stretch, spline, save');
    }catch(e){console.error((await form.count())?await form.innerText():'No form');throw e;}
    finally{await page.context().close();}
  }
}finally{await browser.close();}
