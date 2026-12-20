import assert from 'node:assert/strict';
import {createFusionPart, saveFusionDocument, savedFusionProject} from '../m3/FusionBrowserHarness.mjs';
import {home, makeXYRectangleSketch, addTopCircleSketch, openExtrude, openCutFromExtrude,
  commitPanel, waitReady, assertMeasure} from '../m3/fusion-solid-flow-support.mjs';

export async function checkHistoryEdit(browser, phone) {
  const page = await browser.newPage({viewport:{width:1440,height:900}, hasTouch:phone, isMobile:phone});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  const L = selector=>page.locator(selector);
  const hit = locator=>phone ? locator.tap() : locator.click();
  const shot = key=>page.screenshot({path:'artifacts/launcher-browser/history-'+(phone?'phone':'desktop')+'-'+key+'.png'});
  const ready = height=>L('.cad-app[data-feature-count="2"][data-sketch-count="2"][data-recompute-status="clean"] '
    +'[data-bounds="-30,-20,0,30,20,'+height+'"] canvas').waitFor({timeout:60000});

  try {
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    const id = await createFusionPart(page,'История пластины с глухим отверстием');
    const base = await makeXYRectangleSketch(page,60,40);
    await commitPanel(page, await openExtrude(page));
    await waitReady(page,1);
    const hole = await addTopCircleSketch(page,12);
    const panel = await openCutFromExtrude(page);
    await panel.getByLabel('Протяжённость').selectOption('blind');
    await panel.getByLabel('Глубина',{exact:true}).fill('4');
    await commitPanel(page,panel);
    await ready(10);
    const original = (await saveFusionDocument(page,id)).document;
    const ids = original.features.map(f=>f.id);
    assert.deepEqual(original.features.map(f=>f.type),['extrude','cut-extrude']);
    assert.equal(original.stableReferences.length,1);
    assert.equal(original.sketches[1].support,original.stableReferences[0].id);
    if (phone) await page.setViewportSize({width:390,height:844});

    function check(doc,height,depth) {
      assert.deepEqual(doc.features.map(f=>f.id),ids,'edit must preserve history slots');
      assert.deepEqual(doc.features.map(f=>f.parameters.sketchId),[base,hole]);
      assert.deepEqual(doc.features.map(f=>f.parameters.distance),[height,depth]);
      assert.equal(doc.features[1].parameters.end,'blind');
      assert.deepEqual(doc.sketches,original.sketches);
      assert.deepEqual(doc.bodies.map(b=>b.id),original.bodies.map(b=>b.id));
      assert.deepEqual(doc.stableReferences.map(r=>r.id),original.stableReferences.map(r=>r.id));
    }
    check(original,10,4);
    function verifySolid(doc,height,depth) {
      check(doc,height,depth);
      const result = assertMeasure(doc,{
        bounds:{minX:-30,minY:-20,minZ:0,maxX:30,maxY:20,maxZ:height},
        volume:60*40*height - Math.PI*36*depth,
        featureCount:2, stableReferenceCount:1,
        cylinders:[{radius:6,centroid:[0,0,height-depth/2]}],
      },'history-'+height+'-'+depth);
      console.log('History height, blind depth, volume',height,depth,result.volume);
    }

    let kompas = false;
    const save = async()=>{
      const key='asa-cad-local-project:'+id+':state';
      const revision=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).revision,key);
      const ribbon=kompas?'.k-command-ribbon':'.live-quickbuttons';
      await hit(L(ribbon+' [data-command-id="system.save"]').first());
      await page.waitForFunction(({key,revision})=>JSON.parse(localStorage.getItem(key)).revision>revision
        && !document.querySelector('.kd-title[data-document-dirty=true]'),{key,revision});
      return (await savedFusionProject(page,id)).document;
    };
    async function edit(index,from,to,cancel=false,rejectedHeight=null) {
      const cut = index===1;
      const title = cut?'Глубина':'Расстояние';
      const command = cut?'part.cutExtrude':'part.extrude';
      const box = L(kompas?'.k-extrusion:visible':'.live-parameters[data-command="'+command+'"]');
      if (kompas) {
        const button = L('[data-feature-edit-id="'+ids[index]+'"]');
        if (phone && !await button.isVisible()) await hit(L('.k-mobile-navigation').getByRole('button',{name:'Дерево',exact:true}));
        await hit(button);
      } else {
        const button = L('.live-timeline-feature[data-timeline-feature="'+ids[index]+'"]');
        if (phone) {
          await button.waitFor();
          const r = await button.boundingBox();
          assert.ok(r && r.x>=0 && r.x+r.width<=page.viewportSize().width, 'history needs a scroll before editing');
          await button.tap();
        } else await button.dblclick();
      }
      await box.waitFor();
      if (kompas) assert.match(await box.locator('.k-pp-cmd strong').innerText(), /^Правка /);
      assert.equal(await box.locator('[data-profile-id]').getAttribute('data-profile-id'),cut?hole:base);
      const input = box.getByLabel(title+(kompas?', мм':''),{exact:true});
      assert.equal(Number(await input.inputValue()),from);
      const button = kompas ? box.locator(cancel?'[data-param-cancel]':'[data-param-commit]')
        : cancel ? box.getByRole('button',{name:'Отмена',exact:true}) : box.locator('.live-commit');
      if (rejectedHeight !== null) {
        // A blind hole must retain a floor after the plate height changes.
        const operation = box.getByLabel('Операция',{exact:true}).locator('option:checked');
        assert.equal(await operation.textContent(),'Новое тело');
        await input.fill(String(rejectedHeight));
        await hit(button);
        const error = box.getByRole('alert');
        await error.filter({hasText:'Глубина выреза достигает обратной стороны'}).waitFor();
        await ready(from);
        assert.equal(Number(await input.inputValue()),rejectedHeight);
        assert.equal(await box.locator('[data-profile-id]').getAttribute('data-profile-id'),base);
        assert.ok(await button.isDisabled());
        assert.equal(await L('.cad-app').getAttribute('data-stable-reference-count'),'1');
        assert.equal(await operation.textContent(),'Новое тело','rollback lost the original operation');
        await shot(kompas?'tree-rejected':'timeline-rejected');
        await input.fill(String(to));
        await error.waitFor({state:'hidden'});
        assert.ok(await button.isEnabled());
      } else {
        await input.fill(String(to));
      }
      if (!cancel) await shot((kompas?'tree-':'timeline-')+index);
      await hit(button);
      await box.waitFor({state:'hidden'});
    }

    await edit(0,10,22,true);
    await ready(10);
    assert.deepEqual(await save(),original,'cancelled timeline edit changed the part');
    await edit(0,10,13,false,3);
    await ready(13);
    check(await save(),13,4);
    await edit(1,4,6);
    await ready(13);
    await hit(L('.live-quickbuttons [data-command-id="system.undo"]'));
    await ready(13);
    check(await save(),13,4);
    await hit(L('.live-quickbuttons [data-command-id="system.redo"]'));
    await ready(13);
    const changed = await save();
    verifySolid(changed,13,6);

    await L('.part-editor-select').selectOption('kompas');
    kompas = true;
    await ready(13);
    await edit(1,6,2,true);
    await ready(13);
    assert.deepEqual(await save(),changed,'cancelled tree edit changed the part');
    await edit(1,6,8);
    await ready(13);
    const beforeRetry = await save();
    check(beforeRetry,13,8);
    await edit(0,13,16,false,6);
    await ready(16);
    // One undo must return to the exact 13 mm plate, skipping the rejected edit.
    await hit(L('.k-command-ribbon [data-command-id="system.undo"]').first());
    await ready(13);
    assert.deepEqual(await save(),beforeRetry,'failed edit or retry altered the old history entry');
    await hit(L('.k-command-ribbon [data-command-id="system.redo"]').first());
    await ready(16);
    const final = await save();
    check(final,16,8);
    await L('.part-editor-select').selectOption('fusion');
    kompas = false;
    await page.reload();
    await ready(16);
    await edit(0,16,21,true);
    await ready(16);
    const reopened = await save();
    assert.deepEqual(reopened,final,'editing a reopened history item must be cancellable');
    verifySolid(reopened,16,8);
    await shot('reopened');
    assert.deepEqual(errors,[]);
    console.log('History edit, cancel, stable support, undo/redo and reopen PASS',phone?'touch':'mouse');
  } catch(error) {
    await shot('failed');
    console.error((await L('body').innerText()).slice(-600),errors);
    throw error;
  } finally {await page.close();}
}
