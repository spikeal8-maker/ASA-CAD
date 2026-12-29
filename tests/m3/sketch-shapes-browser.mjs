import assert from 'node:assert/strict';
import { createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage,
  assertNoPageErrors, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { newTouchPage, assertVisibleTouchTarget } from './M3BrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const browser = await launchFusionBrowser();
try {
  for (const phone of [false,true]) {
    const {page,errors}=phone ? await newTouchPage(browser) : await newFusionPage(browser);
    const $=s=>page.locator(s);
    page.setDefaultTimeout(8000);
    const press=async b=>phone ? b.tap() : b.click();
    const count=n=>$('[data-testid="cad-sketch-overlay"][data-entity-count="'+n+'"]').waitFor();
    const form=$('.shape-entry');
    const activate=async (id,group,panel='SketchCreatePanel')=>{
      await press($('[data-sketch-group="'+panel+'"]'));
      if (group) await press($('.live-sketch-menu [data-native-dropdown="'+group+'DropDown"]'));
      const item=$('.live-sketch-menu [data-native-menu-command="'+id+'"]');
      await press(item);
      await form.waitFor();
      const bounds=await form.boundingBox();
      assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=page.viewportSize().width+1);
    };
    const pick=async (x,y)=>{
      const {sx,sy}=await page.evaluate(([x,y])=>{
        const group=document.querySelector('[data-testid="cad-sketch-interaction"] > g');
        const point=new DOMPoint(x,-y).matrixTransform(group.getScreenCTM());
        return {sx:point.x,sy:point.y};
      },[x,y]);
      await assertVisibleTouchTarget(page,sx,sy);
      if(phone)await page.touchscreen.tap(sx,sy);
      else {await page.mouse.move(sx,sy);await page.mouse.click(sx,sy);}
    };
    const numeric=async points=>{
      await press(form.getByLabel('Ввести координаты'));
      for(const [x,y] of points){
        await form.getByLabel('X',{exact:true}).fill(String(x));
        await form.getByLabel('Y',{exact:true}).fill(String(y));
        await press(form.getByLabel('Добавить точку'));
      }
    };
    try {
      await page.goto(base,{waitUntil:'networkidle'});
      const pid=await createFusionPart(page,'Построения по точкам');
      await createFusionXYSketch(page);
      await activate('CircleThreePoint','Circle');
      await numeric([[0,0],[1,1],[3,3]]);
      await form.getByRole('alert').waitFor();
      await count(0);
      await press(form.getByLabel('Отменить построение'));
      await activate('ShapeSlotCenterToCenter','Slot');
      const surface=$('[data-testid="cad-sketch-interaction"][data-presentation-gated="false"]');
      await surface.waitFor();
      const box=await surface.boundingBox();
      for(const [x,y] of [[.42,.5],[.58,.5],[.50,.58]]){
        const sx=box.x+x*box.width,sy=box.y+y*box.height;
        await assertVisibleTouchTarget(page,sx,sy);
        if(phone)await page.touchscreen.tap(sx,sy);
        else {await page.mouse.move(sx,sy);await page.mouse.click(sx,sy);}
      }
      await count(4);
      await activate('ShapePolygonInscribed','Polygon');
      await form.getByLabel('Сторон').fill('5');
      await numeric([[-20,18],[-18,19]]);
      await count(9);
      await activate('ArcThreePoint','Arc');
      await numeric([[12,15],[16,15],[14,17]]);
      await count(10);
      await activate('ShapeRectangleThreePoint','Rectangle');
      await numeric([[-18,-20],[-14,-17],[-17,-13]]);
      await count(14);
      await activate('CircleTwoPoint','Circle');
      await numeric([[12,-18],[16,-18]]);
      await count(15);
      const project=await saveFusionDocument(page,pid);
      const entities=project.document.sketches[0].entities;
      assert.equal(entities.length,15);
      assert.equal(entities.at(-1).data.diameter,4);
      assert.equal(entities.filter(e=>e.type==='arc').length,3);
      await activate('FusionMoveCommand',undefined,'SketchModifyPanel');
      await press(form.getByRole('button',{name:'Все',exact:true}));
      await form.getByLabel('ΔX').fill('7');
      await press(form.getByRole('button',{name:'ОК'}));
      await form.waitFor({state:'detached'});
      const changed=(await saveFusionDocument(page,pid)).document.sketches[0].entities;
      assert.deepEqual(changed.at(-1).data.center,[21,-18]);
      await activate('ShapeRectangleCenter','Rectangle');
      await numeric([[0,0],[32,26]]);
      await count(19);
      await activate('ChamferSketchDistanceDistance','SketchChamfer','SketchModifyPanel');
      await pick(20,-26);await pick(32,-12);
      await press(form.getByRole('button',{name:'ОК'}));
      await count(20);
      const beveled=(await saveFusionDocument(page,pid)).document.sketches[0].entities;
      assert.deepEqual(beveled.at(-1).data,{from:[30,-26],to:[32,-23]});
      await activate('DrawPoint');
      await numeric([[-12,-11]]);
      await count(24);
      await activate('MTextCmd');
      await form.getByLabel('Текст',{exact:true}).fill('Ф');
      await numeric([[0,-12]]);
      await form.waitFor({state:'detached'});
      const withText=(await saveFusionDocument(page,pid)).document;
      assert.equal(withText.sketches[0].entities.filter(e=>e.data.role==='sketch-point').length,4);
      assert.ok(withText.sketches[0].entities.length>30);
      await activate('SketchAutoConstraintAndDimCmd',undefined,'SketchConstraintsPanel');
      await press(form.getByRole('button',{name:'Снять',exact:true}));
      await pick(23,-18);
      await press(form.getByRole('button',{name:'ОК'}));
      await form.waitFor({state:'detached'});
      const afterDims=(await saveFusionDocument(page,pid)).document;
      assert.equal(afterDims.dimensions.at(-1).type,'diameter');
      assert.equal(afterDims.dimensions.at(-1).value,4);
      // The direct finish icon has no constraint step. Exercise its adjacent menu
      // with a real pointer to catch a hidden or covered caption on phones.
      await activate('CircleTwoPoint','Circle');
      await numeric([[-17,-18],[-7,-18]]);
      await form.waitFor({state:'detached'});
      await activate('SketchAutoConstrainAndFinish',undefined,'StopSketchPanel');
      await press(form.getByRole('button',{name:'Снять',exact:true}));
      await pick(-17,-18);
      await press(form.getByRole('button',{name:'ОК'}));
      await $('.live-sketch-ribbon').waitFor({state:'hidden'});
      const finished=(await saveFusionDocument(page,pid)).document;
      assert.equal(finished.dimensions.at(-1).type,'diameter');
      assert.equal(finished.dimensions.at(-1).value,10);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
      assertNoPageErrors(errors,'Sketch curves');
      console.log('PASS',phone?'touch 390 × 844':'desktop','cancel, slot on canvas, polygon, arc, rectangles, circle, move, chamfer, point, text, auto-dimension, save');
    } finally {await page.context().close();}
  }
} finally {await browser.close();}
