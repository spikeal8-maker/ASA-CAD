import React,{useEffect,useRef,useState} from 'react';
import './rasterFile.css';
import {rasterLimit,rasterSize,type Raster} from '../../contracts/construction/images';

function dimensions(bytes:Uint8Array){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length>33&&view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&
    view.getUint32(8)===13&&view.getUint32(12)===0x49484452){
    return [view.getUint32(16),view.getUint32(20)];
  }
  if(bytes.length>14&&view.getUint16(0)===0xffd8){
    for(let i=2;i+9<bytes.length&&bytes[i]===255;){
      const code=bytes[i+1],len=view.getUint16(i+2);
      if(code===0xff){i++;continue;}
      if(len<2||code===0xda)break;
      if((code===0xc0||code===0xc1||code===0xc2)&&len>=8)return [view.getUint16(i+7),view.getUint16(i+5)];
      i+=2+len;
    }
  }
  throw Error('Выберите PNG или JPEG');
}

async function prepare(file:File){
  if(file.size>8*1024*1024)throw Error('Размер файла до 8 МБ');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const [w,h]=dimensions(bytes);
  if(!w||!h||Math.max(w,h)>8192||w*h>16000000)throw Error('До 16 Мп и 8192 пикселей по стороне');
  const source=await createImageBitmap(new Blob([bytes],{type:bytes[0]===137?'image/png':'image/jpeg'}));
  try{
    const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d');
    if(!ctx)throw Error('Не удалось обработать изображение');
    const max=Math.max(source.width,source.height);
    for(let span=Math.min(max,1024);span>=1;span=Math.floor(span*.75)){
      sheet.width=Math.max(1,Math.round(source.width*span/max));
      sheet.height=Math.max(1,Math.round(source.height*span/max));
      ctx.drawImage(source,0,0,sheet.width,sheet.height);
      const data=sheet.toDataURL('image/png');
      if(data.length<=rasterLimit){rasterSize(data);return data;}
    }
    throw Error('Не удалось уменьшить изображение');
  }finally{source.close();}
}

type FieldProps={value:string;busy:boolean;lock(v:boolean):void;update(v:string):void;warn(v:string):void};
export function ImageField({value,busy,lock,update,warn}:FieldProps){
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;},[]);
  const size=value?rasterSize(value):null;
  const [hover,mark]=useState(false);
  async function load(file?:File){
    if(!file||busy)return;
    const token=++generation.current;
    lock(true);warn('');
    try{
      const data=await prepare(file);
      if(token===generation.current)update(data);
    }catch(e){if(token===generation.current)warn(e instanceof Error?e.message:'Повреждённое изображение');}
    finally{if(token===generation.current)lock(false);}
  }
  useEffect(()=>{
    function paste(e:ClipboardEvent){
      if(e.defaultPrevented||!e.clipboardData?.files.length||document.querySelector('.trace-panel[open]'))return;
      e.preventDefault();void load(e.clipboardData.files[0]);
    }
    window.addEventListener('paste',paste);
    return ()=>window.removeEventListener('paste',paste);
  });
  return <div className="raster-file" data-hover={hover}
    onDragOver={e=>{e.preventDefault();mark(true);}} onDragLeave={()=>mark(false)}
    onDrop={e=>{e.preventDefault();e.stopPropagation();mark(false);void load(e.dataTransfer.files[0]);}}>
    <input id="construction-image" type="file" accept=".png,.jpg,.jpeg" disabled={busy}
      onChange={event=>{void load(event.target.files?.[0]);event.target.value='';}}/>
    <label htmlFor="construction-image"><strong>{value?'Заменить рисунок':'Выбрать рисунок'}</strong>
      <span>PNG или JPEG до 8 МБ · Ctrl+V</span></label>
    {size&&<div className="construct-input">
      <img alt="Эскиз изображения" width="70" height="44" src={value} style={{objectFit:'contain'}}/>
      <small>Размер {size.join(' × ')} px</small>
    </div>}
  </div>;
}

export function SketchImage({image}:{image:Raster}){
  const [a,b,,d]=image.corners;
  const transform=[b[0]-a[0],a[1]-b[1],d[0]-a[0],a[1]-d[1],a[0],-a[1]];
  return <image width="1" height="1" opacity={image.opacity} href={image.href} preserveAspectRatio="none"
    transform={'matrix('+transform.join(' ')+')'}/>;
}
