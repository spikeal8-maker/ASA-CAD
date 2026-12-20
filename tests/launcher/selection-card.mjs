import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkCard({page,phone,canvas,ready,click,btn,field}){
  const before=page.viewportSize();
  await page.setViewportSize(phone?{width:390,height:844}:{width:1366,height:768});
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Карточка и инструменты');
  await click('Создать и открыть');
  await ready();
  const panel=page.locator('.a3-info');
  const size=key=>field(key+' в свойствах');
  const set=async (f,n)=>{
    await f.fill(String(n));
    await f.press('Enter');
    await ready();
    assert.equal(await f.inputValue(),String(n));
  };
  const press=async name=>{await click(name);await ready();};
  const add=async(name,u,count)=>{
    await click(name);
    const r=await canvas.boundingBox();
    const pos=[r.x+u*r.width,r.y+.54*r.height];
    if(phone)await page.touchscreen.tap(...pos);else await page.mouse.click(...pos);
    await page.locator('[data-selected="1"][data-objects="'+count+'"]').waitFor();
    await ready();
    await panel.waitFor();
  };
  const read=async()=>{
    const next=page.waitForEvent('download');
    await click('Скачать деталь');
    return JSON.parse(await readFile(await (await next).path(),'utf8')).features[0].parameters.objects;
  };
  await add('Брусок',.39,1);
  const top=(await panel.boundingBox()).y;
  assert.equal(await panel.getByRole('slider').count(),3);
  assert.equal(await panel.getByText('Свойства',{exact:true}).count(),0);
  await set(field('Название фигуры'),'Корпус');
  for(const [label,value] of [['Ширина',24],['Длина',26],['Высота',15]])await set(size(label),value);
  const slider=field('Высота ползунком');
  const r=await slider.boundingBox();
  if(phone)await page.touchscreen.tap(r.x+.38*r.width,r.y+r.height/2);
  else{
    const grip=btn('Изменить высоту'),initial=await grip.boundingBox();
    await page.mouse.move(r.x+.17*r.width,r.y+r.height/2);
    await page.mouse.down();
    await page.mouse.move(r.x+.38*r.width,r.y+r.height/2,{steps:4});
    assert.ok((await grip.boundingBox()).y<initial.y-5,'No preview while dragging');
    await page.mouse.up();
  }
  await ready();
  const height=Number(await size('Высота').inputValue());
  assert.ok(height>30&&height<50,'Range did not update the height');
  await press('Свернуть параметры');
  assert.equal(await panel.getByRole('slider').count(),0);
  const line=await panel.boundingBox();
  assert.ok(line.height<=42&&line.y===top);
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth&&[...el.querySelectorAll('button,input')].every(b=>{
    const r=b.getBoundingClientRect();
    return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  })));
  await press('Цвет и материал');
  assert.equal(await panel.locator('.a3-paints button').count(),36);
  await press('Цвет #009fd7');
  await press('Сделать отверстием');
  assert.equal(await btn('Сделать отверстием').getAttribute('aria-pressed'),'true');
  await press('Цвет и материал');
  assert.equal(await btn('Цвет и материал').getAttribute('aria-pressed'),'true');
  await press('Заблокировать выделение');
  assert.ok(await btn('Скрыть выделение').isDisabled());
  await press('Разблокировать выделение');
  await press('Развернуть параметры');
  assert.equal((await panel.boundingBox()).y,top);
  await click('Все инструменты');
  await click('Координаты и размеры');
  await field('Центр X').fill('-40');
  await press('Применить');
  assert.equal(await panel.getByRole('slider').count(),3);
  await add('Труба',.64,2);
  await set(size('Диаметр'),34);
  await set(size('Стенка'),3);
  await set(size('Высота'),18);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  const items=await read();
  const base=items.find(c=>c.name==='Корпус');
  const tube=items.find(c=>c.shape.kind==='tube').shape;
  assert.deepEqual([base.color,base.shape.cut,base.shape.width,base.shape.length,base.shape.height,base.shape.x],
    ['#009fd7',false,24,26,height,-40]);
  assert.deepEqual([tube.width,tube.wall,tube.height],[34,3,18]);
  // Applying the first body's own colour must still update other members.
  assert.notEqual(items[0].color,items[1].color);
  async function selectAll(){
    await page.keyboard.press('Control+a');
    await page.locator('[data-selected="2"]').waitFor();
    await ready();
  }
  async function recolor(){
    await press('Цвет и материал');
    assert.equal(await panel.locator('.a3-paints [aria-pressed=true]').count(),0);
    await press('Цвет '+items[0].color);
  }
  await selectAll();
  await recolor();
  assert.ok((await read()).every(c=>c.color===items[0].color));
  await press('Отменить');
  await selectAll();
  await press('Сгруппировать');
  await recolor();
  const [group]=await read();
  assert.ok(group.children.every(c=>c.color===items[0].color));
  await page.setViewportSize(before);
  console.log('PASS single header, quick controls, height slider and tube '+(phone?'touch':'desktop'));
}
