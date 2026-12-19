import assert from 'node:assert/strict';

export async function measureWall({page,phone,click,at,btn,field}){
  const tap=()=>phone?page.touchscreen.tap(at.x,at.y):page.mouse.click(at.x,at.y);
  await click('Рабочая плоскость');
  await tap();
  await click('Линейка на плоскости');
  await tap();
  await click('Вернуться к XY');
  await tap();
  assert.match(await btn('Закрыть линейку').innerText(),/3D · 17[.,]28 мм/);
  await click('Закрыть линейку');
  await click('Рабочая плоскость');
  await tap();
  await click('Арка');
  await click('Задать размеры');
  const height=field('Подъём Z');
  assert.ok(Math.abs(Number(await height.inputValue())-17.28)<.001);
  await click('Вернуться к XY');
  assert.equal(Number(await height.inputValue()),0);
  await click('Отмена');
}

export async function checkProjection({page,click,ready,field}){
  await click('Параллельная проекция');
  await click('Показать всё');
  const line=page.locator('.a3-frame polyline').first();
  const span=()=>line.evaluate(l=>l.getBBox().width);
  const initial=await span();
  const canvas=await page.locator('.a3-stage canvas').boundingBox();
  await page.mouse.move(canvas.x+canvas.width*.4,canvas.y+canvas.height*.4);
  await page.mouse.wheel(0,-280);
  await page.waitForFunction(w=>document.querySelector('.a3-frame polyline')?.getBBox().width>w*1.04,initial);
  const zoom=await span();
  await field('Позиция X').fill('7');
  await click('Переместить');
  await ready();
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Позиция X"]')?.value)===7);
  assert.ok(Math.abs(await span()-zoom)<.1,'Orthographic zoom changed after moving the array');
  await click('Показать всё');
  await page.waitForFunction(()=>Math.abs(parseFloat(document.querySelector('[data-camera-target]')?.dataset.cameraTarget)-7)<.001);
}

export async function checkMat({page,click,field}){
  await click('Свернуть объекты');
  await click('Параметры поля');
  await field('Ширина, мм').fill('240');
  await field('Глубина, мм').fill('170');
  await field('Клетка, мм').selectOption('2');
  await field('Единицы поля').selectOption('cm');
  assert.equal(await field('Ширина, см').inputValue(),'24');
  await click('Применить');
  await field('Шаг сетки').selectOption('0.25');
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  assert.equal(await field('Шаг сетки').inputValue(),'0.25');
  await click('Параметры поля');
  assert.equal(await field('Ширина, см').inputValue(),'24');
  await click('Сбросить');
  assert.equal(await field('Шаг сетки').inputValue(),'1');
}

export async function checkLandscape({page,click}){
  await page.setViewportSize({width:667,height:375});
  await click('Изометрия');
  const box=await page.locator('.a3-stage').boundingBox();
  const tile=await page.getByRole('button',{name:'Брусок',exact:true}).boundingBox();
  assert.ok(box.height>275&&box.width>430&&tile.x>=box.x+box.width-1,'Side palette covered the grid');
  await click('Брусок');
  await click('Задать размеры');
  await click('Цвет тела');
  const panel=page.locator('.a3-inspector');
  const colors=panel.locator('.a3-colors>div button');
  await colors.first().waitFor();
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),'Color controls overflow the inspector');
  assert.ok(await colors.evaluateAll(buttons=>buttons.every(b=>{
    const r=b.closest('.a3-inspector').getBoundingClientRect();
    const c=b.getBoundingClientRect();
    return c.left>=r.left&&c.right<=r.right;
  })),'Clipped swatches');
  for(const item of [colors.first(),colors.last()]){
    await item.tap();
    assert.equal(await item.getAttribute('aria-pressed'),'true');
  }
  await click('Отмена');
}
