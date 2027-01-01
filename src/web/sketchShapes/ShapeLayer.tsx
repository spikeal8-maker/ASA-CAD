import React, { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { trace, type LetterStyle } from '../vassalite/Lettering';
import { shapeGeometry } from '../../application/SketchShapeGeometry';
import {lineTangentHint} from '../../application/SketchShapeTangents';
import { dist, dot, eps, minus, plus, type Edge } from '../../application/SketchShapeMath';
import { shapeSteps, isProjection, isSampled, isSketchShape, type ShapeInput, type SketchShape } from '../../contracts/sketchShapes';
import { ProjectionLayer } from './ProjectionLayer';
import { spatialCurve } from '../../contracts/sketchShapes';
import { SurfaceLayer } from './SurfaceLayer';
import type { CadPoint2 as P } from '../../contracts/sketch';
import type { CadSketchEntityId } from '../../contracts/ids';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import { Ghost } from './ShapeGhost';
import { isCurve } from '../../contracts/sketchCurves';
import { curvePath } from './CurvePath';
import type { SketchDirectToolLayersProps } from '../SketchDirectToolLayers';
import { useCameraPresentation } from '../fusion/sketchLayerPresentation';
import { sketchLocalPerPixel } from '../fusion/sketchVisualGeometry';
import { ShapeToolContext, type ShapeTool } from './ShapeTool';
import { ShapeForm, titleFor } from './ShapeForm';
import { changesSketch } from '../../contracts/sketchChanges';
import { ChangeLayer } from './ChangeLayer';

export type Props = Pick<SketchDirectToolLayersProps,'frame'|'model'|'activeCommand'|'viewportState'|'onViewportStateChange'|'snapPoint'>;
export function ShapeLayer(props: Props) {
  const tool = useContext(ShapeToolContext);
  const {activeCommand,model}=props;
  if (!tool?.active || !model) return null;
  if (spatialCurve(activeCommand)) return <SurfaceLayer key={model.sketchId+activeCommand} {...props} tool={tool} mode={activeCommand} model={model}/>;
  if (changesSketch(activeCommand)) return <ChangeLayer key={model.sketchId+activeCommand} {...props} tool={tool} mode={activeCommand} model={model}/>;
  if (!isSketchShape(activeCommand)) return null;
  if (isProjection(activeCommand)) return <ProjectionLayer key={model.sketchId+activeCommand} {...props} tool={tool} mode={activeCommand} model={model}/>;
  return <Construction key={model.sketchId+activeCommand} {...props} tool={tool} mode={activeCommand} model={model}/>;
}

function findLine(model:NonNullable<Props['model']>, p:P, tol:number, skip:CadSketchEntityId[]) {
  let nearest: CadSketchEntityId | undefined, best = tol;
  for (const e of model.entities) {
    if (e.type!=='line' || model.spans?.has(e.id) || skip.includes(e.id)) continue;
    const {from,to} = e.data;
    const dir = minus(to,from);
    const t = Math.max(0, Math.min(1,dot(minus(p,from),dir)/dot(dir,dir)));
    const d = dist(p,plus(from,dir,t));
    if (d<best) { best=d; nearest=e.id; }
  }
  return nearest;
}

type ActiveProps = Props & { mode:SketchShape; tool:ShapeTool; model:NonNullable<Props['model']> };
function Construction({mode,model,tool,snapPoint,frame,viewportState,onViewportStateChange}:ActiveProps) {
  const [points,setPoints]=useState<P[]>([]);
  const [lines,setLines]=useState<CadSketchEntityId[]>([]);
  const [hover,setHover]=useState<P|null>(null);
  const [size,setSize]=useState(mode.startsWith('sketch.polygon')?'6':mode==='sketch.circleTan2'?'5':mode==='sketch.conic'?'0.5':mode==='sketch.text'?'8':'');
  const [letters,setLetters]=useState(''),[font,setFont]=useState<LetterStyle['font']>('sans');
  const outlines=useMemo(()=>{
    if(mode!=='sketch.text')return;
    const {glyphs,aspect}=trace(letters,font);
    return glyphs.flatMap(g=>[g.outline,...g.holes]).map(loop=>loop.map(([x,y]):P=>[x*aspect,y]));
  },[mode,letters,font]);
  const [segments,setSegments]=useState('48');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false), lock=useRef(false);
  const formRef=useRef<HTMLSpanElement>(null);
  const camera = useCameraPresentation();
  const width = formRef.current?.parentElement?.clientWidth || 700;
  const height = formRef.current?.parentElement?.clientHeight || 700;
  const px = sketchLocalPerPixel(camera,viewportState.span/Math.max(1,Math.min(width,height)));
  const steps = shapeSteps[mode];
  const asksLine = mode.startsWith('sketch.circleTan') || (mode==='sketch.arcTangent' && !points.length);
  const slot = /slot/i.test(mode);
  const typedWidth = slot && points.length===steps-1 && !!size;
  const canAccept = !steps ? points.length>=(isSampled(mode)?3:2) : typedWidth;
  const hoveredLine = hover && asksLine ? findLine(model,hover,px*12,lines) : undefined;
  const input=(vertices:P[],refs:CadSketchEntityId[]):ShapeInput=>({
    mode,points:vertices,lines:refs,sketchId:model.sketchId,
    sides:mode.startsWith('sketch.polygon')?Number(size):undefined,
    size:mode==='sketch.circleTan2' || mode==='sketch.text' || mode==='sketch.conic' || (slot && size!=='') ? Number(size) : undefined,
    outlines,
    segments:isSampled(mode)?Number(segments):undefined,
  });
  const commit=async (next:P[],refs:CadSketchEntityId[])=>{
    if (lock.current) return;
    try {
      lock.current=true;setBusy(true);
      const payload=input(next,refs);
      shapeGeometry(payload,model.entities);
      await tool.commit(payload);
    } catch (reason) {setError(reason instanceof Error?reason.message:String(reason));}
    finally {lock.current=false;setBusy(false);}
  };
  const pick=async (p:P)=>{
    if (lock.current) return;
    setError('');setHover(null);
    const next=[...points,p], refs=[...lines];
    if (asksLine) {
      const id=findLine(model,p,px*12,lines);
      if (!id) {setError(model.spans?.size?lineTangentHint:'Нажмите на другой отрезок эскиза');return;}
      refs.push(id);
    }
    if (!asksLine && points.length && dist(points.at(-1)!,p)<=eps && !typedWidth) {
      setError('Точки совпадают');return;
    }
    if (steps===next.length) return commit(next,refs);
    if (!steps && points.length>1 && dist(p,points[0])<eps) return commit(next,refs);
    if (!steps && next.length>(isSampled(mode)?64:256)) {setError('Завершите построение');return;}
    setPoints(next);setLines(refs);
  };
  const accept=async()=>{
    if(canAccept) await commit(typedWidth?[...points,points[0]]:points,lines);
    else if(hover) await pick(hover);
    else setError('Укажите следующую точку');
  };
  useLayoutEffect(()=>{
    tool.confirm.current=accept;
    return ()=>{tool.confirm.current=undefined;};
  });
  const snap=(p:P)=>{
    if (asksLine) return p;
    if (!steps && points.length>1 && dist(p,points[0])<px*10) return points[0];
    return snapPoint?.(p)??p;
  };
  const guide=hover || typedWidth ? [...points,hover??points[0]] : points;
  let edges:Edge[]=[];
  if ((!steps && guide.length>1) || guide.length===steps) {
    try {edges=shapeGeometry(input(guide,hoveredLine?[...lines,hoveredLine]:lines),model.entities);}
    catch { /* Invalid hover positions remain guides until explicitly picked. */ }
  }
  const picked=model.entities.filter(e=>e.type==='line'&&(e.id===hoveredLine || lines.includes(e.id)));
  const curve=edges.length&&isCurve(mode)?curvePath({mode,points:guide,size:Number(size)},px*.08):null;
  return <>
    <span ref={formRef} hidden/>
    <SketchInteractionSurface {...{frame,viewportState,onViewportStateChange}} active committing={busy}
      tool={mode} ariaLabel={titleFor(mode)} onPointMove={p=>setHover(snap(p))} onPoint={p=>pick(snap(p))}>
      {(!curve||mode!=='sketch.spline')&&<polyline stroke="#72869a" strokeDasharray="4 3" fill="none" vectorEffect="non-scaling-stroke"
        points={(curve&&mode==='sketch.conic'?[guide[0],guide[2],guide[1]]:mode==='sketch.ellipse'?guide.slice(0,2):guide)
          .map(([x,y])=>x+','+(-y)).join(' ')}/>}
      <Ghost edges={picked}/>
      {curve?<path data-guide-curve={mode} d={curve} fill="none" stroke="#068bc2" pointerEvents="none"
        strokeWidth="1.8" vectorEffect="non-scaling-stroke"/>:<Ghost edges={edges}/>}
      {guide.map(([x,y],i)=><circle key={i} cx={x} cy={-y} r={px*3.5} fill="#0477aa"/>)}
    </SketchInteractionSurface>
    <ShapeForm {...{mode,size,setSize,segments,setSegments,error,pick,busy,accept,canAccept,letters,setLetters,font,setFont}} cursor={hover} count={points.length}
      back={()=>{
        const remaining=points.slice(0,-1);
        setError('');setHover(null);setPoints(remaining);setLines(lines.slice(0,remaining.length));
      }} cancel={tool.cancel}/>
  </>;
}
