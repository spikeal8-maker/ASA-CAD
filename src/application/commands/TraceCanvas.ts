import type {CadPartDocument} from '../../contracts/document';
import type {CadCommandResult} from '../../contracts/commands';
import type {CadSketchId} from '../../contracts/ids';
import {sketchPlaneFrame} from '../../contracts/sketchWorkplane';
import {construct,validateConstructions,type CanvasTrace,type ConstructionChange} from '../../contracts/construction';
import {dot,sub,Values,type V} from '../../contracts/construction/geometry';
import type {CadPoint2} from '../../contracts/sketch';
import {applySketchGrowthCommand} from './SketchCommandHandlers';

type Create=(doc:CadPartDocument,change:ConstructionChange)=>CadCommandResult;
export type RaiseTrace=(doc:CadPartDocument,payload:{sketchId:CadSketchId;distance:number})=>CadCommandResult;
function ok(r:CadCommandResult){
  if(!r.ok)throw Error(r.error?.message??'Проверьте контур обводки');
}

/** One undo frame, including an optional offset support and solid. Never
 * mutate the live sketch if a later validation or a curve command fails. */
export function traceCanvas(part:CadPartDocument,c:CanvasTrace,create:Create,raise?:RaiseTrace){
  if(part.units!=='mm')throw Error('Для обводки выберите миллиметры');
  const {points,closed,smooth,height}=c;
  if(!Array.isArray(points)||points.length<(closed||smooth?3:2)||points.length>(smooth?63:255)||
    points.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x)||x<0||x>1)))
    throw Error('Укажите точки контура внутри рисунка');
  if(height!==undefined&&(!closed||!raise||!Number.isFinite(height)||height<=0||height>1e5||c.sketchId))
    throw Error('Для выдавливания нужен новый замкнутый контур и положительная высота');
  const image=construct('canvas',c.values).image!;
  const doc=structuredClone(part);
  const old=doc.constructions?.find(o=>o.id===c.id);
  if(c.id!==undefined&&(!old||old.tool!=='canvas'||old.sketchId!==c.sketchId))
    throw Error('Подложка изменилась. Выберите рисунок заново');
  const [center,normal]=new Values(c.values).plane(1);
  const frame=sketchPlaneFrame(normal,center);
  let sketch=doc.sketches.find(s=>s.id===c.sketchId);
  if(c.sketchId!==undefined){
    if(!sketch||image.corners.some(v=>Math.abs(v[2])>1e-6))
      throw Error('Обводка должна располагаться в плоскости эскиза');
  }else{
    const origin=frame.origin.every(x=>Math.abs(x)<1e-9);
    const [x,y,z]=frame.normal;
    const support=origin&&(z===1?'XY':x===1?'YZ':y===-1?'XZ':undefined);
    if(support)ok(applySketchGrowthCommand(doc,{id:'sketch.create',payload:{support}}));
    else{
      ok(create(doc,{op:'create',tool:'plane',name:'Плоскость рисунка',values:[c.values[1],'0']}));
      const plane=doc.constructions!.at(-1)!;
      plane.hidden=true;
      ok(create(doc,{op:'sketch',id:plane.id}));
    }
    sketch=doc.sketches.at(-1)!;
  }
  const sketchId=sketch.id;
  const local=(v:V):CadPoint2=>{
    if(c.sketchId)return [v[0],v[1]];
    const d=sub(v,[...frame.origin]);
    return [dot([...frame.u],d),dot([...frame.v],d)];
  };
  const [a,b,,d]=image.corners.map(local);
  const path=points.map(([u,v]):CadPoint2=>[
    a[0]+u*(b[0]-a[0])+v*(d[0]-a[0]),a[1]+u*(b[1]-a[1])+v*(d[1]-a[1])
  ]);
  if(closed)path.push(path[0]);
  const values=c.values.slice();
  if(!c.sketchId)values[1]=local(center).join(' ')+' 0; 0 0 1';
  if(old)Object.assign(old,{sketchId,name:c.name,values,hidden:false});
  else ok(create(doc,{op:'create',tool:'canvas',name:c.name,sketchId,values}));
  validateConstructions(doc);
  ok(applySketchGrowthCommand(doc,{id:'sketch.shape',payload:{sketchId,
    mode:smooth?'sketch.spline':'sketch.polyline',points:path}}));
  if(!c.sketchId)ok(applySketchGrowthCommand(doc,{id:'sketch.finish',payload:{sketchId}}));
  if(height!==undefined)ok(raise!(doc,{sketchId,distance:height}));
  Object.assign(part,doc);
  return {ok:true,changed:true,createdIds:[sketchId]};
}
