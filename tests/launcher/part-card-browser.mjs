import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin=new URL(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/').origin;
const fixture=JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url)));
const {draft,project}=fixture.open.response;
const empty=structuredClone(draft.document);
draft.document.metadata.color='#009fd7'; // The per-object colour takes precedence.
const api='/api/projects/'+project.id;
const body=(id,x,cut=false,hidden=false)=>({id,name:id,color:'#df5a31',z:7,hidden,
  shape:{kind:'box',x,y:-128,width:62,length:37,height:14,angle:8,wall:2,cut}});
const objects=[body('Подставка',235),body('Скрытый',-875,false,true),body('Вырез',1500,true)];
draft.document.features=[{type:'objects',name:'Фигуры',id:'feature_base',parameters:{objects},
  inputReferences:[],suppressed:false}];
draft.document.bodies=[{id:'body_result',name:'Основа',visible:true}];
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(20000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/class-join/me')return route.fulfill({json:{authenticated:true,student:{seatId:'test',displayName:'Ученик'}}});
  if(url===api&&req.method()==='GET')return route.fulfill({json:{draft,project}});
  if(url===api+'/draft'&&req.method()==='PUT'){
    const data=req.postDataJSON();
    assert.equal(data.baseRevision,draft.revision);
    draft.document=data.document;
    draft.revision++;
    return route.fulfill({json:{draft}});
  }
  if(url===api+'/snapshot'&&req.method()==='PUT')return route.fulfill({json:{}});
  errors.push(url);
  return route.abort();
});
const button=name=>page.getByRole('button',{name,exact:true});
const canvas=page.locator('.cad-viewport-canvas');
const pose=()=>page.getByTestId('cad-viewport').evaluate(el=>{
  const {cameraPosition,cameraTarget,cameraUp,viewChangeCount}=el.dataset;
  return [cameraPosition,cameraTarget,cameraUp,viewChangeCount];
});
const card=async (name,painted=false)=>{
  await canvas.focus();
  const before=await pose();
  assert.ok(before.every(Boolean),'working camera not ready');
  // Exclude HTML toolbars and the transient "Saved" toast from the GPU comparison.
  const snapshot=()=>canvas.screenshot({style:'.cad-app *{visibility:hidden!important}.cad-app .cad-viewport-canvas{visibility:visible!important}'});
  const pixels=await snapshot();
  const [request]=await Promise.all([page.waitForRequest(r=>r.url().endsWith('/snapshot')),page.keyboard.press('Control+s')]);
  const {sourceRevision,imageDataUrl}=request.postDataJSON();
  assert.equal(sourceRevision,draft.revision);
  assert.deepEqual(await pose(),before,'saving changed the working camera');
  assert.ok(pixels.equals(await snapshot()),'saving changed the working canvas');
  if(process.env.ASA_EXCHANGE_DIR)
    await writeFile(process.env.ASA_EXCHANGE_DIR+'/card-'+name+'.webp',Buffer.from(imageDataUrl.split(',')[1],'base64'));
  const data=await page.evaluate(async url=>{
    const image=new Image();
    image.src=url;
    await image.decode();
    const {width,height}=image;
    const ctx=new OffscreenCanvas(width,height).getContext('2d');
    ctx.drawImage(image,0,0);
    const rgba=ctx.getImageData(0,0,width,height).data;
    let left=width,top=height,right=0,bottom=0,red=0,blue=0;
    for(let i=0;i<rgba.length;i+=4){
      const x=i/4%width,y=Math.floor(i/4/width);
      const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
      if(Math.min(r,g,b)>225)continue;
      if(r>g+40)red++;
      if(b>r+40)blue++;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    return {width,height,left,top,right:width-1-right,bottom:height-1-bottom,red,blue};
  },imageDataUrl);
  console.log(name,data);
  const {width,height,left,top,right,bottom,red,blue}=data;
  assert.deepEqual([width,height],[420,280]);
  assert.ok(Math.min(left,right,top,bottom)>=12,'geometry or grid touches edge');
  assert.ok(Math.abs(left-right)<=4&&Math.abs(top-bottom)<=4,'card is off-centre');
  assert.ok(painted?blue>18000&&red<20:red>18000&&blue<20,'incorrect colour, zoom, tool, grid or selection');
  return imageDataUrl;
};
try{
  await page.goto(origin+'/cad/projects/'+project.id+'?editor=vassalite');
  await page.locator('.a3-editor[data-objects="3"][data-recompute-status="clean"]').waitFor();
  await canvas.waitFor();
  await button('Список объектов').click();
  await button('Выбрать · Подставка').click();
  await button('Свернуть объекты').click();
  await button('Сверху').click();
  await button('Приблизить').click();
  await page.mouse.move(0,0);
  const selected=await card('selection');
  assert.equal(await button('Выбрать · Подставка').count(),0,'the collapsed panel must stay closed');
  await button('Показать сетку').click();
  await button('Отдалить').click();
  assert.equal(await card('vassalite'),selected,'grid and view changes must not affect cards');
  for(const mode of ['fusion','kompas']){
    await page.locator('.part-editor-select').selectOption(mode);
    await page.locator('.asa-editor-root[data-mode="'+mode+'"] .cad-viewport-canvas').waitFor();
    await card(mode);
  }
  draft.document=empty;
  draft.revision++;
  await page.goto(origin+'/cad/projects/'+project.id+'?editor=vassalite');
  await canvas.waitFor();
  for(const name of ['Деталь','Брусок','Добавить','Цвет тела','#009fd7'])await button(name).click();
  const chosen=hex=>page.locator('.a3-colors button[aria-label="'+hex+'"][aria-pressed=true]').waitFor();
  await chosen('#009fd7');
  await button('Отменить').click();
  await chosen('#e91d2d');
  await button('Повторить').click();
  await chosen('#009fd7');
  await page.locator('.a3-editor[data-recompute-status="clean"]').waitFor();
  await card('painted',true);
  assert.equal(draft.document.metadata.color,'#009fd7');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  await button('Цвет тела').click();
  await chosen('#009fd7');
  for(const mode of ['fusion','kompas']){
    await page.locator('.part-editor-select').selectOption(mode);
    await page.locator('.asa-editor-root[data-mode="'+mode+'"] .cad-viewport-canvas').waitFor();
    await card('painted-'+mode,true);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS three clean part cards, no visible camera or canvas changes');
}catch(err){
  console.error(errors,(await page.locator('body').innerText()).slice(-450));
  throw err;
}finally{await browser.close();}
