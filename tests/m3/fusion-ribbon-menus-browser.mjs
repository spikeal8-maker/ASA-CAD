import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {launchFusionBrowser,createFusionPart,newFusionPage,assertNoPageErrors,clickFusionPlane} from './FusionBrowserHarness.mjs';
import {home,makeXYRectangleSketch,openExtrude,commitPanel,waitReady,addTopCircleSketch} from './fusion-solid-flow-support.mjs';
import {circleSketch,commitRevolve,openRevolve,saved,waitClean} from './fusion-revolve-support.mjs';

const reference=JSON.parse(readFileSync(new URL('../../src/web/fusion/native-reference.v5.json',import.meta.url),'utf8'));
const menu='.live-ribbon-menu[data-menu-level="0"]';
const child='.live-ribbon-menu[data-menu-level="1"]';
const group=id=>'[data-native-group="'+id+'"]';
const create=group('SolidCreatePanel');
const item=id=>menu+' [data-command-id="'+id+'"]';
const select=id=>menu+' [data-native-menu-command="'+id+'"]';
const browser=await launchFusionBrowser();

async function allGroups(page){
  const seen=new Set();
  for(const tab of reference.tabs){
    await page.locator('[data-native-tab="'+tab.id+'"]').click();
    for(const panel of tab.panels){
      const trigger=page.locator(group(panel));
      await trigger.click();
      await page.locator(menu).waitFor();
      assert.equal(await trigger.getAttribute('aria-expanded'),'true',panel);
      const ids=await page.locator(menu+' [data-native-menu-command]').evaluateAll(buttons=>buttons.map(b=>b.dataset.nativeMenuCommand));
      assert.deepEqual(ids,reference.panels[panel].menu.map(i=>i.commandId).filter(Boolean),panel);
      for(const id of ids)seen.add(id);
      for(const submenu of reference.panels[panel].menu.filter(i=>i.children)){
        const row=page.locator(menu+' [data-item="'+submenu.id+'"]');
        await row.focus();
        await page.keyboard.press('ArrowRight');
        await page.locator(child).waitFor();
        const sub=await page.locator(child+' [data-native-menu-command]').evaluateAll(buttons=>buttons.map(b=>b.dataset.nativeMenuCommand));
        assert.deepEqual(sub,submenu.children.map(i=>i.commandId).filter(Boolean),submenu.id);
        sub.forEach(id=>seen.add(id));
        await page.keyboard.press('ArrowLeft');
        await page.locator(child).waitFor({state:'detached'});
      }
    }
  }
  assert.equal(seen.size,Object.keys(reference.commands).length);
  await page.keyboard.press('Escape');
  await page.locator('[data-native-tab="SolidTab"]').click();
  console.log('✓',reference.tabs.length,'tabs and',seen.size,'native entries inspected');
}

async function mobile(){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(10000);
  await page.goto(home,{waitUntil:'networkidle'});
  await createFusionPart(page,'Мобильная лента');
  const model=page.locator('.live-workspace-compact');
  await model.tap();
  await page.locator(menu+' [data-item="views"]').tap();
  const bounds=await page.locator(child).boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=390&&bounds.y+bounds.height<=844);
  assert.ok((await page.locator(child+' [data-command-id="view.fit"]').boundingBox()).height>=44);
  await page.locator(child+' .live-menu-back').tap();
  await page.locator(item('part.sketch.create')).tap();
  await page.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
  await clickFusionPlane(page,'XY');
  await model.tap();
  await page.locator(item('sketch.finish')).tap();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await page.locator(create).tap();
  await page.locator(select('PrimitiveBox')).tap();
  await page.locator('.live-parameters[data-command="part.box"]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  assertNoPageErrors(errors,'touch');
  await page.close();
  console.log('✓ Touch model menu, nested views, sketch, box');
}

try{
  const {page,errors}=await newFusionPage(browser);
  await page.goto(home,{waitUntil:'networkidle'});
  const project=await createFusionPart(page,'Лента и вырезы');
  await allGroups(page);
  await page.locator(create).click();
  await page.locator(group('SolidModifyPanel')).click();
  await page.locator(select('ChangeParameterCommand')).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator(group('SolidModifyPanel')).evaluate(el=>document.activeElement===el));
  await page.locator('.live-navigation [aria-label="Панорамирование"]').click();
  await page.locator(group('SelectPanel')).click();
  await page.locator(select('SelectCommand')).click();
  await page.locator('.live-navigation [aria-label="Выбор объектов"][aria-pressed="true"]').waitFor();
  const search=page.locator('.live-search');
  await search.fill(' брусок '.toUpperCase());
  await search.press('Enter');
  const box=page.locator('.live-parameters[data-command="part.box"]');
  await box.waitFor();
  await search.fill('чертеж');
  await page.locator('.live-search-results [data-command-id="part.createDrawing"]').waitFor();
  await search.press('Escape');
  assert.ok(await box.isVisible(),'Escape dismisses search only');
  await box.getByRole('button',{name:'Отмена'}).click();
  await box.waitFor({state:'detached'});
  await makeXYRectangleSketch(page);
  await commitPanel(page,await openExtrude(page));
  await waitReady(page,1);
  for(const kind of ['counterbore','countersink']){
    await page.locator(create).click();
    await page.locator(item('part.hole.'+kind)).click();
    const panel=page.locator('.live-hole-wizard[data-hole-kind="'+kind+'"]');
    await panel.waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'detached'});
  }
  await addTopCircleSketch(page);
  await page.locator(create).click();
  await page.locator(item('part.cutExtrude')).click();
  await commitPanel(page,page.locator('.live-parameters[data-command="part.cutExtrude"]'));
  await waitReady(page,2);
  assert.deepEqual((await saved(page,project)).features.map(f=>f.type),['extrude','cut-extrude']);
  const viewport=page.locator('[data-testid="cad-viewport"]');
  const first=await viewport.getAttribute('data-camera-position');
  await page.locator('.live-workspace').click();
  await page.locator(menu+' [data-item="views"]').click();
  await page.locator(child+' [data-command-id="view.top"]').click();
  await page.waitForFunction(before=>document.querySelector('[data-testid="cad-viewport"]').getAttribute('data-camera-position')!==before,first);
  assertNoPageErrors(errors,'desktop');
  console.log('✓ Selection, keyboard, hole types and cut extrusion');
  await page.close();

  const second=await newFusionPage(browser);
  await second.page.goto(home,{waitUntil:'networkidle'});
  const id=await createFusionPart(second.page,'Вырез вращением');
  await circleSketch(second.page,[0,20],10);
  await commitRevolve(second.page,await openRevolve(second.page));
  await waitClean(second.page,1);
  await circleSketch(second.page,[0,20],4,2);
  await second.page.locator(create).click();
  await second.page.locator(item('part.cutRevolve')).click();
  const cut=second.page.locator('[data-testid="fusion-revolve-panel"][data-command="part.cutRevolve"]');
  await commitRevolve(second.page,cut);
  await waitClean(second.page,2);
  assert.deepEqual((await saved(second.page,id)).features.map(f=>f.type),['revolve','cut-revolve']);
  assertNoPageErrors(second.errors,'cut revolve');
  console.log('✓ Cut revolve via menu');
  await second.page.close();
  await mobile();
}finally{await browser.close();}
