import assert from 'node:assert/strict';
import { createFusionPart } from '../m3/FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, openExtrude, commitPanel, waitReady } from '../m3/fusion-solid-flow-support.mjs';

export async function checkTreeModes(browser, phone) {
  const page = await browser.newPage({ viewport: {width:1440,height:900}, hasTouch:phone, isMobile:phone });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(16000);
  const tree = page.locator('.k-tree-panel');
  const hit = l => phone ? l.tap() : l.click();
  const button = name => tree.getByRole('button', { name, exact:true });
  const choose = name => hit(button(name));
  const menu = async name => { await choose('Фильтр дерева'); await choose(name); };
  const search = tree.getByLabel('Поиск в дереве');
  const shot = tag => page.screenshot({path:'artifacts/launcher-browser/tree-'+tag+(phone?'-phone':'')+'.png'});
  const openTree = async () => {
    if (!await tree.isVisible()) await hit(page.locator(phone ? '.k-mobile-navigation' : '.k-management-rail')
      .getByRole(phone ? 'button' : 'tab',{name:'Дерево',exact:true}));
    await tree.waitFor();
  };
  const operation = tree.locator('[data-feature-id]');
  try {
    await page.goto(home,{waitUntil:'networkidle',timeout:50000});
    await createFusionPart(page,'Дерево построения');
    const sketch = await makeXYRectangleSketch(page,60,40);
    await commitPanel(page,await openExtrude(page));
    await waitReady(page,1);
    if (phone) await page.setViewportSize({width:390,height:844});
    await page.locator('.part-editor-select').selectOption('kompas');
    await waitReady(page,1);
    await openTree();
    await choose('Структурное представление');
    assert.equal(await tree.locator('[data-tree-section]').count(),3);
    await choose('Настройки дерева');
    await choose('Порядковый номер');
    assert.equal(await operation.locator('.k-c-aux').innerText(),'2');
    await choose('Настройки дерева');
    await choose('Свернуть ветви');
    assert.equal(await operation.count(),0);
    await choose('Настройки дерева');
    await choose('Развернуть ветви');
    assert.equal(await operation.count(),1);
    await menu('Эскизы');
    assert.equal(await operation.count(),0);
    await hit(tree.locator('[data-sketch-id]'));
    assert.equal(await tree.getAttribute('data-selected-sketch-id'),sketch);
    await choose('Отношения');
    const relations=tree.locator('[data-tree-details=relations]');
    assert.match(await relations.innerText(),/Плоскость XY/);
    assert.match(await relations.innerText(),/выдавливания/);
    await choose('Отношения');
    await menu('Операции');
    assert.equal(await tree.locator('[data-sketch-id]').count(),0);
    await hit(operation);
    await choose('Отношения');
    assert.match(await relations.innerText(),/Эскиз 1/);
    await shot('relations');
    await choose('Переменные');
    assert.match(await tree.locator('[data-tree-details=variables]').innerText(),/10 мм/);
    await choose('Переменные');
    await menu('Тела');
    assert.equal(await tree.locator('[data-body-id]').count(),1);
    await menu('Параметры');
    if (!phone) {
      await page.keyboard.press('Control+Slash');
      assert.ok(await search.evaluate(n=>document.activeElement===n));
    }
    await search.fill('нет такого размера');
    await tree.getByText('Нет подходящих объектов').waitFor();
    await search.fill('расстояние'.toUpperCase());
    await tree.getByText('Расстояние: 10 мм',{exact:true}).waitFor();
    await shot('search');
    await choose('Сбросить фильтр и поиск');
    await choose('История построения');
    assert.equal(await search.inputValue(),'');
    assert.equal(await tree.locator('[data-tree-section]').count(),0);
    assert.equal(await tree.locator('[data-body-id]').count(),1);
    if (phone) await hit(tree.locator('[data-feature-edit-id]'));
    else await operation.locator('.k-lbl').dblclick();
    const panel = page.locator('.k-extrusion:visible');
    await panel.waitFor();
    const distance = panel.getByLabel('Расстояние, мм',{exact:true});
    assert.equal(await distance.inputValue(),'10');
    await distance.fill('13');
    await hit(panel.locator('[data-param-commit]'));
    await page.locator('[data-bounds="-30,-20,0,30,20,13"]').waitFor();
    assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'),'1');
    await openTree();
    await hit(operation);
    await choose('Переменные');
    assert.match(await tree.locator('[data-tree-details=variables]').innerText(),/13 мм/);
    assert.deepEqual(errors,[]);
    console.log('KOMPAS tree structure, search, filters, references, values and edit PASS',phone);
  } catch (e) {
    await shot('error');
    console.log(errors, (await page.locator('body').innerText()).slice(-510));
    throw e;
  } finally { await page.close(); }
}
