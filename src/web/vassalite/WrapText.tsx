import {useEffect,useState,type PointerEvent} from 'react';
import type {Block} from '../../contracts/objects';
import type {Primitive} from '../../contracts/primitive';
import {onCylinder} from './CylinderContact';
import type {createObjectView} from './ObjectView';
import type {Objects} from './useObjects';
import type {Draft} from './Inspector';
import type {ShapeProps} from './ShapePanel';

type Pending={item:Block;shape:Primitive};
export function useWrapText(o:Objects,view:ReturnType<typeof createObjectView>,props:ShapeProps,
  preview:(d?:Draft)=>void,available:boolean){
  const [request,requestWrap]=useState<Pending>();
  const [message,say]=useState('');
  const pending=request&&o.allowed&&request.item===o.one&&available?request:undefined;
  function stop(){preview();requestWrap(undefined);}
  useEffect(()=>{
    if(!pending){if(request)stop();return;}
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();stop();}
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[pending,request]);
  function start(shape:Primitive){
    if(o.one?.shape&&o.allowed){
      say('Укажите стенку цилиндра или трубы');
      preview();requestWrap({item:o.one,shape});o.open(false);
    }
  }
  function point(e:PointerEvent){
    if(!pending||!e.isPrimary||!(e.target instanceof HTMLCanvasElement))return;
    const commit=e.type==='pointerdown';
    if(commit&&e.button!==0)return;
    if(!commit&&(e.buttons||e.pointerType!=='mouse'))return;
    e.stopPropagation();
    const {item,shape}=pending;
    const pick=view.select(e.clientX,e.clientY,[item.id]);
    try{
      if(!pick)throw Error('Укажите стенку цилиндра или трубы');
      const target=o.items.find(c=>c.id===pick.id);
      const placed=onCylinder(shape,target,pick.frame.origin,pick.frame.axes[2]);
      const draft={...placed,color:item.color,edit:item.id,source:JSON.stringify(item),name:item.name};
      if(!commit){preview(draft);say('Радиус '+Number(placed.value.wrapRadius!.toFixed(2))+' мм · Нажмите для установки');return;}
      stop();
      void props.run(async()=>{
        await o.apply(draft,false);
        props.setNotice(placed.value.width<shape.width?'Размер подогнан под стенку':'Надпись на цилиндре');
      });
    }catch(error){preview();say((error as Error).message);}
  }
  const overlay=pending&&<div className="a3-guide-tools a3-wrap" role="status">
    <span>{message}</span><button type="button" aria-label="Отменить оборачивание" onClick={stop}>×</button>
  </div>;
  return {start,point,overlay,active:!!pending};
}
