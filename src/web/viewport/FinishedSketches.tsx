import {ConstructionView} from '../construction/ConstructionView';
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { clearPartSketchSelection, releaseConsumed, selectFinished, useSelectedPartSketchId } from '../PartSketchSelection';
import { cameraPath, profilePaths, type DisplayProfile } from './FinishedProfilePaths';
import { useVisibleSketches } from './useVisibleSketches';
import { observeModelCamera } from './FaceProjection';
import type { ModelScene } from './ProfileScene';
import { depthForCamera } from './ProfileDepth';
import './finished-sketch.css';

export function FinishedSketches({scene}: {scene:ModelScene}) {
  const {stage,shell,panel,preview}=scene;
  const doc=stage.document;
  const selected=useSelectedPartSketchId(doc);
  const looking=!!preview||!shell.activeCommand;
  const current=preview?panel.extrude.profileId:selected;
  const svg=useRef<SVGSVGElement>(null);
  const sketches=useVisibleSketches(doc,stage.revisionToken,current,looking);
  const data=useMemo(()=>{
    if(!sketches)return [];
    return sketches.flatMap(item=>{
      const profile=profilePaths(doc,item,stage.renderModel);
      return profile?[profile]:[];
    }).sort((a,b)=>Number(a.sketch.id===current)-Number(b.sketch.id===current));
  },[doc,stage.renderModel,current,sketches]);
  const latest=useRef(scene);
  useLayoutEffect(()=>{
    latest.current=scene;
    // The core appends a history entry before rebuilding it. A failed rebuild
    // rolls that entry back and must leave the same profile selected for retry.
    if (!shell.activeCommand) releaseConsumed(doc);
  });
  useLayoutEffect(()=>{
    const root=svg.current, host=root?.parentElement;
    if(!root||!host||!looking||!data.length)return;
    const paths=Array.from(root.querySelectorAll<SVGPathElement>('[data-finished-sketch]'));
    const edges=Array.from(root.querySelectorAll<SVGPathElement>('.profile-hit-edge'));
    let frame=0;
    let camera:PerspectiveCamera;
    let layer:ReturnType<typeof depthForCamera>;
    const draw=()=>{
      frame=0;
      if(!camera)return;
      const next=depthForCamera(camera);
      // The SVG remains the exact same screen-space hit area, even when
      // the visible strokes and fills are depth-tested by the model renderer.
      if(layer!==next){layer=next;root.style.opacity=layer?'0':'';}
      layer?.show(data,current);
      const project=cameraPath(camera,root.clientWidth,root.clientHeight);
      data.forEach((item,i)=>{
        const path=project(item);
        paths[i].setAttribute('d',path);
        edges[i].setAttribute('d',path);
      });
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(draw);};
    const detach=observeModelCamera(host,c=>{camera=c;schedule();});
    const resize=new ResizeObserver(schedule);resize.observe(host);
    const hit=(e:MouseEvent):DisplayProfile|undefined=>{
      const r=root.getBoundingClientRect();
      const point=new DOMPoint(e.clientX-r.left,e.clientY-r.top);
      // Prefer a contour over another sketch's fill. Within overlapping
      // regions keep the smaller profile reachable even when the outer is selected.
      let inner:DisplayProfile|undefined;
      let area=Infinity;
      let visible:((p:DisplayProfile,stroke:boolean)=>boolean)|undefined;
      const accepts=(p:DisplayProfile,stroke=false)=>{
        if(!layer)return true;
        visible??=layer.visibility(point.x,point.y);
        return visible(p,stroke);
      };
      for(let i=data.length-1;i>=0;i--){
        if(edges[i].isPointInStroke(point)){
          if(accepts(data[i],true))return data[i];
          continue;
        }
        if(!data[i].closed||!paths[i].isPointInFill(point)||!accepts(data[i]))continue;
        const bounds=paths[i].getBBox();
        if(bounds.width*bounds.height<area){
          inner=data[i];area=bounds.width*bounds.height;
        }
      }
      return inner;
    };
    const move=(e:PointerEvent)=>{
      const item=!e.buttons&&e.target instanceof HTMLCanvasElement?hit(e):undefined;
      layer?.hover(item);
      paths.forEach((p,i)=>p.classList.toggle('is-over',data[i]===item));
    };
    let down: [number,number]|undefined;
    const start=(e:PointerEvent)=>{down=e.isPrimary?[e.clientX,e.clientY]:undefined;};
    const leave=()=>{layer?.hover();paths.forEach(p=>p.classList.remove('is-over'));};
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!latest.current.shell.activeCommand&&
        !(e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable]')))clearPartSketchSelection(doc);
    };
    const click=(e:MouseEvent)=>{
      if(!(e.target instanceof HTMLCanvasElement)||e.button||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
      const {tree,panel,preview}=latest.current;
      const item=hit(e);
      if(!item)return;
      e.stopImmediatePropagation();
      const id=item.sketch.id;
      if(preview){if(panel.extrude.profileId!==id)panel.extrude.selectProfile(id);return;}
      if(e.detail===2){tree.onEditSketch(id);return;}
      tree.onSelectBody(null, undefined, item.sketch.name);
      selectFinished(doc,id);
    };
    // Clearing Fusion's read-only stage remounts the canvas. Do this only
    // after the canvas has dispatched its face, edge or background pick.
    const afterPick=(e:MouseEvent)=>{
      if(e.target instanceof HTMLCanvasElement && !e.button && down && !latest.current.preview &&
        Math.hypot(e.clientX-down[0],e.clientY-down[1])<=5) clearPartSketchSelection(doc);
    };
    host.addEventListener('click',afterPick);
    window.addEventListener('keydown',escape);
    host.addEventListener('pointerleave',leave);
    host.addEventListener('pointerdown',start,true);
    host.addEventListener('pointermove',move,true);
    host.addEventListener('click',click,true);
    return ()=>{
      cancelAnimationFrame(frame);detach();resize.disconnect();
      layer?.reset();root.style.opacity='';
      host.removeEventListener('click',afterPick);
      window.removeEventListener('keydown',escape);
      host.removeEventListener('pointerleave',leave);
      host.removeEventListener('pointerdown',start,true);
      host.removeEventListener('pointermove',move,true);
      host.removeEventListener('click',click,true);
    };
  },[data,doc,looking,current]);
  return <><ConstructionView model={stage.renderModel} part={doc} revision={stage.revisionToken}/><svg ref={svg} className="part-finished-sketches" data-profile-selection={current??''}
    aria-label="Контуры эскизов" fillRule="evenodd">
    {data.map(({sketch,closed})=><path key={sketch.id} aria-label={sketch.name}
      data-finished-sketch={sketch.id} data-closed={closed} data-active={sketch.id===current}/>)}
    {data.map(({sketch})=><path key={'hit:'+sketch.id} className="profile-hit-edge" aria-hidden="true"/>)}
  </svg></>;
}
