import assert from 'node:assert/strict';
import * as T from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import {readFile} from 'node:fs/promises';
import {tsImport} from '../../vendor/toubkal/node_modules/tsx/dist/esm/api/index.mjs';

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
