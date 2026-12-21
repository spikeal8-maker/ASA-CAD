import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkParameters({page,phone,canvas,ready,click,btn,field}){
  const panel=page.locator('.a3-info');
  const input=k=>field(k+' в свойствах');
  const slider=k=>field(k+' ползунком');
  const set=async(k,n)=>{
    await input(k).fill(String(n));
    await input(k).press('Enter');
    await ready();
    assert.equal(await input(k).inputValue(),String(n));
    assert.equal(await slider(k).inputValue(),String(n));
  };
  const read=async()=>{
    const next=page.waitForEvent('download');
    await click('Скачать деталь');
    return JSON.parse(await readFile(await (await next).path(),'utf8')).features[0].parameters.objects;
  };
  const add=async(name,count,u,v)=>{
    await click(name);
    const r=await canvas.boundingBox();
    const xy=[r.x+u*r.width,r.y+v*r.height];
    if(phone)await page.touchscreen.tap(...xy);else await page.mouse.click(...xy);
    await page.locator('[data-selected="1"][data-objects="'+count+'"]').waitFor();
    await ready();
    await panel.waitFor();
    assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
  };
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Параметры фигур');
  await click('Создать и открыть');
  await ready();
  assert.equal(await btn('Восьмигранник').count(),0);
  await add('Брусок',1,.36,.52);
  const r=await slider('Радиус').boundingBox();
  if(phone)await page.touchscreen.tap(r.x+r.width*.47,r.y+r.height/2);
  else{
    await page.mouse.move(r.x+7,r.y+r.height/2);
    await page.mouse.down();
    await page.mouse.move(r.x+r.width*.47,r.y+r.height/2,{steps:6});
    assert(Number(await input('Радиус').inputValue())>2);
    await page.mouse.up();
  }
  await ready();
  assert((await read())[0].shape.radius>2);
  await click('Отменить');await ready();
  assert.equal((await read())[0].shape.radius??0,0);
  await click('Повторить');await ready();
  assert((await read())[0].shape.radius>2);
  if(!await panel.isVisible())await page.keyboard.press('Control+a');
  await set('Шаги',3);
  await set('Радиус',6);
  await set('Высота',8);
  assert.equal(await input('Радиус').inputValue(),'4');
  await add('Шестигранник',2,.62,.52);
  await set('Грани',3);await set('Грани',8);
  assert.equal(await field('Название фигуры').inputValue(),'Восьмигранник 2');
  await add('Цилиндр',3,.36,.72);
  await set('Скос',2);await set('Сегменты',4);await set('Стороны',12);
  await add('Шар',4,.62,.72);
  await set('Шаги',5);
  const original=await read();
  const [box,polygon,cylinder,sphere]=original.map(c=>c.shape);
  assert.deepEqual([box.radius,box.steps,polygon.sides,cylinder.sides,cylinder.bevel,cylinder.segments,sphere.steps],[4,3,8,12,2,4,5]);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();await ready();
  assert.deepEqual(await read(),original);
  console.log('PASS shape controls and reopen',phone?'phone':'desktop');
}
