import assert from 'node:assert/strict';
import path from 'node:path';
import {setup} from '../launcher/lab-house.mjs';
import {partActions} from '../launcher/source-helpers.mjs';
import {breakExtrudedSketch,openRibbon,panel,quick,waitMetric,waitStatus} from './FusionMeasureHarness.mjs';
import {fixture} from './reference-fixture.ts';

// A successful sketch.finish must still exit an open profile. The consuming
// feature reports the failure and one undo restores both model and measurement.
async function breakWithTouch(page){
  await page.locator('[data-timeline-sketch]').first().tap();
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
  // The expanded mobile palette covers the lower edge. Tap the top edge.
  const edge=page.locator('[data-testid="cad-sketch-selection-layer"] [data-sketch-select-id]').nth(2);
  const id=await edge.getAttribute('data-sketch-select-id');
  const {x,y}=await edge.evaluate(node=>{
    const p=node.getPointAtLength(node.getTotalLength()/2).matrixTransform(node.getScreenCTM());
    return {x:p.x,y:p.y};
  });
  await page.touchscreen.tap(x,y);
  await page.locator('.cad-app[data-selected-sketch-entity-id="'+id+'"]').waitFor();
  await page.locator('[data-sketch-group="SketchModifyPanel"]').tap();
  await page.locator('.live-sketch-menu-item[data-command-id="sketch.entity.delete"]').first().tap();
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="3"]').waitFor();
  await page.locator('.live-sketch-finish [data-native-command="SketchStop"]').tap();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
}
export async function verifyBrokenProfile(browser,phone){
  const {ctx,page,src,mem,errs,requests}=await setup(browser,phone);
  const {run,save,app}=fixture();
  const shot=label=>process.env.ASA_CAD_PATTERN_EVIDENCE&&page.screenshot({path:path.join(
    process.env.ASA_CAD_PATTERN_EVIDENCE,(phone?'phone':'desktop')+'-broken-profile'+label+'.png')});
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}});
    const corners=[[-30,-20],[30,-20],[30,20],[-30,20]];
    for(const [i,from] of corners.entries())await run({id:'sketch.line',payload:{sketchId,from,to:corners[(i+1)%4]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    Object.assign(mem.draft.document,JSON.parse(save()),{
      documentId:mem.draft.document.documentId,metadata:{cadEditor:'fusion'},
    });
    const {hit,ready}=partActions(page,phone);
    await page.clock.install();
    await page.goto(src);await ready('fusion',1);
    if(phone)await breakWithTouch(page);
    else await breakExtrudedSketch(page);
    await page.locator('.cad-app[data-recompute-status="error"]').waitFor();
    await page.clock.fastForward(65000);
    if(phone)await hit(page.locator('[data-native-command="MeasureCommand"][data-command-id="part.measure"]').first());
    else await openRibbon(page);
    await waitStatus(page,'error');
    assert.equal(await panel(page).locator('[data-measure="volume"]').count(),0);
    await shot('');
    assert.deepEqual(requests,[],'invalid profile must not be autosaved');
    await hit(quick(page,'system.undo'));
    await waitMetric(page,'volume',24000,1e-4);
    assert.deepEqual(requests,[],'undo must never submit the invalid profile');
    assert.equal(mem.draft.document.sketches[0].entities.length,4);
    assert.deepEqual(errs,[]);
    await shot('-undo');
    console.log('PASS',phone?'phone':'desktop','open profile exits to solid, no autosave, undo restores 24000 mm³');
  }catch(error){
    await shot('-failure');
    throw error;
  }finally{app.dispose();await ctx.close();}
}
