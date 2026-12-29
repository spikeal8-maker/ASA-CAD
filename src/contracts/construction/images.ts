import {sketchPlaneFrame} from '../sketchWorkplane';
import {add,num,plane,rotate,scale,sub,textField,type Geometry,type Tools,type Values,type V} from './geometry';

export type Raster={href:string;opacity:number;decal:boolean;corners:V[]};
export const rasterLimit=65536;
const prefix='data:image/png;base64,';
const invalid=()=>Error('Выберите PNG или JPEG. В проект принимается встроенный PNG до 1024 × 1024 и 64 КБ');
const dimensions=new Map<string,[number,number]>();

// The only persisted image source is an embedded, bounded PNG. No URLs,
// arbitrary markup, animated frames, EXIF or compressed text chunks.
export function rasterSize(data:string):[number,number]{
  const cached=dimensions.get(data);
  if(cached)return cached;
  const encoded=data.slice(prefix.length);
  if(data.length>rasterLimit||!data.startsWith(prefix)||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(encoded))
    throw invalid();
  let bytes:string;
  try{bytes=atob(encoded);}catch{throw invalid();}
  const view=new DataView(Uint8Array.from(bytes,c=>c.charCodeAt(0)).buffer);
  if(bytes.length<57||bytes.slice(12,16)!=='IHDR'||view.getUint32(8)!==13)throw invalid();
  const width=view.getUint32(16),height=view.getUint32(20);
  if(!width||!height||Math.max(width,height)>1024||view.getUint8(24)!==8||
    ![2,6].includes(view.getUint8(25))||view.getUint8(26)||view.getUint8(27)||view.getUint8(28))throw invalid();
  let idat=false,last=false;
  for(let i=33;i+12<=bytes.length;){
    const len=view.getUint32(i),kind=bytes.slice(i+4,i+8);
    i+=12+len;
    if(i>bytes.length)throw invalid();
    if(kind==='IDAT'&&len)idat=true;
    else if(kind==='IEND'&&!len&&i===bytes.length)last=true;
    else if(!['sRGB','gAMA','pHYs','sBIT','cHRM'].includes(kind))throw invalid();
  }
  if(!idat||!last)throw invalid();
  if(dimensions.size>=12)dimensions.delete(dimensions.keys().next().value!);
  dimensions.set(data,[width,height]);
  return [width,height];
}

function raster(f:Values,decal:boolean):Geometry{
  const href=f.raw[0],[w,h]=rasterSize(href);
  const [origin,normal]=f.plane(1),frame=sketchPlaneFrame(normal,origin);
  const width=f.pos(2),angle=f.rad(3),opacity=f.pos(4)/100;
  if(opacity>1)throw Error('Непрозрачность до 100 %');
  const u=scale(rotate(frame.u,normal,angle),width/2);
  const v=scale(rotate(frame.v,normal,angle),width*h/(2*w));
  const corners=[sub(add(origin,v),u),add(add(origin,v),u),add(sub(origin,v),u),sub(sub(origin,v),u)];
  return {paths:[[...corners,corners[0]]],image:{href,opacity,corners,decal}};
}

const fields=(decal:boolean)=>[textField('Изображение',''),plane('Центр и нормаль'),
  num('Ширина, мм',24),num('Поворот, °',0),num('Непрозрачность, %',decal?100:45)];

export const images:Tools={
  canvas:{title:'Холст',native:'FusionAddCanvasCommand',fields:fields(false),build:f=>raster(f,false)},
  decal:{title:'Декаль',native:'FusionAddEditDecalCommand',fields:fields(true),build:f=>raster(f,true)},
};
