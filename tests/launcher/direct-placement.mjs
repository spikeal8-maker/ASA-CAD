import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Use only the surface and actual mouse/touch events, including cold-start drops. */
export async function checkDirect({page,phone,canvas,ready,click,btn,field}){
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const wasm=/opencascade.*\.wasm/;
  const hold=async request=>{await pending;await request.continue();};
  await page.route(wasm,hold);
  await page.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await click('Создать проект — ASA 3D');
  await field('Название проекта').fill('Перенос и выбор');
  await click('Создать и открыть');
  await canvas.waitFor();
  const touch=phone?await page.context().newCDPSession(page):null;
  const surface=await canvas.boundingBox();
  const point=(u,v)=>({x:surface.x+surface.width*u,y:surface.y+surface.height*v});
  const tap=({x,y})=>phone?page.touchscreen.tap(x,y):page.mouse.click(x,y);
  // The bright workplane and two red faces meet at exactly one dark front
  // edge per centre column. Check the actual pixels while WASM is held.
  async function boxEdge(phase){
    const {x,y}=point(.39,.54), u=Math.min(surface.width,surface.height);
    const clip={x:x-.014*u,y:y-.11*u,width:.028*u,height:.17*u};
    const image=(await page.screenshot({clip})).toString('base64');
    const seen=await page.evaluate(async bytes=>{
      const img=new Image();img.src='data:image/png;base64,'+bytes;await img.decode();
      const target=document.createElement('canvas');
      const w=target.width=img.width,h=target.height=img.height;
      const ctx=target.getContext('2d');ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,w,h).data;
      let clean=0;
      for(let x=0;x<w;x++){
        let runs=0,dark=false;
        const red=i=>data[i]>145&&data[i+1]<110&&data[i+2]<110;
        for(let y=4;y<h-4;y++){
          const i=4*(w*y+x);
          const line=data[i]<145&&data[i+1]<115&&data[i+2]<115;
          if(line&&!dark&&red(i-16*w)&&red(i+16*w))runs++;
          dark=line;
        }
        if(runs===1)clean++;
      }
      return clean/w;
    },image);
    assert.ok(seen>.5,'Missing or doubled visible cube edge '+phase+' ('+seen+')');
  }
  async function drag(start,end,box=false){
    if(touch){
      const fire=(type,p)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
      await fire('touchStart',start);
      await fire('touchMove',{x:(start.x+end.x)/2,y:(start.y+end.y)/2});
      await fire('touchMove',end);
      if(box)await boxEdge('during touch drag');
      await fire('touchEnd');
    }else{
      await page.mouse.move(start.x,start.y);
      await page.mouse.down();
      await page.mouse.move(end.x,end.y,{steps:6});
      if(box)await boxEdge('during mouse drag');
      await page.mouse.up();
    }
  }
  async function drop(name,end){
    const card=btn(name);
    await card.scrollIntoViewIfNeeded();
    const b=await card.boundingBox();
    await drag({x:b.x+b.width/2,y:b.y+b.height/2},end,name==='Брусок');
  }
  async function expect(n,selected){
    await page.locator('[data-objects="'+n+'"][data-selected="'+selected+'"]').waitFor({timeout:45000});
    await ready();
    assert.equal(await page.locator('.a3-inspector').count(),0);
    assert.equal(await btn('Брусок').isVisible(),true);
    const area=await canvas.boundingBox();
    assert.equal(area.height,surface.height);
    assert.equal(area.width,surface.width);
  }
  try{
    await drop('Брусок',point(.39,.54));
    await boxEdge('before kernel load');
    await drop('Цилиндр',point(.618,.54));
  }finally{
    release();
  }
  await expect(2,1);
  await page.unroute(wasm,hold);
  await tap(point(.5,.62));
  await expect(2,0);
  await boxEdge('after rebuild');
  await click('Отменить');
  await expect(1,0);
  await click('Повторить');
  await expect(2,0);
  await tap(point(.39,.53));
  await expect(2,1);
  await click('Показать всё');
  await click('Изменить X');
  await click('Ширина X на поле');
  await field('Изменить X · значение').fill('36');
  // Fit centers the pair. Mirror the projected box center to find the cylinder at any aspect ratio.
  const outline=await page.locator('.a3-frame polyline').first().boundingBox();
  await tap(point(1-(outline.x+outline.width/2-surface.x)/surface.width,.49));
  await expect(2,1);
  assert.equal(await field('Название фигуры').inputValue(),'Цилиндр 2','Selection card intercepted a pick on the fitted pair');
  assert.equal(await field('Изменить X · значение').count(),0,'A stale dimension followed selection');
  await click('Изометрия');
  await click('Шар');
  await tap(point(.5,.42));
  await expect(3,1);
  await tap(point(.5,.62));
  await tap(point(.39,.53));
  await expect(3,1);
  await click('Показать всё');
  await btn('Изменить X').waitFor();
  await click('Изменить X');
  await click('Ширина X на поле');
  await field('Изменить X · значение').fill('35');
  await field('Изменить X · значение').press('Enter');
  await expect(3,1);
  await click('Изометрия');
  await tap(point(.5,.63));
  if(phone)await click('Выбор нескольких');
  await drag(point(.27,.31),point(.73,.65));
  await expect(3,3);
  await tap(point(.18,.58));
  await expect(3,0);
  await click('Сохранить');
  await page.locator('[data-document-dirty="false"]').waitFor();
  await page.reload();
  await expect(3,0);
  const download=page.waitForEvent('download');
  await click('Скачать деталь');
  const doc=JSON.parse(await readFile(await (await download).path(),'utf8'));
  const items=doc.features[0].parameters.objects.map(item=>item.shape);
  assert.equal(items.length,3);
  const box=items.find(s=>s.kind==='box');
  assert.equal(box.width,35);
  assert.equal(box.length,20);
  assert.equal(box.height,20);
  assert.equal(items.find(s=>s.kind==='cylinder').width,24);
  assert.ok(box.x<0&&items.find(s=>s.kind==='cylinder').x>0);
  assert.ok(items.find(s=>s.kind==='sphere').y>0);
  await touch?.detach();
  console.log('PASS ASA 3D surface '+(phone?'touch':'desktop'));
}
