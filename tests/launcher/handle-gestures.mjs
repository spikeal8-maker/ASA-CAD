import {checkGuides} from './dimension-guides.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Compare the in-drag values, committed dimensions and saved kernel inputs. */
export async function checkGrips({page,phone,canvas,ready,click,btn,field}){
  if(phone)await page.setViewportSize({width:390,height:844});
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Изменение размеров на поле');
  await click('Создать и открыть');
  await canvas.waitFor();
  const catalog=page.locator('.a3-editor>aside');
  const touch=phone?await page.context().newCDPSession(page):null;
  const dimensions=async()=> (await page.locator('.a3-frame [data-measure]').allTextContents())
    .map(v=>Number(v.replace(',','.')));
  async function drag(control,dx,dy,inspect){
    const r=await control.boundingBox();
    assert.ok(r);
    const x=r.x+r.width/2,y=r.y+r.height/2;
    const send=(type,p)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
    if(touch)await send('touchStart',{x,y});
    else{await page.mouse.move(x,y);await page.mouse.down();}
    for(let i=1;i<=5;i++){
      const a=x+dx*i/5,b=y+dy*i/5;
      if(touch)await send('touchMove',{x:a,y:b});
      else await page.mouse.move(a,b);
    }
    // Touch moves may be coalesced until the next paint. Read the last preview, with the finger still down.
    if(inspect){
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await inspect();
    }
    if(touch)await send('touchEnd');
    else await page.mouse.up();
    await ready();
  }
  if(!phone){
    const edge=page.getByRole('separator',{name:'Ширина каталога'});
    assert.equal((await catalog.boundingBox()).width,276);
    await drag(edge,-25,0);
    assert.equal((await catalog.boundingBox()).width,301);
    await edge.dblclick({position:{x:6,y:12}});
    assert.equal((await catalog.boundingBox()).width,276);
  }
  await click('Брусок');
  const area=await canvas.boundingBox();
  const x=area.x+area.width/2,y=area.y+area.height/2;
  if(phone)await page.touchscreen.tap(x,y);
  else await page.mouse.click(x,y);
  await page.locator('[data-objects="1"][data-selected="1"]').waitFor();
  await ready();
  await click('Показать всё');
  await btn('Угол справа спереди').waitFor();
  const expected=[20,20,20];
  async function resize(label,axis,dx,dy){
    await drag(btn(label),dx,dy,async()=>{
      await page.waitForFunction(({axis,n})=>Number(document.querySelector('[data-measure="'+axis+'"]')?.textContent)>n,
        {axis,n:expected[axis]});
      const live=await dimensions();
      if(axis===0)await checkGuides(page);
      expected[axis]=live[axis];
      assert.deepEqual(live,expected);
    });
    await btn('Изменить X').waitFor();
    assert.deepEqual(await dimensions(),expected);
  }
  await resize('Угол справа спереди',0,phone?26:54,0);
  await resize('Изменить Y',1,0,-19);
  await resize('Изменить высоту',2,0,-18);
  for(const corner of ['слева спереди','слева сзади','справа сзади','справа спереди']){
    await click('Угол '+corner);
    await checkGuides(page);
  }
  assert.equal(await btn('Длина Y на поле').isVisible(),true);
  assert.equal(await btn('Высота Z на поле').isVisible(),false);
  await click('Изменить X');
  assert.equal(await btn('Длина Y на поле').isVisible(),false);
  await click('Ширина X на поле');
  await field('Изменить X · значение').fill('29,5');
  await field('Изменить X · значение').press('Enter');
  await ready();
  expected[0]=29.5;
  assert.deepEqual(await dimensions(),expected);
  if(!phone){
    assert.ok(await field('Ширина в свойствах').isVisible());
    for(const [i,handle,measure] of [[0,'Изменить X слева','Ширина X'],[1,'Изменить Y спереди','Длина Y']]){
      await btn(handle).press('Enter');
      await btn(measure+' на поле').press('Enter');
      const input=field('Изменить '+'XY'[i]+' · значение');
      expected[i]=34+i;
      await input.fill(String(expected[i]));
      await input.press('Enter');
      await ready();
      assert.deepEqual(await dimensions(),expected);
      assert.equal(await field('Ширина в свойствах').isVisible(),true);
    }
    await click('Свернуть параметры');
  }
  const footprint=()=>page.locator('.a3-frame polyline').first().evaluate(el=>
    [...el.points].flatMap(p=>[p.x,p.y]));
  for(const [axis,dx,dy] of [['Z',68,-34],['X',25,-43],['Y',-30,42]]){
    const start=await footprint();
    let preview,previewSize;
    await drag(btn('Вращать '+axis),dx,dy,async()=>{
      await page.locator('.a3-dial').waitFor();
      await page.waitForFunction(()=>/^[−-]?[1-9]/.test(document.querySelector('.a3-degrees')?.textContent??''));
      preview=await footprint();
      previewSize=await dimensions();
      assert.ok(preview.some((v,i)=>Math.abs(v-start[i])>.1),'Selection did not follow the turn');
    });
    await page.locator('.a3-dial').waitFor({state:'hidden'});
    await btn('Изменить X').waitFor();
    assert.deepEqual(await dimensions(),previewSize);
    const after=await footprint();
    assert.ok(preview.every((v,i)=>Math.abs(v-after[i])<1),'Footprint jumped after releasing '+axis);
  }
  const bounds=await dimensions();
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await ready();
  const next=page.waitForEvent('download');
  await click('Скачать деталь');
  const doc=JSON.parse(await readFile(await (await next).path(),'utf8'));
  const p=doc.features[0].parameters.objects[0].shape;
  assert.deepEqual([p.width,p.length,p.height],expected);
  assert.ok(Math.abs(p.angle)>0&&Math.abs(p.basis[2][0])>.001&&Math.abs(p.basis[2][1])>.001);
  const rad=p.angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  const [u,v,w]=p.basis;
  const projected=w.map((n,i)=>Math.abs(c*u[i]+s*v[i])*p.width+Math.abs(c*v[i]-s*u[i])*p.length+Math.abs(n)*p.height);
  assert.deepEqual(bounds,projected.map(n=>+n.toFixed(2)));
  await touch?.detach();
  console.log('PASS manual resize and rotation '+(phone?'touch':'desktop'));
}
