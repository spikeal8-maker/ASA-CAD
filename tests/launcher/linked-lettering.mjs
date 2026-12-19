import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkLettering({page,phone,canvas,ready,click,btn,field}){
  const selected=async(n,s=1)=>{
    await page.locator('[data-objects="'+n+'"][data-selected="'+s+'"]').waitFor();
    await ready();
  };
  const tap=async(x,y)=>{
    const r=await canvas.boundingBox(),a=r.x+x*r.width,b=r.y+y*r.height;
    if(phone)await page.touchscreen.tap(a,b);else await page.mouse.click(a,b);
  };
  async function inspect(d,grouped){
    await ready();
    const next=page.waitForEvent('download');
    await click('Скачать деталь');
    const raw=JSON.parse(await readFile(await (await next).path(),'utf8')).features[0].parameters.objects;
    const parts=grouped?raw[0].children:raw;
    const base=parts.find(c=>c.shape.kind==='tube');
    const stamp=parts.find(c=>c.shape.kind==='text');
    const q=base.shape,p=stamp.shape;
    assert.equal(p.wrapLink.host,base.id);
    assert.equal(q.width,d);
    assert.equal(p.wrapRadius,d/2);
    const a=24*Math.PI/180;
    assert.ok(Math.abs(p.basis[1][2]-Math.cos(a))<1e-6);
    const radial=Math.hypot(p.x-q.x,(p.y-q.y)*Math.cos(a)+(stamp.z-base.z)*Math.sin(a));
    assert.ok(Math.abs(radial-d/2)<1e-5);
    return p;
  }
  const panel=page.locator('.a3-info');
  const diameter=async value=>{
    const input=field('Диаметр в свойствах'),pos=await panel.boundingBox();
    await input.fill(String(value));
    await input.press('Enter');
    await ready();
    assert.equal((await panel.boundingBox()).y,pos.y);
  };
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Привязка к трубе');
  await click('Создать и открыть');
  await canvas.waitFor();
  await click('Труба');
  await click('Задать размеры');
  for(const [name,n] of [['Диаметр',60],['Высота Z',48],['Центр X',0],['Центр Y',0],['Подъём Z',0]])
    await field(name).fill(String(n));
  await click('Добавить');
  await selected(1);
  if(await btn('Свернуть объекты').isVisible())await click('Свернуть объекты');
  await click('Вращать X');
  await click('Угол X');
  const angle=field('Вращать X · значение');
  await angle.fill('24');
  await angle.press('Enter');
  await selected(1);
  await btn('Спереди').press('Enter');
  await page.waitForTimeout(400);
  await click('Текст');
  await tap(.47,.54);
  await selected(2);
  assert.ok(await btn('Сделать отверстием').isVisible());
  assert.ok(await btn('Цвет и материал').isVisible());
  assert.equal((await inspect(60,false)).cut,false);
  await field('Текст надписи').fill('АБ');
  await field('Текст надписи').press('Shift+Tab');
  await ready();
  assert.equal((await inspect(60,false)).cut,false);
  await field('Текст надписи').fill('АСА');
  await field('Толщина надписи, мм').fill('2');
  await click('Сделать отверстием');
  await selected(2);
  assert.equal((await inspect(60,false)).cut,true);
  await page.keyboard.press('Control+a');
  await selected(2,2);
  await click('Слияние');
  await selected(1);
  await diameter(84);
  const first=await inspect(84,true);
  assert.equal(first.text,'АСА');
  assert.equal(first.height,2);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  await page.keyboard.press('Control+a');
  await selected(1);
  await diameter(42);
  const changed=await inspect(42,true);
  assert.equal(changed.cut,true);
  assert.equal(changed.height,2);
  assert.deepEqual(changed.wrapLink,first.wrapLink);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await inspect(84,true),first);
  await page.keyboard.press('Control+y');
  assert.deepEqual(await inspect(42,true),changed);
  console.log('PASS direct wall drop, linked cut, diameter, fixed card and history '+(phone?'touch':'mouse'));
}
