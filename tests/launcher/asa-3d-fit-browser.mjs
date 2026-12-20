import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {PerspectiveCamera,Vector3} from '../../vendor/toubkal/node_modules/three/build/three.module.js';

const origin=new URL(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/').origin;
const {draft,project}=JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url))).open.response;
const api='/api/projects/'+project.id;
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
page.setDefaultTimeout(30000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin)return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(url.pathname==='/api/class-join/me')return route.fulfill({json:{authenticated:true,student:{seatId:'test'}}});
  if(url.pathname===api&&req.method()==='GET')return route.fulfill({json:{draft,project}});
  if(url.pathname===api+'/draft'&&req.method()==='PUT'){
    draft.document=req.postDataJSON().document;draft.revision++;
    return route.fulfill({json:{draft}});
  }
  if(url.pathname===api+'/snapshot'&&req.method()==='PUT')return route.fulfill({json:{}});
  return route.abort();
});
const host=page.getByTestId('cad-viewport');
const pose=()=>host.evaluate(({dataset:d})=>[d.cameraPosition,d.cameraTarget,d.cameraUp].map(v=>v.split(',').map(Number)));
const click=name=>page.getByRole('button',{name,exact:true}).click();
const open=async (...objects)=>{
  if(objects.length){
    draft.document.features=[{type:'objects',name:'Фигуры',id:'feature_base',parameters:{objects},
      inputReferences:[],suppressed:false}];
    draft.document.bodies=[{id:'body_result',name:'Основа',visible:true}];
  }
  await page.goto(origin+'/cad/projects/'+project.id+'?editor=vassalite');
  await page.locator('.a3-editor[data-objects="'+objects.length+'"][data-recompute-status=clean]').waitFor();
  await page.locator((objects.length?'[data-scene-revision^=occ-]':'[data-scene-revision=reference]')+' canvas.cad-viewport-canvas').waitFor();
  return pose();
};
function box(x,y,z,width,length,height){
  return {id:'body',name:'Брусок',color:'#df5a31',z,shape:{kind:'box',x,y,width,length,height,angle:0,wall:2,cut:false}};
}
async function checkFit({shape:{x,y,width,length,height},z}){
  const [p,t,u]=await pose(),bounds=await host.boundingBox();
  const camera=new PerspectiveCamera(45,bounds.width/bounds.height,.01,1e6);
  camera.position.fromArray(p);camera.up.fromArray(u);camera.lookAt(...t);camera.updateMatrixWorld();
  let limit=0;
  for(const a of [-.5,.5])for(const b of [-.5,.5])for(const c of [0,1]){
    const v=new Vector3(x+a*width,y+b*length,z+c*height).project(camera);
    assert.ok(Math.abs(v.z)<1,'corner is clipped');
    limit=Math.max(limit,Math.abs(v.x),Math.abs(v.y));
  }
  assert.ok(limit>.8&&limit<.9,'unexpected coverage '+limit);
}
try{
  const sheet=await open();
  assert.deepEqual(await open(box(0,0,0,20,20,10)),sheet,'small solids should retain the default mat');
  const offset=box(530,-320,120,20,30,10);
  await open(offset,{...box(-9000,0,0,20,20,10),hidden:true,id:'hidden'});
  await checkFit(offset);
  const large=box(-120,-321,170,488,521,156);
  const initial=await open(large);
  await checkFit(large);
  await click('Список объектов');
  await click('Выбрать · Брусок');
  await click('Координаты и размеры');
  const field=page.getByLabel('Ширина X',{exact:true});
  await field.fill('360');
  const revision=await host.getAttribute('data-scene-revision');
  await click('Применить');
  await field.waitFor({state:'detached'});
  await page.locator('[data-scene-revision^=occ-]:not([data-scene-revision="'+revision+'"]) canvas').waitFor();
  assert.deepEqual(await pose(),initial,'a dimension edit must retain the opening view');
  await click('Приблизить');
  const zoomed=await pose();
  assert.notDeepEqual(zoomed,initial);
  const changed=await host.getAttribute('data-scene-revision');
  await click('Отменить');
  await page.locator('[data-scene-revision^=occ-]:not([data-scene-revision="'+changed+'"]) canvas').waitFor();
  assert.deepEqual(await pose(),zoomed,'undo must retain manual zoom');
  await click('Изометрия');
  assert.deepEqual(await pose(),initial);
  assert.deepEqual(errors,[]);
  console.log('ASA 3D camera PASS: small, shifted, hidden, large, edit, zoom, undo, home');
}finally{await browser.close();}
