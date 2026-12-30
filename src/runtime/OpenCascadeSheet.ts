import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {add,length,scale,sub,Values,type V} from '../contracts/construction/geometry';
import {readSurface,splineStep,variableSections,type SheetData} from '../contracts/construction/parametric';
import {sewSheets} from './OpenCascadeSew';
import {stepBounds} from './StepExchange';
import {editedKnots,editedValues,history,span,type SurfaceEdit} from '../contracts/construction/surfaceHistory';

type Keep=(value:any)=>any;
const breaks=(n:number)=>Array.from({length:n+1},(_,i)=>i/n);
const split=(a:number,b:number,q:number)=>a+(b-a)*q/3;

/** On each cubic span, samples at 0, 1/3, 2/3 and 1 determine the four
 * Bernstein poles exactly. This is a polynomial basis conversion. No
 * triangle of the display approximation participates in STEP export. */
function convert(samples:V[]){
  const interior=(a:V,b:V,c:V,d:V)=>scale(add(sub(scale(b,18),scale(c,9)),sub(scale(d,2),scale(a,5))),1/6);
  const out=[samples[0]];
  for(let i=0;i<samples.length-1;i+=3){
    const [a,b,c,d]=samples.slice(i,i+4);
    out.push(interior(a,b,c,d),interior(d,c,b,a),d);
  }
  return out;
}
function axis(oc:any,keep:Keep,knots:number[]){
  const k=keep(new oc.TColStd_Array1OfReal_2(1,knots.length));
  const m=keep(new oc.TColStd_Array1OfInteger_2(1,knots.length));
  const parameters=[0];
  knots.forEach((value,i)=>{
    k.SetValue(i+1,value);m.SetValue(i+1,i&&i<knots.length-1?3:4);
    if(i)for(let q=1;q<=3;q++)parameters.push(split(knots[i-1],value,q));
  });
  return {k,m,parameters};
}
// Convert a rational conic in homogeneous space. Only V contributes a
// denominator. On a tangent extension it stays fixed at the boundary.
function denominator(weight:number,ops:SurfaceEdit[],v:number){
  for(let i=ops.length-1;i>=0;i--){
    const op=ops[i];
    if(op.kind==='parallelSheet'||op.kind==='reverse'||op.axis!=='v')continue;
    const [a,b]=span(op);
    v=Math.max(0,Math.min(1,a+(b-a)*v));
  }
  return (1-v)**2+2*v*(1-v)*weight+v*v;
}

function sheetFace(oc:any,keep:Keep,tool:string,values:string[]){
  if(!splineStep(tool))throw Error('Для этой поверхности доступна только сетка');
  const ops=history(values),last=ops.at(-1),offset=last?.kind==='parallelSheet'?last.amount:0;
  const final=readSurface(tool,values).surface;
  if(offset)ops.pop();
  const surface=offset?readSurface(tool,editedValues(values,ops)).surface:final;
  const fields=new Values(values);
  const rational=tool==='conicSheet';
  const counts=rational?[0,1,2].map(i=>fields.list(i).length-1):
    variableSections(tool)?values.slice(0,-2).map((_,i)=>fields.list(i).length-1):
    tool==='bridge'?[0,1].map(i=>fields.list(i).length-1):[surface.nu];
  const knots=editedKnots('u',[...new Set(counts.flatMap(breaks))].sort((a,b)=>a-b),ops);
  const vertical=editedKnots('v',breaks(surface.nv),ops);
  if(knots.length>257||(3*knots.length-2)*(3*vertical.length-2)>20000)
    throw Error('Для STEP уменьшите количество точек или выровняйте число точек в сечениях');
  const u=axis(oc,keep,knots),v=axis(oc,keep,vertical);
  const w=v.parameters.map(y=>rational?denominator(fields.pos(3),ops,y):1);
  const data=u.parameters.map(x=>convert(v.parameters.map((y,j)=>scale(surface.at(x,y),w[j]))));
  const depths=convert(w.map(t=>[t,0,0]));
  const weights=rational?keep(new oc.TColStd_Array2OfReal_2(1,data.length,1,depths.length)):undefined;
  const poles=keep(new oc.TColgp_Array2OfPnt_2(1,data.length,1,v.parameters.length));
  for(let j=0;j<v.parameters.length;j++){
    convert(data.map(col=>col[j])).forEach((p,i)=>{
      const depth=depths[j][0];
      if(!(depth>0))throw Error('Нулевой вес полюса конического сечения');
      weights?.SetValue(i+1,j+1,depth);
      const point=new oc.gp_Pnt_3(...scale(p,1/depth));
      try{poles.SetValue(i+1,j+1,point);}finally{point.delete();}
    });
  }
  const spline=weights?new oc.Geom_BSplineSurface_2(poles,weights,u.k,v.k,u.m,v.m,3,3,false,false):
    new oc.Geom_BSplineSurface_1(poles,u.k,v.k,u.m,v.m,3,3,false,false);
  let handle=keep(new oc.Handle_Geom_Surface_2(spline));
  // Restore C2 knot multiplicities wherever the kernel can do so exactly.
  for(let i=knots.length-1;i>1;i--)if(!spline.RemoveUKnot(i,1,1e-9))spline.RemoveUKnot(i,2,1e-8);
  for(let j=vertical.length-1;j>1;j--)if(!spline.RemoveVKnot(j,1,1e-9))spline.RemoveVKnot(j,2,1e-8);
  if(offset)handle=keep(new oc.Handle_Geom_Surface_2(new oc.Geom_OffsetSurface(handle,offset,false)));
  for(const a of [.07,.34,.81])for(const b of [.15,.57,.99]){
    const p=keep(handle.get().Value(a,b));
    if(length(sub(final.at(a,b),[p.X(),p.Y(),p.Z()]))>1e-6)throw Error('Ошибка преобразования поверхности в B-сплайн');
  }
  const make=keep(new oc.BRepBuilderAPI_MakeFace_8(handle,1e-7));
  if(!make.IsDone())throw Error('Не удалось создать грань STEP');
  const shape=keep(make.Shape());
  if(!keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2())throw Error('Некорректная поверхность STEP');
  return shape;
}


function transfer(oc:any,keep:Keep,shape:any){
  const writer=keep(new oc.STEPControl_Writer_1()),path='asa_spline_sheet.stp';
  const done=oc.IFSelect_ReturnStatus.IFSelect_RetDone;
  try{
    if(writer.Transfer(shape,oc.STEPControl_StepModelType.STEPControl_AsIs,true,keep(new oc.Message_ProgressRange_1()))!==done||
      writer.Write(path)!==done)throw Error('Не удалось записать поверхность в STEP');
    return new Uint8Array(oc.FS.readFile(path,{encoding:'binary'}));
  }finally{try{oc.FS.unlink(path);}catch{/* Transfer failed before file creation. */}}
}

export function checkShell(oc:any,items:SheetData[],make=false){
  if(make){
    const {data}=writeShellStep(oc,items,true);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(data).trim();
    return {text,bounds:stepBounds(oc,{format:'step',text})};
  }
  withWasmScope(scope=>{
    const keep=(value:any)=>scope.keep(value);
    sewSheets(oc,keep,items,item=>sheetFace(oc,keep,item.tool,item.values),false);
  });
}

export function writeShellStep(oc:any,items:SheetData[],solid:boolean){
  return withWasmScope(scope=>{
    const keep=(value:any)=>scope.keep(value);
    const {shape,...report}=sewSheets(oc,keep,items,item=>sheetFace(oc,keep,item.tool,item.values),solid);
    return {...report,data:transfer(oc,keep,shape)};
  });
}

export function writeSurfaceStep(oc:any,tool:string,values:string[],second?:SheetData){
  if(second)return writeShellStep(oc,[{tool,values},second],false).data;
  return withWasmScope(scope=>{
    const keep=(value:any)=>scope.keep(value);
    return transfer(oc,keep,sheetFace(oc,keep,tool,values));
  });
}
