import assert from 'node:assert/strict';
import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
const browser=await chromium.launch();
try{
  for(const phone of [false,true]){
    const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},
      isMobile:phone,hasTouch:phone});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const btn=name=>page.getByRole('button',{name,exact:true});
    const click=name=>phone?btn(name).tap():btn(name).click();
    const field=name=>page.getByLabel(name,{exact:true});
    const canvas=page.locator('.a3-stage canvas');
    const ready=async()=>{
      await page.locator('.a3-editor[data-recompute-status="clean"]').waitFor();
      await canvas.waitFor();
      await page.waitForFunction(()=>!document.querySelector('.a3-actions [aria-label="Список объектов"]')?.disabled);
    };
    await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
    await click('Создать проект — ASA 3D');
    await field('Название проекта').fill('Ворота');
    await click('Создать и открыть');
    await canvas.waitFor();
    assert.equal(await btn('Объекты').getAttribute('aria-pressed'),'true');
    await click('Стена с зубцами');
    await field('Имя объекта').fill('Стена');
    await field('Число зубцов').fill('10');
    await click('Добавить');
    await ready();
    await click('Свернуть объекты');
    await click('Сверху');
    await page.waitForFunction(()=>new DOMMatrix(document.querySelector('.a3-cube>div').style.transform).m32>.999);
    const area=await canvas.boundingBox();
    const at={x:area.x+area.width/2,y:area.y+area.height/2};
    const end={x:at.x+42,y:at.y-21};
    if(phone){
      const touch=await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[at]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[end]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await touch.detach();
    }else{
      await page.mouse.move(at.x,at.y);
      await page.mouse.down();
      await page.mouse.move(end.x,end.y,{steps:5});
      await page.mouse.up();
    }
    await ready();
    const x=Number(await field('Позиция X').inputValue()),y=Number(await field('Позиция Y').inputValue());
    assert.ok(x>0&&y>0&&Math.abs(x-2*y)<2,'Pointer displacement '+x+','+y);
    await click('Отменить');
    await ready();
    await click('Свернуть объекты');
    await click('Арка');
    await field('Имя объекта').fill('Вход');
    await click('Отверстие');
    await field('Центр X').fill('9');
    await click('Добавить');
    await ready();
    await click('Выбрать · Стена');
    await click('Равнять');
    await click('Выровнять X · Центр');
    await ready();
    await click('Слить');
    await ready();
    await click('Сохранить');
    await page.locator('[data-document-dirty="false"]').waitFor();
    await page.reload();
    await ready();
    await click('Список объектов');
    await click('Выбрать · Слияние · 2');
    await click('Закрепить');
    await ready();
    assert.equal(await btn('Удалить объекты').isDisabled(),true);
    await click('Разблокировать');
    await ready();
    await click('Массив');
    await field('Всего фигур').fill('4');
    await field('Шаг X').fill('0');
    await field('Шаг Y').fill('12');
    await click('Построить массив');
    await ready();
    const bounds=async()=>(await page.locator('.a3-stage [data-bounds]').first().getAttribute('data-bounds')).split(',').map(Number);
    assert.ok(Math.abs((await bounds())[4]-38.5)<.0001);
    await click('Отменить');
    await ready();
    assert.ok(Math.abs((await bounds())[4]-2.5)<.0001);
    await click('Повторить');
    await ready();
    assert.ok(Math.abs((await bounds())[4]-38.5)<.0001);
    await click('Свернуть объекты');
    const file=page.waitForEvent('download');
    await click('Скачать деталь');
    const {readFile}=await import('node:fs/promises');
    const doc=JSON.parse(await readFile(await (await file).path(),'utf8'));
    const group=doc.features[0].parameters.objects[0];
    assert.equal(group.children.length,4);
    for(const wall of group.children){
      assert.equal(wall.mode,'union');
      assert.equal(wall.children[1].shape.x,0);
      assert.equal(wall.children[1].shape.cut,true);
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS ASA 3D gates '+(phone?'touch':'desktop'));
  }
} finally {await browser.close();}
