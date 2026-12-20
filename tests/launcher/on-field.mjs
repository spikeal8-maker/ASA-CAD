import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkOnField({page,phone,canvas,ready,click,btn,field}){
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('На поле');
  await click('Создать и открыть');
  await canvas.waitFor();
  const rect=await canvas.boundingBox();
  async function tap(u,v){
    const x=rect.x+u*rect.width,y=rect.y+v*rect.height;
    if(phone)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  }
  async function state(n,k=1){
    await page.locator('[data-objects="'+n+'"][data-selected="'+k+'"]').waitFor({timeout:45000});
    await ready();
    if(k)await btn('Изменить X').waitFor();
  }
  async function read(){
    const download=page.waitForEvent('download');
    await click('Скачать деталь');
    return JSON.parse(await readFile(await (await download).path(),'utf8')).features[0].parameters.objects;
  }
  async function guide(label){
    await click(label);
    if(phone)await click('Применить');
    await ready();
  }
  await click('Брусок');
  await tap(.39,.52);
  await state(1);
  await click('Угол справа спереди');
  await click('Ширина X на поле');
  const x=field('Изменить X · значение'),y=field('Изменить Y · значение');
  await x.fill('28,5');
  if(phone)await y.tap();else await x.press('Tab');
  assert.ok(await y.evaluate(el=>el===document.activeElement));
  await y.fill('24');
  await y.press('Enter');
  await state(1);
  const [block]=await read();
  assert.deepEqual([block.shape.width,block.shape.length,block.shape.height],[28.5,24,20]);
  await click('Цилиндр');
  await tap(.61,.4);
  await state(2);
  const [,tube]=await read();
  if(phone)await click('Выбор нескольких');
  if(!phone)await page.keyboard.down('Shift');
  await tap(.39,.51);
  if(!phone)await page.keyboard.up('Shift');
  else await click('Выбор нескольких'); // Finish picking and expose the transform handles.
  await state(2,2);
  if(phone)await click('Выровнять');else await page.keyboard.press('l');
  await page.locator('.a3-guides .dot').first().waitFor();
  assert.equal(await page.locator('.a3-guides .dot').count(),9);
  await tap(.39,.51);
  await page.getByText(/Опора ·/).waitFor();
  await guide('Выровнять X · Центр');
  await state(2,2);
  const [fixed,aligned]=await read();
  assert.equal(fixed.shape.x,block.shape.x);
  assert.equal(aligned.shape.x,block.shape.x);
  assert.equal(aligned.shape.y,tube.shape.y);
  if(phone)await click('Отразить');else await page.keyboard.press('m');
  await page.locator('.a3-guides .flip').first().waitFor();
  assert.equal(await page.locator('.a3-guides .flip').count(),3);
  await guide('Отразить по Z');
  await state(2,2);
  const result=await read();
  assert.ok(result.every(c=>c.shape.basis[2][2]===-1&&Math.abs(c.z-Math.max(block.shape.height,tube.shape.height))<1e-5));
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  assert.deepEqual(await read(),result);
  console.log('PASS paired dimensions, fixed alignment, Z mirror and reload '+(phone?'touch':'desktop'));
}
