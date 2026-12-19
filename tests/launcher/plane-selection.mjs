import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function checkBounds({page,phone,canvas,ready,click,btn,field}){
  const open=async title=>{
    await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await click('Создать проект — ASA 3D');
    await field('Название проекта').fill(title);
    await click('Создать и открыть');
    await canvas.waitFor();
  };
  const place=async(x,y)=>{
    const r=await canvas.boundingBox(),left=r.x+x*r.width,top=r.y+y*r.height;
    if(phone)await page.touchscreen.tap(left,top);else await page.mouse.click(left,top);
  };
  const selected=async(n,s=1)=>{
    await page.locator('[data-objects="'+n+'"][data-selected="'+s+'"]').waitFor();
    await ready();
  };
  const measure=async values=>{
    await page.waitForFunction(expected=>{
      const a=[...document.querySelectorAll('[data-measure]')];
      return a.length===3&&a.every((el,i)=>Math.abs(Number(el.textContent)-expected[i])<.01);
    },values);
  };
  await open('Габариты на плоскости');
  await click('Брусок');
  await place(.5,.49);
  await selected(1);
  await measure([20,20,20]);
  await click('Вращать Y');
  await click('Угол Y');
  const angle=field('Вращать Y · значение');
  await angle.fill('45');
  await angle.press('Enter');
  await measure([28.28,20,28.28]);
  await ready();
  await click('Угол справа спереди');
  await click('Ширина X на поле');
  const width=field('Изменить X · значение');
  await width.fill('40');
  await width.press('Enter');
  await measure([40,20,28.28]);
  await ready();
  const grid=await field('Шаг сетки').boundingBox(),settings=await btn('Параметры поля').boundingBox();
  assert.ok(Math.max(grid.y-settings.y-settings.height,grid.x-settings.x-settings.width)>5);
  await click('Скрыть выделение');
  await selected(1,0);
  await click('Видимость фигур');
  await page.getByRole('button',{name:/Показать · /}).first().click();
  await selected(1,0);
  assert.ok(await btn('Показать скрытые формы').isDisabled());
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();

  await open('Рельеф на втулке');
  await click('Цилиндр');
  await click('Задать размеры');
  for(const [key,v] of [['Диаметр',60],['Высота Z',48],['Центр X',0],['Центр Y',0],['Подъём Z',0]])
    await field(key).fill(String(v));
  await click('Добавить');
  await selected(1);
  if(await btn('Свернуть объекты').isVisible())await click('Свернуть объекты');
  await click('Текст');
  await place(.75,.51);
  await selected(2);
  const label=field('Текст надписи');
  await label.fill('АСА 3D');
  await field('Толщина надписи, мм').fill('2');
  await click('Нанести на цилиндр');
  await click('Отменить оборачивание');
  assert.equal(await label.inputValue(),'АСА 3D');
  await click('Нанести на цилиндр');
  await btn('Спереди').press('Enter');
  await page.waitForTimeout(400);
  await place(phone?.30:.34,.495);
  await btn('Отменить оборачивание').waitFor({state:'hidden'});
  await selected(2);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  const next=page.waitForEvent('download');
  await click('Скачать деталь');
  const [base,stamp]=JSON.parse(await readFile(await (await next).path(),'utf8')).features[0].parameters.objects;
  const p=stamp.shape;
  assert.equal(p.text,'АСА 3D');
  assert.equal(p.height,2);
  assert.equal(p.wrapRadius,30);
  assert.ok(Math.abs(Math.hypot(p.x-base.shape.x,p.y-base.shape.y)-30)<1e-6);
  assert.deepEqual(p.basis[1],[0,0,1]);
  console.log('PASS workplane selection, single reveal and cylindrical relief '+(phone?'touch':'mouse'));
}
