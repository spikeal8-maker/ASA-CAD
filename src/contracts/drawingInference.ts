import type {DraftEntity,Point} from './drafting';
import {supported,port,type DrawingRule,type Port} from './drawingRules';

export function inferRules(list:DraftEntity[],existing:DrawingRule[]=[]){
  const rules=[...existing];
  const known=new Set(rules.map(r=>JSON.stringify([r.kind,r.ids,r.ports])));
  function include(r:DrawingRule){
    const key=JSON.stringify([r.kind,r.ids,r.ports]);
    if(!known.has(key)){rules.push(r);known.add(key);}
  }
  const ends:{e:DraftEntity;at:Port;p:Point}[]=[];
  for(const e of list.filter(supported)){
    const [a,b]=e.points;
    if(e.type==='line'){
      if(Math.abs(a[0]-b[0])<1e-6)include({kind:'vertical',ids:[e.id]});
      if(Math.abs(a[1]-b[1])<1e-6)include({kind:'horizontal',ids:[e.id]});
    }
    if(e.type!=='circle')for(const at of ['a','b'] as const){
      const p=port(e,at);
      const neighbors=ends.filter(f=>f.e.id!==e.id&&(f.e.layer??'Основной')===(e.layer??'Основной')&&
        Math.hypot(f.p[0]-p[0],f.p[1]-p[1])<1e-5);
      if(neighbors.length){
        const f=neighbors[0];
        include({kind:'coincident',ids:[f.e.id,e.id],ports:[f.at,at]});
        for(const n of neighbors){
          if(e.type===n.e.type)continue;
          const [line,arc]=e.type==='line'?[e,n.e]:[n.e,e];
          const [[x,y],[u,v]]=line.points,[o]=arc.points;
          const [dx,dy]=[u-x,v-y],rx=p[0]-o[0],ry=p[1]-o[1];
          if(Math.abs(dx*rx+dy*ry)<.001*Math.hypot(dx,dy)*Math.hypot(rx,ry))
            include({kind:'tangent',ids:[line.id,arc.id]});
        }
      }
      ends.push({e,at,p});
    }
  }
  return rules;
}