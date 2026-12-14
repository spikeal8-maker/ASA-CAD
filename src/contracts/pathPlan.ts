import {angle,distance,polar,validateGeometry,type Point,type DraftGeometry as G,type DraftAnchor} from './drafting';
import {add,corner} from './curveBase';

export const stepNames={line:'Длина и угол',delta:'Приращения',arc:'Дуга',x:'До X от базы',y:'До Y от базы',close:'Замкнуть'};
export type Step={kind:keyof typeof stepNames;u:number;v:number;radius:number;equal?:number;heading?:number};
export type PathPlan={kind:'path';origin:Point;steps:Step[];anchor?:DraftAnchor};
const rad=Math.PI/180;
export function buildPath(plan:PathPlan,base:Point=[0,0]){
  const first=add(base,plan.origin);
  const out:G[]=[];
  let end=first,direction:number|undefined;
  if(!plan.steps.length||plan.steps.length>250)throw Error('В контуре должно быть от 1 до 250 участков');
  for(const [i,s] of plan.steps.entries()){
    const {kind,v,heading,equal}=s;
    const master=equal===undefined?undefined:plan.steps[equal];
    if(equal!==undefined&&(!Number.isInteger(equal)||equal>=i||!master||master.equal!==undefined||
      (kind==='arc')!==(master.kind==='arc')||kind!=='arc'&&!master.radius))throw Error('Проверьте ссылку на радиус');
    const u=master&&kind==='arc'?master.u:s.u,radius=master&&kind!=='arc'?master.radius:s.radius;
    if(!Object.hasOwn(stepNames,kind)||![u,v,radius].every(Number.isFinite)||radius<0)
      throw Error('Проверьте параметры участка '+(i+1));
    if(kind==='arc'){
      const entry=heading===undefined?direction:heading*rad;
      if(!(u>0&&Math.abs(v)>1e-6&&Math.abs(v)<360)||entry===undefined||!Number.isFinite(entry)||radius)
        throw Error('Для дуги задайте радиус, поворот до 360° и начальную касательную');
      const o=polar(end,u,entry+Math.sign(v)*Math.PI/2);
      const next=polar(o,u,angle(o,end)+v*rad);
      out.push({type:'arc',points:v>0?[o,end,next]:[o,next,end],style:'main'});
      direction=entry+v*rad;end=next;continue;
    }
    if(kind==='line'&&u<=0||kind==='close'&&i!==plan.steps.length-1)
      throw Error('Укажите положительную длину и замыкайте только последний участок');
    const next:Point=kind==='close'?first:kind==='line'?polar(end,u,v*rad):
      kind==='x'?[first[0]+u,end[1]]:kind==='y'?[end[0],first[1]+u]:add(end,[u,v]);
    const line:G={type:'line',points:[end,next],style:'main'};
    if(distance(end,next)<1e-5)throw Error('Нулевая длина участка '+(i+1));
    if(radius){
      const prev=out.pop();
      if(prev?.type!=='line')throw Error('Скругление требует двух смежных прямых сторон');
      const [a,b,arc]=corner(prev,line,end,radius,true);
      out.push(a,arc,b);
    }else out.push(line);
    direction=angle(end,next);end=next;
  }
  for(const g of out)validateGeometry(g);
  return out;
}