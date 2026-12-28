import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {root} from './drawing-lab.mjs';

const b=await chromium.launch();
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.setDefaultTimeout(6000);
const btn=name=>p.getByRole('button',{name,exact:true});
const canvas=p.locator('.kd-canvas');
const count=()=>p.locator('[data-entity]').count();
const group=name=>btn('Все команды · '+name).tap();
const shot=name=>p.screenshot({path:root+'/adaptive-'+name+'.png'});
const pick=async (name,id)=>{
  await group(name);
  await p.locator('.kd-palette [data-command-id="'+id+'"]').tap();
  await p.locator('.kd-palette').waitFor({state:'detached'});
};
const tap=async(x,y)=>{
  const pt=await p.locator('[data-model]').evaluate((g,xy)=>{
    const point=new DOMPoint(...xy).matrixTransform(g.getScreenCTM());
    return [point.x,point.y];
  },[x,y]);
  await p.touchscreen.tap(...pt);
};
try{
  await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await btn('Fusion').waitFor();
  await shot('home');
  await btn('Fusion').tap();
  await p.getByLabel('Тип документа').selectOption('drawing');
  await btn('Создать и открыть').tap();
  await canvas.waitFor();
  assert.match(p.url(),/cad\/fusion\//);
  for(const [width,height] of [[320,680],[844,390],[390,844]]){
    await p.setViewportSize({width,height});
    await p.locator('.kd-portable').waitFor();
    await p.waitForTimeout(120);
    const box=await canvas.boundingBox();
    assert.equal(await p.evaluate(()=>window.innerWidth),width);
    for(const name of ['Геометрия','Правка','Размеры','Ещё']){
      await group(name);
      const d=p.locator('.kd-palette');
      assert.ok(await d.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth));
      assert.deepEqual(await canvas.boundingBox(),box);
      await btn('Закрыть инструменты').tap();
    }
    await shot('sheet-'+width);
  }
  await pick('Геометрия','draft.circleTwo');
  assert.equal(await p.locator('.kd-panel').isVisible(),false);
  await tap(65,160);await tap(145,160);
  assert.equal(await count(),1);
  await p.locator('.kd-stop').tap();
  await pick('Размеры','draft.dimension.diameter');
  await tap(145,160);await tap(170,205);
  assert.equal(await count(),2);
  await p.locator('.kd-stop').tap();
  await shot('dimension');
  const cdp=await p.context().newCDPSession(p);
  const event=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  await event('touchStart',[{x:170,y:380},{x:240,y:380}]);
  await event('touchMove',[{x:140,y:380},{x:270,y:380}]);
  await event('touchEnd',[]);
  await p.waitForTimeout(100);
  assert.ok(Number(await canvas.getAttribute('data-zoom'))>1.5);
  assert.equal(await count(),2);
  await p.locator('.kd-quick [data-command-id="system.save"]').tap();
  await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
  await p.reload();await canvas.waitFor();
  assert.equal(await count(),2);
  for(const [width,value] of [[390,'АСА-123'],[1024,'АСА-456']]){
    await p.setViewportSize({width,height:768});
    if(width===390)await pick('Ещё','drawing.sheet');
    else await p.locator('.kd-ribbon [data-command-id="drawing.sheet"]').first().tap();
    await p.locator('.kd-panel input[name="designation"]').fill(value);
    if(width===390)await btn('К листу').tap();
    else await p.setViewportSize({width:768,height:1024});
    await p.locator('.kd-panel').waitFor({state:'hidden'});
    if(width===1024){
      await pick('Геометрия','draft.line');
      await tap(55,80);await tap(150,80);
      await p.locator('.kd-stop').tap();
      assert.equal(await count(),3);
    }
    await p.locator('.kd-quick [data-command-id="system.save"]').tap();
    await p.locator('.kd-title[data-document-dirty="false"]').waitFor();
    await p.reload();await canvas.waitFor();
    assert.ok((await p.locator('[data-stamp]').textContent()).includes(value));
  }
  await btn('Создать документ в новой вкладке').tap();
  await btn('Создать и открыть').tap();
  await p.getByRole('tab',{selected:true,name:'Новый чертеж 2'}).waitFor();
  assert.match(p.url(),/cad\/fusion\//);
  assert.equal(await count(),0);
  await p.getByRole('tab',{name:'Новый чертеж',exact:true}).tap();
  await p.locator('[data-entity]').first().waitFor();
  assert.equal(await count(),3);
  for(const width of [1024,1366,1920]){
    await p.setViewportSize({width,height:768});
    await p.locator('.kd-ribbon nav').waitFor();
    await p.waitForTimeout(120);
    const box=await canvas.boundingBox();
    for(const name of ['Геометрия','Правка']){
      await group(name);
      await shot(name==='Геометрия'?'curves-'+width:'edits-'+width);
      assert.deepEqual(await canvas.boundingBox(),box);
      await p.keyboard.press('Escape');
    }
    await pick('Геометрия','draft.circleTwo');
    assert.equal(await canvas.getAttribute('data-mode'),'circleTwo');
    assert.deepEqual(await canvas.boundingBox(),box);
    await p.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);
  console.log('Fusion touch drawing PASS');
  await p.setViewportSize({width:320,height:568});
  await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await btn('Компас').tap();
  await p.locator('[data-kind=drawing]').tap();
  await btn('Создать и открыть').tap();
  await canvas.waitFor();
  // A tap scrolls hidden buttons into view automatically. Verify the actual
  // hit targets before tapping, including after scrolling to the last field.
  const exposed=async item=>assert.ok(await item.evaluate(n=>{
    const r=n.getBoundingClientRect();
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&
      n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  for(const [width,height] of [[320,568],[568,320],[390,844]]){
    await p.setViewportSize({width,height});
    const value='АСА.'+width;
    await pick('Размеры','drawing.stamp');
    const d=p.getByRole('dialog',{name:'Основная надпись'});
    const text=d.getByLabel('Текст ячейки');
    await text.tap();
    await text.fill(value);
    await exposed(btn('Применить'));
    await exposed(btn('Отмена'));
    await d.locator('select').last().scrollIntoViewIfNeeded();
    await exposed(btn('Применить'));
    await btn('Применить').tap();
    assert.ok((await p.locator('[data-stamp]').textContent()).includes(value));
    await pick('Размеры','drawing.stamp');
    await text.fill('Отклонено');
    await btn('Отмена').tap();
    assert.ok((await p.locator('[data-stamp]').textContent()).includes(value));
    await pick('Размеры','draft.text');
    if(!await p.locator('.kd-panel').isVisible())await p.locator('.kd-parameters').tap();
    await p.getByLabel('Текст надписи').fill('Опора');
    await exposed(btn('Построить'));
    await exposed(btn('Отмена'));
    await btn('Отмена').tap();
    assert.equal(await count(),0);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  assert.deepEqual(errors,[]);
  console.log('КОМПАС mobile title block and text controls PASS');
} catch(err){await shot('failed');console.log(p.url(),errors,await p.locator('.kd-status').allTextContents());throw err;}
finally{await b.close();}
