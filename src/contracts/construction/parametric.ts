import {add,angle,count,cross,dot,length,mix,rotate,scale,sub,unit,Values,type V} from './geometry';
import {closed,coonsPatch,curve,sectionSurface,type Surface} from './sectionSpline';
import {thinPlate} from './thinPlate';
import {applySurfaceEdit,history,withSurfaceTag} from './surfaceHistory';

const tag='@uv1';
const fields:Record<string,number>={
  lofted:2,net:2,netCurves:3,bridge:3,conicSheet:4,fromCloud:1,patch:1,
  extruded:3,revolved:3,swept:2,ruled:4,corner:3,filletSheet:4,
};
export const variableSections=(tool:string)=>tool==='lofted'||tool==='netCurves';
export const splineStep=(tool:string)=>['lofted','netCurves','net','bridge','swept','extruded','patch','conicSheet'].includes(tool);
export type SheetData={tool:string;values:string[]};
export type ShellResult={data:Uint8Array;volume?:number;area:number;closed:boolean;joins:number;free:number};
export interface SheetExchange {
  surfaceStep(tool:string,values:string[],second?:SheetData):Uint8Array;
  surfaceShell(items:SheetData[],solid:boolean):ShellResult;
}
export const canSmooth=(tool:string)=>Object.hasOwn(fields,tool);
export const smoothValues=(tool:string,values:string[])=>canSmooth(tool)&&withSurfaceTag(values.at(-2));
export const toggleSmooth=(tool:string,values:string[],on:boolean)=>on?
  [...values,tag,'0.08']:values.slice(0,fields[tool]);
export const initialValues=(tool:string,values:string[])=>canSmooth(tool)?toggleSmooth(tool,values,true):values;

// Two extra, versioned strings distinguish a parametric sheet from an
// earlier faceted recipe. Existing documents retain their original meaning.
export function readSurface(tool:string,values:string[]){
  if(!smoothValues(tool,values))throw Error('Для этой операции выберите гладкую поверхность');
  const raw=values.slice(0,-2),f=new Values(raw);
  if(raw.length<fields[tool]||raw.length>(variableSections(tool)?12:fields[tool]))
    throw Error('Проверьте параметры и количество сечений');
  const tolerance=new Values(values).pos(values.length-1);
  if(tolerance<.001||tolerance>10)throw Error('Шаг проверки отклонения от 0,001 до 10 мм');
  const surface=history(values).reduce(applySurfaceEdit,definition(tool,f));
  return {surface,tolerance};
}
function definition(tool:string,f:Values):Surface{
  if(variableSections(tool))return sectionSurface(f.raw.map((_,i)=>f.list(i)));
  if(tool==='net'){
    const p=f.list(0,4),m=count(f.n(1),2,64);
    if(p.length%m)throw Error('Число точек не кратно ширине строки');
    return sectionSurface(Array.from({length:p.length/m},(_,i)=>p.slice(m*i,m*(i+1))));
  }
  if(tool==='fromCloud')return thinPlate(f.list(0,3));
  if(tool==='patch')return coonsPatch(f.list(0,4));
  if(tool==='corner'){
    const [p,q,r]=f.list(0,3,3),u=unit(sub(p,q)),v=unit(sub(r,q)),n=unit(cross(u,v));
    const a=angle(u,v)/2,rad=f.pos(1),arm=rad/Math.tan(a),width=f.pos(2);
    const l=length(sub(p,q))-arm,h=length(sub(r,q))-arm;
    if(Math.min(l,h)<1e-8)throw Error('Уменьшите радиус');
    const center=add(q,scale(unit(add(u,v)),rad/Math.sin(a))),start=add(q,scale(u,arm)),arc=rad*(Math.PI-2*a);
    return {nu:8,nv:1,at:(s,t)=>{
      const x=s*(l+h+arc);
      const point=x<=l?sub(p,scale(u,x)):x>=l+arc?add(q,scale(v,arm+x-l-arc)):
        add(center,rotate(sub(start,center),n,-(x-l)/rad));
      return add(point,scale(n,width*t));
    }};
  }
  const row=f.list(0),a=curve(row);
  const base={nu:row.length-1,loopU:closed(row)};
  if(tool==='filletSheet'){
    const [a,b]=f.list(0,2,2),u=unit(sub(b,a)),d=scale(unit(f.v(1)),f.pos(2)),theta=f.rad(3);
    if(Math.abs(dot(u,d))>1e-6||Math.abs(theta)>Math.PI||!theta)throw Error('Радиус перпендикулярен оси. Угол до 180°.');
    return {nu:1,nv:6,at:(s,t)=>add(mix(a,b,s),rotate(d,u,theta*t))};
  }
  if(tool==='extruded'){
    const d=scale(unit(f.v(1)),f.n(2));
    return {...base,nv:1,at:(u,v)=>add(a(u),scale(d,v))};
  }
  if(tool==='revolved'){
    const [p,d]=f.line(1),r=f.rad(2);
    if(!r||Math.abs(r)>2*Math.PI)throw Error('Задайте ненулевой угол в пределах одного оборота');
    return {...base,nv:12,loopV:Math.abs(r)===2*Math.PI,at:(u,v)=>add(p,rotate(sub(a(u),p),d,r*v))};
  }
  if(tool==='swept'){
    const rail=f.list(1),b=curve(rail);
    return {...base,nv:rail.length-1,loopV:closed(rail),at:(u,v)=>add(a(u),sub(b(v),rail[0]))};
  }
  if(tool==='ruled'){
    const d=unit(f.v(1)),l=f.pos(2),r=f.rad(3);
    return {...base,nv:1,at:(u,v)=>{
      const tangent=sub(a(Math.min(1,u+1e-5)),a(Math.max(0,u-1e-5)));
      return add(a(u),scale(rotate(d,tangent,r),l*v));
    }};
  }
  const other=f.list(1),b=curve(other);
  if(base.loopU!==closed(other))throw Error('Проверьте замкнутость сечений');
  base.nu=Math.max(base.nu,other.length-1);
  if(tool==='bridge'){
    const z=f.n(2);
    return {...base,nv:4,at:(u,v)=>add(mix(a(u),b(u),v),[0,0,4*z*v*(1-v)])};
  }
  const control=f.list(2),c=curve(control),w=f.pos(3);
  if(base.loopU!==closed(control))throw Error('Проверьте замкнутость направляющей');
  return {...base,nu:Math.max(base.nu,control.length-1),nv:4,at:(u,v)=>{
    const t=2*v*(1-v)*w;
    return scale(add(add(scale(a(u),(1-v)**2),scale(b(u),v*v)),scale(c(u),t)),1/((1-v)**2+t+v*v));
  }};
}
