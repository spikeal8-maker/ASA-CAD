import * as T from 'three';
import {analyzeSketchProfile} from '../application/SketchProfile';
import type {CadPartDocument} from '../contracts/document';
import {objectsOf,type Block,type Item} from '../contracts/objects';
import {originPlaneFrame} from '../contracts/sketchWorkplane';
import {orientation} from '../contracts/spatial';
import {previewShape} from '../web/vassalite/PrimitiveGeometry';
import {BrowserSketchSolverAdapter} from './BrowserSketchSolverAdapter';
import {stackedPrisms} from './PreviewPrisms';
import {previewBoolean} from './PreviewBoolean';
import type {PreviewGeometry} from './PreviewWorker';

function buffers(meshId:string,geometry:T.BufferGeometry,frame:T.Matrix4):PreviewGeometry{
  // Discard facet diagonals before translation; distant world coordinates
  // should not affect the edge weld tolerance or manufacture false creases.
  const lines=new T.EdgesGeometry(geometry,25);
  geometry.applyMatrix4(frame);
  lines.applyMatrix4(frame);
  const positions=geometry.getAttribute('position').array as Float32Array;
  const normals=geometry.getAttribute('normal').array as Float32Array;
  const indices=geometry.index?Uint32Array.from(geometry.index.array):Uint32Array.from({length:positions.length/3},(_,i)=>i);
  const edges=lines.getAttribute('position').array as Float32Array;
  geometry.dispose();lines.dispose();
  return {meshId,positions,normals,indices,edges};
}

function blockGeometry({id,shape:p,z}:Block){
  const [u,v,w]=orientation(p).map(axis=>new T.Vector3(...axis));
  const frame=new T.Matrix4().makeBasis(u,v,w).setPosition(p.x,p.y,z);
  const local=p.kind==='box'&&!p.radius&&!p.deform
    ? new T.BoxGeometry(p.width,p.length,p.height).translate(0,0,p.height/2)
    : previewShape(T,{...p,angle:0});
  return buffers(id,local,frame);
}

// Visibility only applies to the final solid. An internal hidden operand or
// negative tool still participates in the Boolean operation.
function collect(nodes:Item[],blocks:Item[]):boolean{
  for(const item of nodes){
    if(item.hidden||item.shape?.cut)continue;
    if(item.children){
      if(item.mode!=='group')blocks.push(item);
      else if(!collect(item.children,blocks))return false;
    }else{
      const p=item.shape;
      if(p.source?.format==='step'||p.wrapRadius||p.kind==='pointStar')return false;
      blocks.push(item);
    }
  }
  return true;
}

// This mesh is a straight prism of constant depth. Any other extent, axis
// or future generator option must be evaluated by the same OCC path as edits.
const straightParameters=new Set(['sketchId','distance','start','reverse','symmetric','requireGrowth']);

async function singlePrism(part:CadPartDocument){
  const feature=part.features[0],p=feature.parameters;
  if(feature.suppressed||feature.inputReferences.length||part.bodies.length!==1||
    Object.keys(p).some(key=>!straightParameters.has(key)))return;
  const depth=p.distance;
  if(typeof depth!=='number'||!Number.isFinite(depth)||depth<=0)return;
  const start=p.start??(p.symmetric?-depth/2:p.reverse?-depth:0);
  if(typeof start!=='number'||!Number.isFinite(start))return;
  const sketch=part.sketches.find(s=>s.id===p.sketchId);
  if(!sketch||!(sketch.support==='XY'||sketch.support==='YZ'||sketch.support==='XZ'))return;
  const solver=new BrowserSketchSolverAdapter();
  try{
    await solver.init();
    const solved=solver.solve(part,sketch.id);
    if(!solved.ok||!solved.converged)return;
    const analysis=analyzeSketchProfile({...sketch,entities:solved.entities});
    if(!analysis.ok)return;
    const {outer,holes}=analysis.profile;
    const points=(loop:typeof outer)=>loop.outline.map(([x,y])=>new T.Vector2(x,y));
    const shape=new T.Shape(points(outer));
    for(const loop of holes)shape.holes.push(new T.Path(points(loop)));
    const {u,v,normal}=originPlaneFrame(sketch.support as 'XY'|'YZ'|'XZ');
    const axis=new T.Vector3(...normal);
    const frame=new T.Matrix4().makeBasis(new T.Vector3(...u),new T.Vector3(...v),axis);
    frame.setPosition(axis.multiplyScalar(start));
    return [buffers(part.bodies[0].id,new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}),frame)];
  }finally{solver.dispose();}
}

export async function displayDirect(part:CadPartDocument):Promise<PreviewGeometry[]|undefined>{
  if(part.features.length>1&&part.features.every(f=>f.type==='extrude'||f.type==='cut-extrude')){
    const solver=new BrowserSketchSolverAdapter();
    try{
      await solver.init();
      const geometry=stackedPrisms(T,part,sketch=>{
        const solved=solver.solve(part,sketch.id);
        if(solved.ok&&solved.converged)return {...sketch,entities:solved.entities};
      });
      if(geometry)return [buffers(part.bodies[0].id,geometry,new T.Matrix4())];
    }finally{solver.dispose();}
  }
  if(part.features.length!==1)return;
  if(part.features[0].type==='extrude')return singlePrism(part);
  const nodes=objectsOf(part);
  const blocks:Item[]=[];
  if(!nodes||!collect(nodes,blocks))return;
  const result:PreviewGeometry[]=[];
  const budget={tests:4000000,fragments:32000};
  for(const block of blocks){
    const mesh=block.children?previewBoolean(block,budget):blockGeometry(block);
    if(!mesh)return;
    result.push(mesh);
  }
  return result;
}
