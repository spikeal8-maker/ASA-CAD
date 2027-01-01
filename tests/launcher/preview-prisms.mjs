import assert from 'node:assert/strict';
import * as T from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {register,tsImport} from '../../vendor/toubkal/node_modules/tsx/dist/esm/api/index.mjs';

const {stackedPrisms}=await tsImport('../../src/browser/PreviewPrisms.ts',import.meta.url);
const {applyFeature}=await tsImport('../../src/application/commands/PartFeatures.ts',import.meta.url);
const base=JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url))).open.response.draft.document;
assert.ok(applyFeature(base,{id:'feature.box',payload:{sizeX:80,sizeY:50,sizeZ:6}}).ok);

export function steppedPlate(part){
  const plate=structuredClone(part);
  for(const [x,y,diameter,h] of [[0,0,30,16],[0,0,22,23],[0,0,10,0],[-24,10,6,0],[24,-10,6,0]]){
    const i=plate.features.length;
    const sketchId='s'+i;
    plate.sketches.push({id:sketchId,name:'circle '+i,support:'XY',constraintIds:[],dimensionIds:[],
      entities:[{id:'c'+i,type:'circle',data:{center:[x,y],diameter}}]});
    plate.features.push({id:'p'+i,inputReferences:[],suppressed:false,name:'prism '+i,
      type:h?'extrude':'cut-extrude',parameters:h?{sketchId,distance:h}:{sketchId,end:'through-all'}});
  }
  return plate;
}

const plate=steppedPlate(base);
const build=p=>stackedPrisms(T,p,s=>s);
const geometry=build(plate);
assert.ok(geometry);
const positions=geometry.getAttribute('position');
let volume=0;
for(let i=0;i<positions.count;i+=3){
  const [a,b,c]=[0,1,2].map(offset=>new T.Vector3().fromBufferAttribute(positions,i+offset));
  volume+=a.dot(b.cross(c))/6;
}
// Signed volume checks winding, full-height holes and hidden internal faces.
const circleArea=64*Math.sin(Math.PI/64);
const expected=80*50*6+circleArea*(225*10+121*7-25*23-2*9*6);
assert.ok(Math.abs(expected-volume)<0.01,JSON.stringify({expected,volume}));
const model=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
for(const [x,y,h] of [[0,0,0],[24,-10,0],[-24,10,0],[7,0,23],[13,0,16],[19,0,6]]){
  const hits=new T.Raycaster(new T.Vector3(x+.15,y+.1,60),new T.Vector3(0,0,-1)).intersectObject(model);
  assert.deepEqual(hits.map(hit=>Math.round(hit.point.z)+0),h?[h,0]:[]);
}
for(const change of [
  p=>p.features[0].suppressed=true,
  p=>p.features[2].parameters.reverse=true,
  p=>p.features[2].parameters.distance=8,
  p=>p.features[3].parameters.end='blind',
  p=>p.sketches[2].entities[0].data.diameter=30,
  p=>p.sketches[4].entities[0].data.center=[12,0],
  p=>p.sketches[4].entities[0].data.center=[37,0],
  p=>p.sketches[4].entities[0].data.center=[0,0],
  p=>p.sketches[4].support='XZ',
]){
  const p=structuredClone(plate);
  change(p);
  assert.equal(build(p),undefined,change.toString());
}
assert.equal(stackedPrisms(T,plate,()=>undefined),undefined);
console.log('Stacked prisms, through holes, silhouettes and exact fallback OK');

// cad-preview-browser imports steppedPlate as a fixture. Only the standalone
// regression needs Node's equivalents of the bundler aliases and WASM URL.
if(import.meta.main){
  const unregister=register();
  let cascade=false;
  const hooks=registerHooks({resolve(id,context,next){
    const file=path=>({url:new URL('../../vendor/toubkal/node_modules/'+path,import.meta.url).href,shortCircuit:true});
    if(id==='three')return file('three/build/three.module.js');
    if(id==='opencascade.js'){cascade=true;return file('opencascade.js/dist/node.js');}
    // Let PlaneGCS load its own binary from disk.
    if(id.endsWith('/planegcs.wasm'))return {url:'data:text/javascript,export default undefined;',shortCircuit:true};
    return next(id,context);
  }});
  try{
    const {displayDirect}=await import('../../src/browser/PreviewDirect.ts');
    function prism(parameters={},support='XY'){
      const doc=structuredClone(base);
      Object.assign(doc.features[0].parameters,{distance:10},parameters);
      doc.sketches[0].support=support;
      return doc;
    }
    function bounds(meshes){
      assert.equal(meshes?.length,1);
      const box=new T.Box3().setFromArray(meshes[0].positions);
      return [...box.min.toArray(),...box.max.toArray()].map(v=>Math.round(v*1e4)/1e4+0);
    }
    for(const [parameters,lo,hi] of [[{},0,10],[{reverse:true},-10,0],[{symmetric:true},-5,5],[{start:3},3,13]]){
      assert.deepEqual(bounds(await displayDirect(prism(parameters))),[-40,-25,lo,40,25,hi]);
    }
    assert.deepEqual(bounds(await displayDirect(prism({},'XZ'))),[-40,-10,-25,40,0,25]);
    assert.deepEqual(bounds(await displayDirect(prism({},'YZ'))),[0,-40,-25,10,40,25]);
    assert.equal(cascade,false,'simple prisms must not load OpenCascade');
    for(const change of [
      p=>p.features[0].suppressed=true,
      p=>p.bodies.push({...p.bodies[0],id:'other'}),
      p=>p.features[0].inputReferences.push('face'),
      p=>p.features[0].parameters.futureLimit=5,
      p=>p.features[0].parameters.backDistance=0,
    ]){
      const part=prism();
      change(part);
      assert.equal(await displayDirect(part),undefined,change.toString());
    }
    const limited=prism();
    const datum=applyFeature(limited,{id:'feature.construction',payload:{op:'create',
      tool:'plane',name:'Крышка',values:['0 0 15; -0.2 0 1','0']}});
    assert.ok(datum.ok);
    for(const [limits,expected] of [
      [{backDistance:5},[-40,-25,-5,40,25,10]],
      [{slopeU:1},[-40,-25,0,50,25,10]],
      [{slopeV:-.5},[-40,-30,0,40,25,10]],
      [{endPlane:datum.createdIds[0]},[-40,-25,0,40,25,23]],
    ]){
      const part=structuredClone(limited);
      Object.assign(part.features[0].parameters,limits);
      assert.equal(await displayDirect(part),undefined,JSON.stringify(limits));
      const {displayExact}=await import('../../src/browser/PreviewBrep.ts');
      assert.deepEqual(bounds(await displayExact(part)),expected);
    }
    console.log('Single prisms: direct bounds, second side, U/V slopes and plane stop via OpenCascade OK');
  }finally{hooks.deregister();await unregister();}
}
