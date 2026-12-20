import {steppedPlate} from './preview-prisms.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {tsImport} from '../../vendor/toubkal/node_modules/tsx/dist/esm/api/index.mjs';

const origin=new URL(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/').origin;
const dir=process.env.ASA_PREVIEW_DIR;
if(dir)await mkdir(dir,{recursive:true});
const text=path=>readFile(new URL(path,import.meta.url),'utf8');
const base=JSON.parse(await text('../../spec/integration/m3x/v1/projects.json')).open.response.draft.document;
const {applyFeature}=await tsImport('../../src/application/commands/PartFeatures.ts',import.meta.url);
const prism=structuredClone(base);
prism.metadata.color='#369f62';
assert.ok(applyFeature(prism,{id:'feature.box',payload:{sizeX:65,sizeY:38,sizeZ:12}}).ok);
const part=(...objects)=>({...base,bodies:[{id:'body_result',name:'Основа',visible:true}],
  features:[{id:'feature_base',type:'objects',parameters:{objects},name:'Bodies',inputReferences:[],suppressed:false}]});
const block=(id,x=0,y=0,kind='box',color='#df5a31')=>({id,name:id,color,z:0,
  shape:{kind,width:20,length:20,height:10,x,y,angle:0,cut:false,wall:3}});
const simple=part(block('box',312,-123));
const tube=part(block('tube',0,0,'tube','#049ac5'));
const many=part(...Array.from({length:231},(_,i)=>block('b'+i,(i%21)*22,Math.floor(i/21)*22,'box',i%2?'#639cd6':'#f5c678')));
const labels=many.features[0].parameters.objects;
Object.assign(labels[0],{transparent:true,opacity:.21});
Object.assign(labels[1].shape,{kind:'text',text:'O',outlines:[{
  outline:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],
  holes:[[[-.3,-.3],[-.3,.3],[.3,.3],[.3,-.3]]]
}]});
Object.assign(labels[2].shape,{kind:'imported',source:{format:'obj',
  vertices:[0,0,0,2,0,0,0,2,0,0,0,2],indices:[0,2,1,0,1,3,0,3,2,1,2,3]}});
const bore=block('hole',0,0,'cylinder');
Object.assign(bore.shape,{width:9,length:9,height:15,cut:true});
bore.z=-2;
const boolean=part({id:'union',name:'Body',mode:'union',color:'#c8d3df',children:[block('base'),bore]});
const step=block('source',0,0,'imported','#648c63');
Object.assign(step.shape,{width:30,length:30,height:12,source:{format:'step',text:(await text('./models/spacer.step')).trim()}});
const occ=part(step);
const assembly={...base,kind:'assembly',mates:[],occurrences:[simple,tube].map((part,i)=>({
  id:'o'+i,name:'Part '+i,source:{kind:'part',projectId:'project-'+i,documentId:part.documentId,revision:1},part,
  transform:{translation:i?[20,0,0]:[-324,123,0],rotationQuaternion:[0,0,0,1]},visible:true,fixed:true,suppressed:false,
}))};
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:760,height:520}});
const errors=[],assets=[];
let builds=0;
await page.addInitScript(()=>{
  const send=Worker.prototype.postMessage;
  window.builds=0;
  Worker.prototype.postMessage=function(...args){window.builds++;return send.apply(this,args);};
});
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.url().endsWith('.wasm'))assets.push(r.url());});
await page.route('**/preview-check.html',r=>r.fulfill({contentType:'text/html',
  body:'<style>body{margin:0}main{width:720px;height:480px}</style><main></main><script src="/preview.js"></script>'}));
const main=page.locator('main');
const snap=async name=>{if(dir)await main.screenshot({path:dir+'/'+name+'.png'});};
async function show(name,model,passive=true){
  const elapsed=await page.evaluate(async({model,passive})=>{
    window.view?.dispose();
    const start=performance.now();
    const result=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Preview timeout')),45000);
      window.view=window.mountAsaCadPreview(document.querySelector('main'),model,{passive,snapshot:true,
        ready(){clearTimeout(timeout);resolve(performance.now()-start);},
        unavailable(reason){clearTimeout(timeout);reject(Error('Preview '+reason));}});
    });
    return Math.round(result);
  },{model,passive});
  console.log(name,elapsed,'ms',assets.length,'WASM loads');
  builds=await page.evaluate(()=>window.builds);
  await snap(name);
}
async function pixels(){
  return main.locator('canvas').evaluate(canvas=>{
    const {width:w,height:h}=canvas;
    const ctx=new OffscreenCanvas(w,h).getContext('2d');
    ctx.drawImage(canvas,0,0);
    const data=ctx.getImageData(0,0,w,h).data;
    let ink=0,red=0,blue=0,green=0,left=w,right=w,top=h,bottom=h;
    for(let i=0;i<data.length;i+=4){
      const [r,g,b,a]=[data[i],data[i+1],data[i+2],data[i+3]];
      if(a<120)continue;
      const x=i/4%w,y=Math.floor(i/4/w);
      left=Math.min(left,x);right=Math.min(right,w-1-x);
      top=Math.min(top,y);bottom=Math.min(bottom,h-1-y);
      if(Math.max(r,g,b)<85)ink++;
      if(r>g+40)red++;
      if(b>r+40)blue++;
      if(g>r+30)green++;
    }
    return {ink,red,green,blue,left,right,top,bottom,center:data[4*(w/2+w*h/2)+3]};
  });
}
try{
  await page.goto(origin+'/preview-check.html');
  await show('cold',simple);
  const before=await pixels();
  assert.ok(before.red>100000&&before.ink>800&&before.ink<3400,JSON.stringify(before));
  assert.ok(Math.abs(before.left-before.right)<2&&Math.abs(before.top-before.bottom)<2);
  await page.evaluate(()=>window.view.point(2,-.85));
  const turned=await pixels();
  assert.ok(turned.top>8&&turned.bottom>8&&turned.ink>800);
  await snap('turned');
  await page.evaluate(()=>window.view.point(0,0));
  assert.deepEqual(await pixels(),before);
  await show('batch',many);
  await show('assembly',assembly);
  const colors=await pixels();
  assert.ok(colors.red>15000&&colors.blue>15000);
  const afterAssembly=builds;
  await show('tube',tube);
  assert.equal(builds,afterAssembly,'a component must reuse its unplaced mesh from the assembly');
  const standalone=await pixels();
  assert.ok(Math.abs(standalone.left-standalone.right)<3&&standalone.red===0&&standalone.blue>15000);
  await show('again',simple);
  assert.equal(builds,3,'repeat opens must reuse geometry even after switching documents');
  assert.equal(assets.length,0,'independent bodies and assemblies should not load OCC');
  await show('prism',prism);
  assert.ok((await pixels()).green>30000);
  assert.ok(!assets.some(url=>url.includes('opencascade')));
  await show('stepped-plate',steppedPlate(prism));
  assert.ok((await pixels()).green>30000);
  assert.ok(!assets.some(url=>url.includes('opencascade')),'plate unexpectedly loaded OCC');
  await show('step',occ);
  await show('boolean',boolean,false);
  for(let i=0;i<4;i++)await main.locator('canvas').press('ArrowDown');
  assert.equal((await pixels()).center,0,'cut-through hole disappeared');
  await snap('hole');
  await main.locator('canvas').press('Home');
  await show('step-again',occ);
  assert.equal(assets.filter(url=>url.includes('opencascade')).length,1);
  const warmed=structuredClone(simple);
  warmed.features[0].parameters.objects[0].color='#1ba5d4';
  const count=builds;
  await page.evaluate(async model=>{
    const release=window.mountAsaCadPreview.warm(model);
    await release.done;
    release();
  },warmed);
  await show('warmed',warmed);
  assert.equal(builds,count+1);
  assert.ok((await pixels()).blue>100000);
  await page.evaluate(async model=>{
    const jobs=Array.from({length:7},(_,i)=>window.mountAsaCadPreview.warm({...model,title:'prepare '+i}));
    jobs.forEach(stop=>stop());
    await Promise.all(jobs.map(stop=>stop.done));
  },occ);
  await show('post-cancel',simple,false);
  assert.equal(builds,count+2,'excessive background submissions');
  // Background work from a long shelf must not evict a just-opened STEP.
  await show('remember-step',occ,false);
  const afterStep=builds;
  await page.evaluate(async model=>{
    for(let i=0;i<15;i++){
      const release=window.mountAsaCadPreview.warm({...model,title:'shelf '+i});
      await release.done;
      release();
    }
  },simple);
  await show('retained-step',occ);
  assert.equal(builds,afterStep+15,'thumbnails evicted an opened STEP revision');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
