import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

/** Duplicate starts coincident. The next drag must move the selected copy
 * even if depth and triangle hit positions are identical to the original. */
export async function checkRepeat({page,phone,canvas,ready,click,field}){
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Шаг копирования');
  await click('Создать и открыть');
  await canvas.waitFor();
  const r=await canvas.boundingBox();
  const x=r.x+r.width*.42,y=r.y+r.height*.51;
  async function read(n){
    await page.locator('[data-objects="'+n+'"][data-selected="1"]').waitFor();
    await ready();
    const next=page.waitForEvent('download');
    await click('Скачать деталь');
    return JSON.parse(await readFile(await (await next).path(),'utf8')).features[0].parameters.objects;
  }
  const duplicate=()=>phone?click('Дублировать'):page.keyboard.press('Control+d');
  await click('Брусок');
  if(phone)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  const [base]=await read(1);
  await duplicate();
  const [,copy]=await read(2);
  assert.deepEqual(copy.shape,base.shape);
  const touch=phone?await page.context().newCDPSession(page):null;
  const send=(type,p)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
  if(touch)await send('touchStart',{x,y});
  else{await page.mouse.move(x,y);await page.mouse.down();}
  for(let i=1;i<=6;i++){
    const next=x+i*(phone?10:20);
    if(touch)await send('touchMove',{x:next,y});else await page.mouse.move(next,y);
  }
  if(touch){await send('touchEnd');await touch.detach();}else await page.mouse.up();
  const [fixed,moved]=await read(2);
  assert.deepEqual(fixed,base);
  assert.equal(moved.id,copy.id);
  const dx=moved.shape.x-base.shape.x;
  assert.ok(dx>10);
  await duplicate();
  const [,,last]=await read(3);
  assert.equal(last.shape.x,moved.shape.x+dx);
  assert.notEqual(last.id,moved.id);
  console.log('PASS duplicate, drag and repeat '+(phone?'touch':'desktop'),dx);

  // Rebuilding the scene resets OrbitControls. The minimum distance for the
  // whole scene must never push the camera back away from the focused part.
  await click('Брусок');
  await click('Задать размеры');
  for(const key of ['Ширина X','Длина Y','Высота Z'])await field(key).fill('1');
  await field('Центр X').fill('9990');
  await click('Добавить');
  await read(4);
  await click('Показать всё');
  await page.keyboard.press('f');
  const outline=page.locator('.a3-frame polyline').first();
  const width=()=>outline.evaluate(p=>p.getBoundingClientRect().width);
  const before=await width();
  assert.ok(before>100);
  await duplicate();
  await read(5);
  const after=await width();
  assert.ok(Math.abs(after-before)<.1,JSON.stringify({before,after}));
  console.log('PASS focus through recompute',before,after);
}
