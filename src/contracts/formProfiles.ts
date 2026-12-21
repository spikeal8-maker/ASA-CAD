import type { Primitive,XY } from './primitive';
import { localFacets } from './importedBody';
import {detailFacets,hasDetails} from './ShapeDetails';
import type { V3 } from './spatial';
export const solidKinds=['pyramid','crystal','pointStar','pentagon','diamond','chevron','gear','roundRoof','quarter','text','drop','trapezoid','frustum','capsule'] as const;
export type Glyph={outline:XY[];holes:XY[][]};
export function validateText(p:Primitive){
  if(p.kind!=='text'){
    if(p.outlines||p.text||p.lettering!==undefined||p.wrapRadius!==undefined)throw Error('Неожиданные контуры');
    return;
  }
  const error=()=>{throw Error('Введите текст до 32 знаков');};
  if(typeof p.text!=='string'||!p.text.trim()||p.text.length>32||!Array.isArray(p.outlines)||!p.outlines.length||p.outlines.length>80)error();
  const r=p.wrapRadius;
  if(r!==undefined){
    if(!Number.isFinite(r)||r<.1||r>100000)throw Error('Проверьте радиус надписи');
    if(p.width>=2*Math.PI*r-.001)throw Error('Надпись длиннее окружности. Уменьшите ширину или увеличьте радиус');
    if(p.cut&&p.height>=r-.001)throw Error('Глубина выреза должна быть меньше радиуса');
  }
  const style=p.lettering;
  if(style!==undefined&&(!style||!['sans','serif','mono'].includes(style.font)||
     (style.family!==undefined&&(style.family!=='noto'||style.font!=='sans'))||
     !Number.isFinite(style.arc)||Math.abs(style.arc)>180||
     !Number.isFinite(style.rounding)||style.rounding<0||style.rounding>100))error();
  let total=0;
  for(const g of p.outlines!){
    if(!Array.isArray(g.holes)||g.holes.length>16)error();
    for(const path of [g.outline,...g.holes]){
      if(!Array.isArray(path)||path.length<3||(total+=path.length)>3000||
        path.some(pt=>!Array.isArray(pt)||pt.length!==2||pt.some(n=>!Number.isFinite(n)||Math.abs(n)>.501)))error();
    }
  }
}
export function specialPolygon(p:Primitive):XY[]|undefined {
  switch(p.kind){
    case 'pentagon':return Array.from({length:5},(_,i)=>[-Math.sin(i*Math.PI*.4),Math.cos(i*Math.PI*.4)]);
    case 'diamond':return [[0,1],[-1,0],[0,-1],[1,0]];
    case 'chevron':return [[0,1],[-1,-.25],[-.48,-.25],[-.48,-1],[.48,-1],[.48,-.25],[1,-.25]];
    case 'gear':return Array.from({length:48},(_,i)=>{
      const r=i%4<2?1:.8,a=(i-.5)*Math.PI/24;
      return [-Math.sin(a)*r,Math.cos(a)*r];
    });
    case 'drop':return [[0,1.5],...Array.from({length:33},(_,i):XY=>{
      const a=(.74+i*1.52/32)*Math.PI;
      return [Math.cos(a),Math.sin(a)];
    })];
    case 'capsule':return Array.from({length:34},(_,i)=>{
      const a=(i%17)*Math.PI/16;
      return i<17?[1+Math.sin(a),-Math.cos(a)]:[-1-Math.sin(a),Math.cos(a)];
    });
  }
}
/** Fit the complete profile, including off-centre peaks, to the nominal XY box. */
function fitXY(paths:V3[][],p:Primitive):V3[][]{
  const pts=paths.flat();
  const fit=(axis:0|1,size:number)=>{
    const coords=pts.map(pt=>pt[axis]);
    const lo=Math.min(...coords),hi=Math.max(...coords);
    return (n:number)=>((n-lo)/(hi-lo)-.5)*size;
  };
  const x=fit(0,p.width),y=fit(1,p.length);
  return paths.map(path=>path.map(([u,v,h])=>[x(u),y(v),h]));
}
export const solidFacets=(p:Primitive):V3[][]|undefined=>{
  if(hasDetails(p))return detailFacets(p);
  if(p.kind==='imported'&&p.source&&p.source.format!=='step')return localFacets(p,p.source);
  const w=p.width/2,d=p.length/2,h=p.height;
  if(p.kind==='pyramid'||p.kind==='pointStar'||p.kind==='frustum'){
    const r:V3[]=p.kind==='pointStar'?Array.from({length:10},(_,i)=>{
      const a=i*Math.PI/5,s=i%2?.46:1;
      return [-w*Math.sin(a)*s,d*Math.cos(a)*s,0];
    }):[[-w,-d,0],[w,-d,0],[w,d,0],[-w,d,0]];
    const cap:V3[]=r.map(([x,y])=>[x*.58,y*.58,h]);
    const sides=r.map((a,i):V3[]=>{
      const j=(i+1)%r.length;
      return p.kind==='frustum'?[a,r[j],cap[j],cap[i]]:[a,r[j],[0,0,h]];
    });
    return fitXY([[...r].reverse(),...sides,...(p.kind==='frustum'?[cap]:[])],p);
  }
  if(p.kind==='crystal'){
    const lower:V3[]=[],upper:V3[]=[],faces:V3[][]=[];
    for(let i=0;i<10;i++){
      const a=Math.PI*i/5;
      (i%2?upper:lower).push([w*Math.cos(a),d*Math.sin(a),h*(.5+(i%2?1:-1)/Math.sqrt(20))]);
    }
    for(let i=0;i<5;i++){
      const j=(i+1)%5;
      faces.push([[0,0,h],upper[i],upper[j]],[[0,0,0],lower[j],lower[i]],
        [lower[i],lower[j],upper[i]],[upper[i],lower[j],upper[j]]);
    }
    return fitXY(p.flip?faces.map(face=>face.map(([x,y,z]):V3=>[-x,y,z]).reverse()):faces,p);
  }
};
export const frontKinds=['roundRoof','quarter','trapezoid'];
