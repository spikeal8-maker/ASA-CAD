import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {onCylinder} from './CylinderContact';
import { floor, world, type Frame } from '../../contracts/spatial';
import type { Draft } from './Inspector';
import type { Tile } from './catalog';
import type { createPlacement } from './Placement';
import type { Objects } from './useObjects';
import type { ShapeProps } from './ShapePanel';

/** Arming a tile is transient. A drop and a point pick enter the exact same undo path. */
export function useDirectDrop(props:ShapeProps,tool:ReturnType<typeof createPlacement>,objects:Objects,
  step:number,plane:Frame & {base?:boolean},openFields:(draft:Draft)=>void){
  const [armed,arm]=useState<Tile>();
  const queue=useRef<Draft[]>([]);
  const [waiting,setWaiting]=useState<Draft[]>([]);
  const deselected=useRef(false);
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;queue.current=[];};},[]);
  const pointer=useRef<number|undefined>(undefined);
  const last=useRef<Draft|undefined>(undefined);
  function cancel(){
    pointer.current=undefined;
    last.current=undefined;
    arm(undefined);
    tool.float();
  }
  function locate(tile:Tile,x?:number,y?:number):Draft|undefined{
    const name=tile.name+' '+(objects.items.length+1),color=tile.color;
    if(tile.value.kind==='text'&&x!==undefined&&y!==undefined){
      const hit=tool.view.select(x,y);
      if(hit){
        const host=objects.items.find(c=>c.id===hit.id);
        try{return {...onCylinder(tile.value,host,hit.frame.origin,hit.frame.axes[2]),color,name};}
        catch{/* A cap or a flat face still accepts ordinary workplane text. */}
      }
    }
    const hit=x==null||y==null?{x:0,y:0}:tool.pick(x,y,step);
    if(!hit)return;
    const [u,v,z]=world(plane,[hit.x,hit.y,0]);
    return {value:{...tile.value,x:u,y:v,...(plane!==floor&&{basis:plane.axes})},
      ...(plane.base&&props.doc.features[0]?.type==='extrude'&&{planeSupport:props.doc.features[0].id}),color,z,name};
  }
  function begin(tile:Tile,x?:number,y?:number){
    cancel();
    objects.pick();
    if(x===undefined||y===undefined){
      if(armed!==tile)arm(tile);
      return;
    }
    const next=locate(tile,x,y);
    if(next)install(next);
    else props.setNotice('Разверните вид к рабочей плоскости');
  }
  function install(d:Draft){
    if(props.busy&&!queue.current.length)return;
    cancel();
    deselected.current=false;
    const items=queue.current;
    items.push(d);
    setWaiting([...items]);
    if(items.length>1)return;
    let started=false;
    void props.run(async()=>{
      started=true;
      while(active.current&&items.length){
        await objects.apply(items[0],false);
        items.shift();
        if(active.current)setWaiting([...items]);
      }
      if(deselected.current)objects.pick();
    }).finally(()=>{
      // A competing command can own the lock before React has painted busy.
      if(!started&&active.current)props.setNotice('Дождитесь завершения операции и повторите размещение');
      items.length=0;
      if(active.current)setWaiting([]);
    });
  }
  function point(e:PointerEvent){
    if(!e.isPrimary||!(e.target instanceof HTMLCanvasElement))return;
    if(props.busy&&!queue.current.length){pointer.current=undefined;return;}
    if(!armed){
      if(e.type==='pointerdown'&&e.button===0&&!tool.view.select(e.clientX,e.clientY)){
        deselected.current=true;
        objects.pick();
      }
      return;
    }
    if(e.type==='pointercancel'||e.type==='lostpointercapture'){
      if(pointer.current===e.pointerId)cancel();
      return;
    }
    if(e.type==='pointerdown'){
      if(e.button!==0)return;
      e.target.setPointerCapture(e.pointerId);
      pointer.current=e.pointerId;
    }else if(e.type==='pointerup'){
      if(pointer.current!==e.pointerId)return;
      pointer.current=undefined;
    }else if(e.buttons&&pointer.current!==e.pointerId)return;
    e.stopPropagation();
    const next=locate(armed,e.clientX,e.clientY);
    last.current=next;
    if(e.type==='pointerup'){
      if(next)install(next);
      else{cancel();props.setNotice('Разверните вид к рабочей плоскости');}
    }else tool.float(next);
  }
  function settings(){
    const d=last.current??(armed&&locate(armed));
    cancel();
    if(d)openFields(d);
  }
  return {armed,waiting,locate,begin,cancel,point,settings,leave(){
    if(armed&&pointer.current===undefined)tool.float();
  }};
}
