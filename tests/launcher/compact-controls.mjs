import assert from 'node:assert/strict';

export async function checkCompact({page,phone,canvas,ready,click,btn,field}){
  const previous=page.viewportSize();
  const viewport=phone?{width:390,height:844}:{width:760,height:760};
  await page.setViewportSize(viewport);
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Каталог и выбор на поле');
  await click('Создать и открыть');
  await ready();
  const layout=()=>page.evaluate(()=>['.a3-stage','.a3-list','.a3-tile','.a3-filter'].map(s=>{
    const {x,y,width,height}=document.querySelector(s).getBoundingClientRect();
    return [x,y,width,height];
  }));
  const start=await layout();
  if(!phone){
    const tile=page.locator('.a3-tile').first();
    await tile.hover({position:{x:13,y:24}});
    await tile.locator('canvas').waitFor();
    assert.deepEqual(await layout(),start,'Hover moved the workplane');
    await page.mouse.move(10,12);
    await tile.locator('canvas').waitFor({state:'detached'});
    assert.deepEqual(await layout(),start);
  }
  const list=page.locator('.a3-list');
  await click('Следующие фигуры');
  await page.waitForFunction(()=>document.querySelector('.a3-list').scrollLeft>100);
  await click('Каталог фигур');
  await list.waitFor({state:'detached'});
  await page.waitForFunction(h=>document.querySelector('.a3-stage canvas').clientHeight>=h+95,start[0][3]);
  assert.equal((await canvas.boundingBox()).y,start[0][1]);
  await click('Каталог фигур');
  await list.waitFor();
  assert.deepEqual(await layout(),start);
  const r=await canvas.boundingBox();
  async function tap(x,y){
    const at=[r.x+x*r.width,r.y+y*r.height];
    if(phone)await page.touchscreen.tap(...at);else await page.mouse.click(...at);
  }
  async function state(n,count){
    await page.locator(`[data-objects="${n}"][data-selected="${count}"]`).waitFor();
    await ready();
  }
  await click('Брусок');await tap(.39,.53);await state(1,1);
  await click('Цилиндр');await tap(.61,.47);await state(2,1);
  const select='Выбор нескольких';
  const visible=async label=>assert.ok(await btn(label).evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),label+' outside toolbar');
  for(const label of [select,'Отменить','Повторить','Дублировать','Удалить объекты','Все инструменты'])await visible(label);
  await click(select);
  await tap(.39,.53);await state(2,2);
  assert.equal(await page.locator('.a3-frame').count(),0);
  assert.equal(await page.locator('.a3-marks svg').count(),2);
  await tap(.61,.47);await state(2,1);
  await tap(.61,.47);await state(2,2);
  await click(select);
  await state(2,2);
  await btn('Вращать Z').waitFor();
  if(!phone){
    // Hovering the edge and grabbing the middle should produce one zero mark.
    const turn=btn('Вращать Z');
    const box=await turn.boundingBox();
    const mark=()=>page.locator('.a3-dial>circle').last().evaluate(el=>[el.getAttribute('cx'),el.getAttribute('cy')]);
    await turn.hover({position:{x:6,y:18}});
    const before=await mark();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    assert.deepEqual(await mark(),before);
    await page.mouse.up();
    await state(2,2);
  }
  await click('Все инструменты');
  await visible('Сгруппировать');
  await click('Сгруппировать');
  await state(1,1);
  assert.equal(await btn('Все инструменты').getAttribute('aria-expanded'),'false');
  await click('Отменить');
  await page.locator('[data-objects="2"]').waitFor();
  for(const size of [viewport,{width:667,height:375}]){
    await page.setViewportSize(size);
    await click('Брусок');
    await click('Задать размеры');
    await visible('Отмена');
    assert.equal(await btn('Каталог фигур').isVisible(),false);
    await click('Отмена');
    await click('Все инструменты');
    await click('Видимость фигур');
    const menu=await page.locator('.a3-visibility').boundingBox();
    const bar=await page.locator('.a3-shelf').boundingBox();
    assert.ok(menu.y<=bar.y+bar.height+8&&menu.y+menu.height<=size.height);
    await page.keyboard.press('Escape');
    await page.locator('.a3-visibility').waitFor({state:'detached'});
  }
  await page.setViewportSize(previous);
  console.log('PASS stable catalog and multiple selection '+(phone?'touch':'square'));
}
