import type { CadLengthUnit } from '../contracts/document';
import type { CadRenderBounds, CadRenderModel } from '../contracts/render';
import { distance, type DraftGeometry, type Point } from '../contracts/drafting';
import { checkSectionLayout, type SectionLayout } from '../contracts/sheetSection';
import { meshSection } from './meshSection';
import { sectionTrace,traceMarks } from './SectionTrace';
import { mmPerUnit, projectDrawing } from './drawingViews';
import { sectionHatch } from './sectionHatch';

export type Paper={width:number;height:number;scale:number;stamp?:number};

/** Section planes, arrows, contours and hatching share the sheet's mm space.
 * The viewport and standard projections still need the original part units. */
export function sectionModelMm(model:CadRenderModel,units:CadLengthUnit):CadRenderModel {
  const k=mmPerUnit[units];
  if(k===1)return model;
  const bounds=(b:CadRenderBounds)=>({
    minX:b.minX*k,minY:b.minY*k,minZ:b.minZ*k,
    maxX:b.maxX*k,maxY:b.maxY*k,maxZ:b.maxZ*k,
  });
  return {
    runtimeRevision:model.runtimeRevision,bounds:bounds(model.bounds),
    meshes:model.meshes.map(mesh=>({...mesh,positions:mesh.positions.map(v=>v*k),
      objectBounds:mesh.objectBounds&&bounds(mesh.objectBounds)})),
  };
}

function extent(loops:Point[][]){
  let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;
  for(const loop of loops)for(const [a,b] of loop){
    x=Math.min(x,a);y=Math.min(y,b);r=Math.max(r,a);t=Math.max(t,b);
  }
  return {x:(x+r)/2,y:(y+t)/2,w:r-x,h:t-y};
}

function simplify(points:Point[]){
  const out:Point[]=[];
  for(const p of points){
    const a=out.at(-2),b=out.at(-1);
    if(b&&distance(b,p)<1e-5)continue;
    if(a&&b&&distance(a,b)+distance(b,p)-distance(a,p)<1e-9)out.pop();
    out.push(p);
  }
  return out;
}

export function sheetSection(model:CadRenderModel,plan:SectionLayout,paper:Paper,list:readonly DraftGeometry[]=[]){
  const {axis,offset,origin,flip,letter,angle,pitch}=plan;
  checkSectionLayout(plan);
  const {contours,low,high,open}=plan.trace?sectionTrace(model,plan.trace,plan.inclination):meshSection(model,axis,offset);
  if(plan.trace&&!contours.length)throw Error('Линия сечения не пересекает материал.');
  if(offset<low||offset>high||!contours.length)throw Error('Нет сечения. Укажите '+'XYZ'[axis]+
    ' от '+(+low.toFixed(5))+' до '+(+high.toFixed(5))+' мм внутри материала.');
  if(open)throw Error('Незамкнутое сечение. Измените положение плоскости.');
  const loops=contours.map(simplify);
  if(loops.some(l=>l.length<4||distance(l[0],l.at(-1)!)>1e-5)||loops.reduce((n,l)=>n+l.length,0)>16000)
    throw Error('Сечение содержит вырожденный или слишком сложный контур.');
  const bound=extent(loops),unit=1/paper.scale,[x,y]=origin;
  const geometry:DraftGeometry[]=[];
  function label(p:Point,text:string){
    geometry.push({type:'text',style:'main',points:[p],text,lettering:{align:'middle',height:5}});
  }
  if(plan.reference&&plan.trace)geometry.push(...traceMarks(model,plan,plan.trace,bound.w,unit));
  else if(plan.reference){
    // A front view carries X and Z, a top view carries X and Y.
    const {minX,minY,minZ,maxX,maxY,maxZ}=model.bounds;
    const min=[minX,minY,minZ],max=[maxX,maxY,maxZ],vertical=axis===0;
    const width=maxX-minX,height=axis===1?maxY-minY:maxZ-minZ;
    const [center,cy]=plan.anchor??[x-bound.w/2-34*unit-width/2,y];
    if(!plan.anchor)geometry.push(...projectDrawing(model,axis===1?'top':'front',[center,cy],0,0));
    // Both existing and extra views are centred on the projected bounds.
    // A linked part can sit anywhere on the workplane, including above Z=0.
    const delta=offset-(min[axis]+max[axis])/2;
    const dir=(axis===1?1:-1)*(flip?-1:1);
    const at=(along:number,normal:number):Point=>vertical?[center+delta+dir*normal*unit,cy+along]:
      [center+along,cy+delta+dir*normal*unit];
    for(const sign of [-1,1]){
      // Move the break and its letter beyond nearby dimension lines on this view.
      const span=(vertical?height:width)/2,k=vertical?1:0;
      let gap=8*unit;
      if(plan.anchor)for(const e of list){
        if(e.type!=='linear'||e.sectionKey)continue;
        const [a,b,p]=e.points,from=plan.anchor;
        const near=(q:Point)=>Math.abs(q[0]-from[0])<=width/2+unit&&Math.abs(q[1]-from[1])<=height/2+unit;
        const d=sign*(p[k]-from[k])-span;
        if(d>0&&d<=30*unit&&(near(a)||near(b)))gap=Math.max(gap,d+10*unit);
      }
      const pos=sign*(span+gap);
      const mark=(a:number,b:number)=>at(pos+sign*a*unit,b);
      geometry.push({type:'line',style:'main',points:[mark(-5,0),mark(5,0)]},
        {type:'line',style:'main',points:[mark(1,-11),mark(1,0)]},
        {type:'polyline',style:'main',solid:true,points:[mark(1,0),mark(.25,-4),mark(1.75,-4),mark(1,0)]});
      label(mark(5,-9),letter);
    }
  }
  const placed=loops.map(loop=>loop.map(([a,b]):Point=>[x+(flip?-1:1)*(a-bound.x),y+b-bound.y]));
  for(const points of placed)geometry.push({type:'polyline',style:'main',points});
  if(plan.hatch)geometry.push(...sectionHatch(placed,angle,pitch*unit));
  label([x,y+bound.h/2+6*unit],letter+'–'+letter);
  if(geometry.length>500||geometry.reduce((n,g)=>n+g.points.length,0)>16000)
    throw Error('Слишком много объектов. Увеличьте шаг штриховки или отключите опорный вид.');
  if(paper.stamp){
    for(const g of geometry){
      const size=g.type==='text'?6:0;
      const box=extent([g.points]);
      const l=(box.x-box.w/2)*paper.scale-size,r=(box.x+box.w/2)*paper.scale+size;
      const b=(box.y-box.h/2)*paper.scale-size,t=(box.y+box.h/2)*paper.scale+size;
      if(l<20||r>paper.width-5||b<5||t>paper.height-5||r>paper.width-190&&b<paper.stamp)
        throw Error('Вид выходит за рамку или попадает в штамп. Перенесите сечение или отключите опорный вид.');
    }
  }
  return geometry;
}
