import type {Raster} from '../../contracts/construction/images';
import {add,cross,dot,length,scale,sub,unit,type V} from '../../contracts/construction/geometry';
import type {CadRenderModel} from '../../contracts/render';
import type {CadPartDocument,CadSketch} from '../../contracts/document';
import {planeFramePoint} from '../../contracts/sketchWorkplane';
import {resolveSketchWorkplaneProjection} from '../viewport/SketchWorkplaneProjection';
import {imageScenes} from '../viewport/ProjectCard';

type UV=[number,number];

export function checkImage(img:Raster,part:CadPartDocument,sketch:Readonly<CadSketch>|null,model?:CadRenderModel|null){
  if(!sketch)return rasterTriangles(img,model);
  if(img.corners.some(v=>Math.abs(v[2])>1e-6))
    throw Error('В эскизе укажите X Y 0 и нормаль 0 0 1');
  if(!img.decal)return;
  const frame=resolveSketchWorkplaneProjection(sketch.support,part,model);
  if(!frame.modelContextReady||!model)throw Error('Для декали откройте эскиз на плоской грани тела');
  const corners=img.corners.map(([x,y])=>planeFramePoint(frame,[x,y]));
  return rasterTriangles({...img,corners},model);
}

/** Clip within a single planar face in texture space. Source triangles
 * already exclude all holes in the face. Nothing changes the solid mesh. */
function clip(points:UV[],axis:0|1,limit:0|1){
  const out:UV[]=[];
  points.forEach((a,i)=>{
    const b=points[(i+1)%points.length];
    const inside=(p:UV)=>limit?p[axis]<=1:p[axis]>=0;
    if(inside(a))out.push(a);
    if(inside(a)!==inside(b)){
      const t=(limit-a[axis])/(b[axis]-a[axis]);
      out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
    }
  });
  return out;
}

export function rasterTriangles(image:Raster,model?:CadRenderModel|null){
  const [a,b,,d]=image.corners,u=sub(b,a),v=sub(d,a);
  const positions:number[]=[],uv:number[]=[];
  const point=([x,y]:UV)=>add(add(a,scale(u,x)),scale(v,y));
  function triangle(...points:UV[]){
    if(positions.length>450000)throw Error('Для декали выберите более простую грань');
    for(const p of points){positions.push(...point(p));uv.push(p[0],1-p[1]);}
  }
  if(!image.decal){
    triangle([0,0],[0,1],[1,1]);triangle([0,0],[1,1],[1,0]);
    return {positions,uv};
  }
  if(!model)throw Error('Выберите плоскую грань готового тела');
  const normal=unit(cross(u,v));
  const project=(p:V):UV=>[dot(sub(p,a),u)/dot(u,u),dot(sub(p,a),v)/dot(v,v)];
  for(const {positions:p,indices,faceGroups} of model.meshes){
    const read=(i:number):V=>[p[3*indices[i]],p[3*indices[i]+1],p[3*indices[i]+2]];
    const groups=faceGroups.length?faceGroups:[{start:0,count:indices.length}];
    for(const {start,count} of groups){
      const triangles:UV[][]=[];
      let contains=false;
      for(let i=start;i<start+count;i+=3){
        const vv=[read(i),read(i+1),read(i+2)];
        if(vv.some(q=>Math.abs(dot(sub(q,a),normal))>1e-4))continue;
        let pts=vv.map(project);
        const signs=pts.map(([x,y],j)=>{
          const [q,r]=pts[(j+1)%3];
          return (q-x)*(.5-y)-(r-y)*(.5-x);
        });
        if(signs.every(s=>s>=-1e-9)||signs.every(s=>s<=1e-9))contains=true;
        for(const axis of [0,1] as const)pts=clip(clip(pts,axis,0),axis,1);
        if(pts.length>2)triangles.push(pts);
      }
      if(!contains)continue;
      for(const pts of triangles)for(let i=2;i<pts.length;i++){
        const [p,q,r]=[pts[0],pts[i-1],pts[i]].map(point);
        if(length(cross(sub(q,p),sub(r,p)))>1e-10)triangle(pts[0],pts[i-1],pts[i]);
      }
      if(positions.length)return {positions,uv};
    }
  }
  throw Error('Выберите грань и поместите центр декали на неё');
}

function attach(canvas:HTMLCanvasElement,images:Raster[],model?:CadRenderModel|null){
  const live=imageScenes.get(canvas);
  if(!live)return ()=>{};
  const {scene,three:T,render}=live;
  const layer=new T.Group();
  scene.add(layer);
  let frame=0,active=true;
  const update=()=>{
    if(!active||frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(canvas.isConnected&&imageScenes.get(canvas)===live)render();
    });
  };
  const dispose=images.map(img=>{
    let data:ReturnType<typeof rasterTriangles>;
    try{data=rasterTriangles(img,model);}catch{return;}
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
    const tex=new T.TextureLoader().load(img.href,()=>{
      if(!active)return;
      mesh.visible=true;canvas.dataset.rasterCount=String(layer.children.filter(x=>x.visible).length);update();
    });
    tex.colorSpace=T.SRGBColorSpace;
    const material=new T.MeshBasicMaterial({map:tex,color:0xffffff,transparent:true,opacity:img.opacity,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false,depthTest:true,toneMapped:false});
    const mesh=new T.Mesh(geo,material);
    mesh.visible=false;
    layer.add(mesh);
    return ()=>{geo.dispose();material.dispose();tex.dispose();};
  });
  return ()=>{
    active=false;cancelAnimationFrame(frame);
    delete canvas.dataset.rasterCount;
    scene.remove(layer);
    dispose.forEach(f=>f?.());
    if(canvas.isConnected&&imageScenes.get(canvas)===live)render();
  };
}

export function mountImages(host:HTMLElement,images:Raster[],model?:CadRenderModel|null){
  let current:HTMLCanvasElement|null=null,cleanup=()=>{};
  const sync=()=>{
    const canvas=host.querySelector<HTMLCanvasElement>('canvas.cad-viewport-canvas');
    if(canvas===current)return;
    cleanup();
    current=canvas;
    cleanup=canvas?attach(canvas,images,model):()=>{};
  };
  const observer=new MutationObserver(sync);
  observer.observe(host,{childList:true,subtree:host.classList.contains('a3-stage')});
  sync();
  return ()=>{observer.disconnect();cleanup();};
}
