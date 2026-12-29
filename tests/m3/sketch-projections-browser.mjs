import assert from 'node:assert/strict';
import { createFusionPart, clickFusionPlane, launchFusionBrowser, newFusionPage,
  assertNoPageErrors, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { newTouchPage } from './M3BrowserHarness.mjs';
import { home,makeXYRectangleSketch } from './fusion-solid-flow-support.mjs';

const browser=await launchFusionBrowser();
try {
  for(const phone of [false,true]){
    const {page,errors}=phone?await newTouchPage(browser):await newFusionPage(browser);
    const $=s=>page.locator(s);
    const press=async b=>phone?b.tap():b.click();
    page.setDefaultTimeout(15000);
    try{
      await page.goto(home,{waitUntil:'networkidle',timeout:45000});
      const pid=await createFusionPart(page,'Проекции на плоскость');
      await makeXYRectangleSketch(page,60,40);
      await press($('.live-top [data-command-id="part.extrude"]').first());
      const extrude=$('.live-parameters[data-command="part.extrude"]');
      await extrude.getByLabel('Расстояние',{exact:true}).fill('10');
      await press(extrude.locator('.live-commit'));
      await $('.cad-app[data-feature-count="1"][data-recompute-status=clean] [data-bounds*=","] canvas').waitFor({timeout:60000});
      await press($('.live-top [data-command-id="part.sketch.create"]'));
      await clickFusionPlane(page,'XY');
      await $('.cad-app[data-sketch-count="2"]').waitFor();
      const form=$('.shape-entry');
      for(const id of ['SpunProfileCmd','Include3DGeometry','IntersectCmd','ProjectNewCmd']){
        await press($('[data-sketch-group="SketchCreatePanel"]'));
        await press($('.live-sketch-menu [data-native-dropdown="ProjectIncludeDropDown"]'));
        await press($('.live-sketch-menu [data-native-menu-command="'+id+'"]'));
        await form.waitFor();
        assert.equal(await form.getByRole('alert').count(),0,await form.innerText());
        const commit=form.getByRole('button',{name:'ОК'});
        assert.ok(await commit.isEnabled());
        await press(id==='ProjectNewCmd'?commit:form.getByLabel('Отменить построение'));
        await form.waitFor({state:'detached'});
      }
      await $('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
      const project=await saveFusionDocument(page,pid);
      assert.equal(project.document.features.length,1);
      const edges=project.document.sketches.at(-1).entities;
      assert.equal(edges.length,4);
      assert.ok(edges.every(e=>e.type==='line'&&e.data.role==='sketch.project'&&e.data.construction));
      for(const id of ['IntersectionCurve','ProjectToSurface','SketchIsoparametricCurve']){
        await press($('[data-sketch-group="SketchCreatePanel"]'));
        await press($('.live-sketch-menu [data-native-dropdown="ProjectIncludeDropDown"]'));
        await press($('.live-sketch-menu [data-native-menu-command="'+id+'"]'));
        await form.waitFor();
        assert.equal(await form.getByRole('alert').count(),0,await form.innerText());
        const commit=form.getByRole('button',{name:'ОК → 3D'});
        assert.ok(await commit.isEnabled());
        if(id==='SketchIsoparametricCurve'){
          await form.getByLabel('Позиция, %').fill('25');
          await press(commit);
        }else await press(form.getByLabel('Отменить построение'));
        await form.waitFor({state:'detached'});
      }
      await $('.live-workarea[data-workspace="solid"]').waitFor();
      const spatial=(await saveFusionDocument(page,pid)).document.constructions.at(-1);
      assert.equal(spatial.tool,'chain');
      assert.ok(spatial.values[0].includes(';'));
      assertNoPageErrors(errors,'Sketch projection');
      console.log('PASS',phone?'touch':'desktop','project, section, include, spun, surface, intersection, iso, cancel, save');
    }finally{await page.context().close();}
  }
}finally{await browser.close();}
