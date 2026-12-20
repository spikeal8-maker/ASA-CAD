import assert from 'node:assert/strict';

export async function checkToolSwitching({page,phone,canvas,ready,click,btn,field}){
  const viewport=page.viewportSize();
  await page.setViewportSize(phone?{width:390,height:844}:{width:1440,height:900});
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Переходы между инструментами');
  await click('Создать и открыть');
  await ready();
  const category=field('Категория фигур');
  await category.selectOption('extra');
  await click('Деталь');
  assert.equal(await category.inputValue(),'all');
  await btn('Брусок').waitFor();
  await click('Поиск фигур');
  await field('Поиск фигур').fill('Брусок');
  await click('Избранное');
  assert.equal(await category.inputValue(),'favorites');
  await category.selectOption('all');
  await click('Объекты');
  await click('Брусок');
  const r=await canvas.boundingBox();
  const center=[r.x+r.width/2,r.y+r.height/2];
  if(phone)await page.touchscreen.tap(...center);else await page.mouse.click(...center);
  const selected=page.locator('.a3-editor[data-selected="1"][data-objects="1"]');
  await selected.waitFor();
  await ready();
  await click('Линейка на плоскости');
  await btn('Закрыть линейку').waitFor();
  await click('Создать массив');
  await field('Шаг X').waitFor();
  assert.equal(await btn('Закрыть линейку').count(),0);
  await click('Свернуть объекты');
  await click('Рабочая плоскость');
  await btn('Выберите грань · Отмена').waitFor();
  await click('Отразить');
  await btn('Отразить по X').waitFor();
  assert.equal(await btn('Выберите грань · Отмена').count(),0);
  await page.keyboard.press('Escape');
  await selected.waitFor();
  if(!phone){
    await page.keyboard.press('Shift+E');
    await btn('Вернуться к XY').waitFor();
    await click('Цилиндр');
    await click('Задать размеры');
    assert.equal(Number(await field('Подъём Z').inputValue()),20);
    await click('Отмена');
    await click('Вернуться к XY');
    await click('Список объектов');
    await click('Выбрать · Брусок 1');
    await click('Свернуть объекты');
  }
  await click('Профиль');
  await click('Поделиться копией');
  await btn('Скачать файл для отправки').waitFor();
  assert.equal(await page.locator('.a3-account').count(),0);
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await page.locator('.a3-share').waitFor({state:'detached'});
  await selected.waitFor();
  await click('Профиль');
  await page.keyboard.press('Escape');
  await page.locator('.a3-account').waitFor({state:'detached'});
  await selected.waitFor();
  await click('Примечания');
  await field('Примечание к объекту').fill('Опора');
  await click('Сохранить примечание');
  await ready();
  await click('Выбор нескольких');
  await click('Примечания');
  await click('Брусок 1 · Опора');
  assert.equal(await btn('Выбор нескольких').getAttribute('aria-pressed'),'false');
  assert.equal(await selected.count(),1,'Note must select the object even in multi-select');
  await click('Скрыть выделение');
  await page.locator('[data-selected="0"]').waitFor();
  await ready();
  await click('Список объектов');
  await click('Выбрать · Брусок 1');
  assert.ok(await btn('Отразить').isDisabled());
  await click('Показать выбранную фигуру');
  await ready();
  assert.ok(await btn('Показать скрытые формы').isDisabled());
  await page.setViewportSize(viewport);
  await checkSelections({page,phone,canvas,ready,click,btn,field});
  console.log('PASS ASA 3D tool transitions '+(phone?'touch':'desktop'));
}

async function checkSelections({page,phone,canvas,ready,click,btn,field}){
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Видимость и выбор');
  await click('Создать и открыть');
  await ready();
  const count=async n=>{
    await page.locator('.a3-editor[data-selected="'+n+'"]').waitFor();
    await ready();
  };
  const menu=async()=>{
    if(phone)await click('Все инструменты');
    await click('Видимость фигур');
    await page.locator('.a3-visibility').waitFor();
  };
  async function act(name,key){
    if(phone){await menu();await click(name);}
    else await page.keyboard.press(key);
    await ready();
  }
  async function choose(name){
    await click('Список объектов');
    await click('Снять выбор');
    await click('Выбрать · '+name);
    await click('Свернуть объекты');
    await count(1);
  }
  const capture=async()=>{
    const file=page.waitForEvent('download');
    await click('Скачать деталь');
    const {readFile}=await import('node:fs/promises');
    return JSON.parse(await readFile(await (await file).path(),'utf8')).features[0].parameters.objects;
  };
  for(const [i,name] of ['Брусок','Брусок','Цилиндр'].entries()){
    await click(name);
    const r=await canvas.boundingBox();
    const pos=[r.x+(.31+i*.19)*r.width,r.y+.52*r.height];
    if(phone)await page.touchscreen.tap(...pos);else await page.mouse.click(...pos);
    await page.locator('[data-objects="'+(i+1)+'"]').waitFor();
    await count(1);
  }
  await click('Цвет и материал');
  await click('Цвет #e91d2d');
  await ready();
  if(phone)await page.setViewportSize({width:820,height:930});
  await act('Прозрачность','v');
  await act('Выбрать по цвету','Shift+c');
  await count(3);
  await act('Прозрачность','v');
  assert.ok((await capture()).every(c=>c.transparent),'Mixed transparency should become uniform');
  await act('Убрать прозрачность','v');
  assert.ok((await capture()).every(c=>!c.transparent));
  await choose('Цилиндр 3');
  await click('Заблокировать выделение');
  await ready();
  await act('Обратить выбор','Shift+i');
  await count(2);
  if(phone)await menu();
  else{
    await btn('Видимость фигур').press('Enter');
    await page.waitForFunction(()=>document.activeElement===document.querySelector('.a3-visibility button:enabled'));
    const first=page.locator('.a3-visibility button:enabled').first();
    await page.keyboard.press('ArrowDown');
    assert.equal(await first.evaluate(el=>el===document.activeElement),false);
    await page.keyboard.press('ArrowUp');
    assert.ok(await first.evaluate(el=>el===document.activeElement));
  }
  assert.equal(await btn('Скрыть остальные').isDisabled(),true,'Locked object must remain visible');
  await page.keyboard.press('Escape');
  if(phone)await page.setViewportSize({width:390,height:844});
  await choose('Брусок 1');
  await act('Выбрать по форме','Shift+b');
  await count(2);
  await choose('Брусок 1');
  await act('Скрыть остальные','Shift+h');
  await count(1);
  const visible=async()=>Object.fromEntries((await capture()).map(c=>[c.name,!c.hidden]));
  const expected={'Брусок 1':true,'Брусок 2':false,'Цилиндр 3':true};
  assert.deepEqual(await visible(),expected);
  await click('Отменить');await ready();
  assert.ok(Object.values(await visible()).every(Boolean));
  await click('Повторить');await ready();
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();await ready();
  assert.deepEqual(await visible(),expected);
  await act('Показать все','Control+Shift+h');
  assert.ok(Object.values(await visible()).every(Boolean));
  console.log('PASS ASA 3D visibility, colour, shape and inverse '+(phone?'tablet/phone':'desktop'));
}
