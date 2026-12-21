import assert from 'node:assert/strict';
import {tsImport} from '../../vendor/toubkal/node_modules/tsx/dist/esm/api/index.mjs';
import {RoundedBoxGeometry} from '../../vendor/toubkal/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {BoxGeometry,ExtrudeGeometry,Shape,Vector3} from '../../vendor/toubkal/node_modules/three/build/three.module.js';

const load=path=>tsImport('../../src/'+path+'.ts',import.meta.url);
const {previewBoolean}=await load('browser/PreviewBoolean');
const {visibleObjects}=await load('contracts/partColor');
const {shells}=await load('contracts/importedBody');

const box=(id,x=0,y=0,z=0,width=10,length=10,height=10,cut=false)=>({
  id,name:id,z,color:'#167bbd',shape:{kind:'box',width,length,height,x,y,cut,wall:1,angle:0}
});
const union=(...children)=>({id:'result',name:'result',mode:'union',color:'#27ab51',children});
const budget=()=>({tests:4000000,fragments:32000});
function source(geometry){
  const {array}=geometry.getAttribute('position');
  const vertices=[],indices=[],ids=new Map();
  for(const i of geometry.index?.array??Array.from({length:array.length/3},(_,i)=>i)){
    const p=[array[3*i],array[3*i+1],array[3*i+2]];
    const key=p.map(n=>Math.round(n*1e6)).join(',');
    if(!ids.has(key)){ids.set(key,ids.size);vertices.push(...p);}
    indices.push(ids.get(key));
  }
  return {format:'obj',vertices,indices};
}
function preview(node){
  const result=previewBoolean(node,budget());
  assert.ok(result,'unexpected fallback');
  assert.equal(result.meshId,node.id);
  return result;
}
function volume(mesh,expected){
  let volume=0;
  const {positions:p,indices:t}=mesh;
  const point=i=>new Vector3().fromArray(p,3*t[i]);
  for(let j=0;j<t.length;j+=3)volume+=point(j).dot(point(j+1).cross(point(j+2)))/6;
  assert.ok(Math.abs(volume-expected)<.0001,'expected '+expected+', got '+volume);
}

const first=box('first'),second=box('second',5);
const filleted=box('filleted',16);
// At half the side length one step leaves an octahedron.
volume(preview(union(first,{...filleted,shape:{...filleted.shape,radius:5,steps:1}})),1000+4*125/3);
const cutter=box('tangent',1009,0,-2,2000,2000,24,true);
Object.assign(cutter.shape,{kind:'cylinder',angle:3,bevel:1,sides:64});
assert.ok(!previewBoolean(union(box('edge',0,0,0,20,20,20),cutter),budget()),
  'use exact geometry for a shallow cut with a round bevelled cylinder');
volume(preview(union(first,second)),1500);
volume(preview({...union(first,second),mode:'common'}),500);
volume(preview(union(first,box('flush',10))),2000);
volume(preview(union(first,box('same'))),1000);
const pocket=box('pocket',0,0,6,2,4,6,true);
volume(preview(union(first,pocket)),968);
volume(preview(union(first,pocket,box('bore',3,0,-1,1,1,12,true))),958);

const profile=new Shape();
profile.moveTo(0,0);profile.lineTo(4,0);profile.lineTo(4,2);
profile.lineTo(2,2);profile.lineTo(2,4);profile.lineTo(0,4);profile.closePath();
const notch=box('notch',0,0,-1,4,4,12,true);
const concave=source(new ExtrudeGeometry(profile,{depth:12,bevelEnabled:false}));
assert.equal(shells(concave).length,1);
Object.assign(notch.shape,{kind:'imported',source:concave,angle:13});
volume(preview(union(first,notch)),880);

const tool=box('tool',0,0,-1,2,2,12,true);
tool.hidden=true;
Object.assign(tool.shape,{kind:'imported',source:source(new BoxGeometry())});
const group=union(first,tool);
group.transparent=true;group.opacity=.4;
const mesh=preview(group);
volume(mesh,960);
assert.deepEqual(visibleObjects([group]).get(mesh.meshId),
  {name:'result',color:'#27ab51',transparent:true,opacity:.4});

let perimeter=0;
for(let i=0;i<mesh.edges.length;i+=6){
  const edge=new Vector3().fromArray(mesh.edges,i).sub(new Vector3().fromArray(mesh.edges,i+3));
  assert.equal(edge.toArray().filter(c=>Math.abs(c)>1e-6).length,1,'triangle diagonal');
  perimeter+=edge.length();
}
assert.equal(perimeter,176,'missing side or bore crease');
const rotated=structuredClone(group);
rotated.children[1].shape.angle=33;
volume(preview(rotated),960);
const mirrored=structuredClone(rotated);
mirrored.children[1].shape.flip=true;
volume(preview(mirrored),960);

const rounded=box('rounded',0,0,0,5,6,10,true);
const facets=source(new RoundedBoxGeometry(5,6,10,12,.85));
assert.equal(facets.indices.length,7500*3);
const [{volume:removed}]=shells(facets);
Object.assign(rounded.shape,{kind:'imported',source:facets});
const start=performance.now();
volume(preview(union(first,rounded)),1000-removed);
const elapsed=Math.round(performance.now()-start);

const invalid=box('unsupported');
invalid.shape.kind='sphere';
assert.equal(previewBoolean(union(first,invalid),budget()),undefined);
assert.equal(previewBoolean(group,{tests:0,fragments:0}),undefined);
console.log('Boolean preview PASS: volume, cuts, colours, edges, fallback, 7500 triangles in',elapsed,'ms');

if(process.env.ASA_CAD_SHELL_URL){
  const {readFile}=await import('node:fs/promises');
  const {chromium}=await import('../../vendor/toubkal/node_modules/playwright-core/index.mjs');
  const origin=new URL(process.env.ASA_CAD_SHELL_URL).origin;
  const fixture=new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url);
  const doc=JSON.parse(await readFile(fixture)).open.response.draft.document;
  doc.features=[{id:'feature_base',type:'objects',name:'Solids',parameters:{objects:[rotated]},
    inputReferences:[],suppressed:false}];
  doc.bodies=[{id:'body_result',name:'Body',visible:true}];
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({serviceWorkers:'block'});
    let wasm=0;
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin||url.pathname.startsWith('/api/'))return route.abort();
      if(url.pathname.endsWith('.wasm'))wasm++;
      if(url.pathname==='/boolean.html')return route.fulfill({contentType:'text/html',
        body:'<main style="width:640px;height:480px"></main><script src="/preview.js"></script>'});
      return route.continue();
    });
    await page.goto(origin+'/boolean.html');
    const result=await page.evaluate(async model=>{
      const start=performance.now();
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Preview timeout')),20000);
        window.view=window.mountAsaCadPreview(document.querySelector('main'),model,{
          passive:true,snapshot:true,ready(){clearTimeout(timer);resolve();},unavailable:reject
        });
      });
      const elapsed=Math.round(performance.now()-start);
      const canvas=document.querySelector('main canvas');
      const flat=document.createElement('canvas');
      const w=flat.width=canvas.width,h=flat.height=canvas.height;
      const ctx=flat.getContext('2d');
      function inspect(){
        ctx.clearRect(0,0,w,h);ctx.drawImage(canvas,0,0);
        const pixels=ctx.getImageData(0,0,w,h).data;
        let green=0;
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+1]>pixels[i]+30)green++;
        return {green,center:pixels[4*(w/2+h*w/2)+3]};
      }
      const side=inspect();
      window.view.point(.6,-1.56);
      const top=inspect();
      window.view.point(0,0);
      return {elapsed,side,top,back:inspect()};
    },doc);
    assert.equal(wasm,0,'faceted Booleans should not load a modelling kernel');
    assert.ok(result.side.green>20000&&result.top.green>15000,'group colour lost');
    assert.ok(result.side.center>0);
    assert.equal(result.top.center,0,'hole must be open after rotation');
    assert.deepEqual(result.side,result.back);
    console.log('Boolean preview browser PASS: rotation, hole, colour, zero WASM, cold',result.elapsed,'ms');
  }finally{await browser.close();}
}
