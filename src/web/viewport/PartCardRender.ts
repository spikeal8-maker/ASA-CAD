import {frameModel,finish,lightModel,previewContours} from '../preview/modelView';
import type {WebGLRenderer} from 'three';
import type {MeshSource} from '../fusion/FusionMeshExport';
import type {ViewportMeshRecord} from './ViewportMeshLayer';

type Three=typeof import('three');
const width=420,height=280;

/** Read an antialiased 2× offscreen frame and invert the bottom-up WebGL rows. */
function encode(pixels:Uint8Array){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const image=ctx.createImageData(width,height);
  const stride=8*width;
  for(let y=0;y<height;y++){
    let from=2*(height-y-1)*stride,to=4*y*width;
    for(let x=0;x<width;x++,from+=8){
      for(let c=0;c<3;c++){
        const i=from+c;
        image.data[to++]=(pixels[i]+pixels[i+4]+pixels[i+stride]+pixels[i+stride+4])/4;
      }
      image.data[to++]=255;
    }
  }
  ctx.putImageData(image,0,0);
  const data=canvas.toDataURL('image/webp',.9);
  return data.length<=340000&&/^data:image\/(webp|png);base64,/.test(data)?data:undefined;
}

export function renderPartCard(T:Three,renderer:WebGLRenderer,records:ViewportMeshRecord[],source:MeshSource){
  if(renderer.getRenderTarget()||renderer.getContext().isContextLost())return;
  const current=new Map(records.map(r=>[r.source,r]));
  // A viewport can briefly belong to the previous rebuild. Never publish its
  // geometry under a newer draft revision or silently omit a missing solid.
  if(source.entries.some(e=>!current.has(e.mesh)))return;
  const {camera,fit}=frameModel(T,source.entries.map(e=>e.mesh));
  fit(width,height);
  const scene=new T.Scene();
  scene.background=new T.Color(0xffffff);
  lightModel(T,scene);
  const target=new T.WebGLRenderTarget(2*width,2*height,{colorSpace:T.SRGBColorSpace});
  const temps:{dispose():void}[]=[target];
  try{
    const contours=previewContours(T,height);
    temps.push(contours);
    for(const {mesh,style} of source.entries){
      const record=current.get(mesh)!;
      const geometry=record.mesh.geometry;
      const material=finish(T,style?.color??record.materials[0].color,style?.opacity);
      temps.push(material);
      // A single base material ignores interactive face groups and highlights.
      const body=new T.Mesh(geometry,material);
      scene.add(body);
      if(!style?.transparent&&material.opacity===1)contours.add(body,record.edges.geometry);
    }
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    const pixels=new Uint8Array(4*target.width*target.height);
    renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
    if(!renderer.getContext().isContextLost())return encode(pixels);
  }finally{
    renderer.setRenderTarget(null);
    for(const item of temps)item.dispose();
  }
}
