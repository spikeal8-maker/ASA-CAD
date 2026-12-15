import type { Point } from '../../../contracts/drafting';
import type { DrawingLoop } from '../../../application/DrawingContours';
import { loopBox } from '../../../application/DrawingSolid';

export const mm=(n:number)=>Number(n.toFixed(4)).toLocaleString('ru-RU',{maximumFractionDigits:4});
export function size(loop:DrawingLoop){
  const b=loopBox(loop);
  return mm(b.width)+' × '+mm(b.height);
}
export function ContourDiagram({loops,outer,holes,excluded,choose,selected,cuts}:{
  cuts?:import('../../../application/DrawingCuts').DrawingCuts;
  selected?:Map<DrawingLoop,string>;loops:DrawingLoop[];outer?:DrawingLoop;holes:DrawingLoop[];excluded:Point[][];choose:(item:DrawingLoop)=>void;
}){
  let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;
  for(const path of [...loops.map(c=>c.loop.outline),...excluded])for(const [a,b] of path){
    x=Math.min(x,a);y=Math.min(y,b);r=Math.max(r,a);t=Math.max(t,b);
  }
  if(!Number.isFinite(x))return <div>Нет контуров</div>;
  const pad=Math.max(1,r-x,t-y)*.08;
  return <svg viewBox={[x-pad,-t-pad,r-x+2*pad,t-y+2*pad].join(' ')} aria-label="Контуры чертежа">
    <g transform="scale(1 -1)">
      {loops.map((c,i)=><polygon key={i} points={c.loop.outline.join(' ')} vectorEffect="non-scaling-stroke"
        onClick={()=>choose(c)} className={(selected?selected.has(c):outer===c)?'outer':holes.includes(c)?cuts?.has(c)?'hole pocket':'hole':'unused'}>
        <title>Контур {i+1} · {size(c)} мм</title>
      </polygon>)}
      {excluded.map((edge,i)=><polyline key={i} points={edge.join(' ')} vectorEffect="non-scaling-stroke" />)}
    </g>
    {selected&&[...selected].map(([l,name])=>{
      const b=loopBox(l);
      return <text key={name} x={b.x+b.width/2} y={-b.y-b.height-pad*.18} fill="#075a9c"
        fontSize={pad*.6} textAnchor="middle" pointerEvents="none">{name} · № {loops.indexOf(l)+1}</text>;
    })}
  </svg>;
}
