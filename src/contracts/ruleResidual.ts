import type {Point,DraftEntity} from './drafting';
import {port,ruleNames,type DrawingRule} from './drawingRules';

const v=(p:Point,q:Point):Point=>[q[0]-p[0],q[1]-p[1]];
const d=(p:Point,q:Point)=>Math.hypot(...v(p,q));
const unit=(e:DraftEntity):Point=>{
  const [a,b]=e.points;
  const [x,y]=v(a,b),l=d(a,b);
  return [x/l,y/l];
};
const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0];
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1];
const lineDist=(e:DraftEntity,p:Point)=>cross(unit(e),v(e.points[0],p));
const size=(e:DraftEntity)=>d(e.points[0],e.points[1]);

function error(r:DrawingRule,[a,b,c]:DraftEntity[]){
  const [p,q]=a.points;
  const val=r.value!;
  const point=()=>port(a,r.ports![0]),other=()=>port(b,r.ports![1]);
  switch(r.kind){
    case 'length':case 'radius':return size(a)-val;
    case 'diameter':return 2*size(a)-val;
    case 'dx':return Math.abs(q[0]-p[0])-val;
    case 'dy':return Math.abs(q[1]-p[1])-val;
    case 'horizontal':return q[1]-p[1];
    case 'vertical':return q[0]-p[0];
    case 'fixed':return Math.max(...a.points.map((x,i)=>d(x,r.lock![i])));
    case 'parallel':return cross(unit(a),unit(b));
    case 'perpendicular':return dot(unit(a),unit(b));
    case 'angle':{
      const t=val*Math.PI/180;
      return Math.hypot(cross(unit(a),unit(b))-Math.sin(t),dot(unit(a),unit(b))-Math.cos(t));
    }
    case 'equal':return size(a)-size(b);
    case 'coincident':return d(point(),other());
    case 'pointOnCurve':return lineDist(b,point());
    case 'concentric':return d(p,b.points[0]);
    case 'symmetric':return Math.hypot(dot(unit(c),v(point(),other())),lineDist(c,point())+lineDist(c,other()));
    case 'tangent':{
      if(a.type==='line')return Math.abs(lineDist(a,b.points[0]))-size(b);
      if(b.type==='line')return Math.abs(lineDist(b,p))-size(a);
      const l=d(p,b.points[0]);
      return Math.min(Math.abs(l-size(a)-size(b)),Math.abs(l-Math.abs(size(a)-size(b))));
    }
  }
}

export function verifyRules(list:DraftEntity[],rules:DrawingRule[]){
  const byId=new Map(list.map(e=>[e.id,e]));
  for(const r of rules){
    if(r.off)continue;
    const value=error(r,r.ids.map(id=>byId.get(id)!));
    if(!Number.isFinite(value)||Math.abs(value)>1e-5)
      throw Error('Нарушена связь «'+ruleNames[r.kind]+'». Измените управляющий размер или отключите ограничение.');
  }
}