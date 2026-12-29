import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import type { ChangeInput } from '../../contracts/sketchChanges';
import { dist, eps } from '../SketchShapeMath';
import { addCoincidentConstraint } from './SketchCoincidentConstraintOwner';
import { addLinePairConstraint } from './SketchLinePairConstraintOwner';
import { requireSketchEntity } from './SketchCommandHandlerShared';

export function changeRelations(part:CadPartDocument,s:CadSketch,input:ChangeInput,
  replaced:Set<CadSketchEntityId>,added:CadSketchEntityId[],warnings:string[]){
  if(!replaced.size)return;
  const affected=part.constraints.filter(c=>c.entityIds.some(id=>replaced.has(id)));
  const dims=part.dimensions.filter(d=>d.entityIds.some(id=>replaced.has(id)));
  const axes=affected.filter(c=>c.type==='horizontal'||c.type==='vertical');
  const remove=(drop:typeof affected)=>{
    const ids=new Set(drop.map(c=>c.id));
    s.constraintIds=s.constraintIds.filter(id=>!ids.has(id));
    part.constraints=part.constraints.filter(c=>!ids.has(c.id));
  };
  if(input.mode==='sketch.toSpline'){
    if(dims.length||affected.some(c=>c.type!=='coincident'))throw Error('Снимите ограничения формы и размеры ломаной');
    remove(affected);
    const sequence=[...replaced,...added];
    for(let i=1;i<sequence.length;i++)
      addCoincidentConstraint(part,s.id,[{entityId:sequence[i-1],point:'b'},{entityId:sequence[i],point:'a'}]);
  }
  if(input.mode==='sketch.rotate'){
    const turns=input.values.angle/90;
    if(Math.abs(turns-Math.round(turns))<1e-10){
      if(Math.round(turns)%2!==0){
        for(const c of axes)c.type=c.type==='horizontal'?'vertical':'horizontal';
        for(const d of dims)if(d.type==='horizontal'||d.type==='vertical')
          d.type=d.type==='horizontal'?'vertical':'horizontal';
      }
    }else{
      if(dims.some(d=>d.type==='horizontal'||d.type==='vertical'))throw Error('Поверните копию или снимите проекционные размеры');
      if(!axes.length)return;
      remove(axes);
      const first=axes[0];
      for(const c of axes.slice(1)){
        const [x,y]=[first.entityIds[0],c.entityIds[0]];
        const type=first.type===c.type?'parallel':'perpendicular';
        if(!affected.some(r=>r.type===type&&r.entityIds.includes(x)&&r.entityIds.includes(y)))
          addLinePairConstraint(part,s.id,type,x,y);
      }
      warnings.push('Горизонтали и вертикали сняты. Взаимные направления сохранены');
    }
  }
  if(input.mode==='sketch.stretch'){
    if(affected.some(c=>!['coincident','horizontal','vertical'].includes(c.type)))
      throw Error('Снимите ограничения формы до деформации');
    for(const c of axes){
      const e=requireSketchEntity(s,c.entityIds[0]),i=c.type==='horizontal'?1:0;
      if(e.type==='line'&&Math.abs(e.data.from[i]-e.data.to[i])>eps)
        throw Error('Рамка нарушает горизонтальность или вертикальность');
    }
    for(const d of dims){
      const e=requireSketchEntity(s,d.entityIds[0]);
      if(d.entityIds.length!==1||e.type!=='line'||d.type==='angular')throw Error('Снимите связанный размер');
      const {from,to}=e.data;
      if(d.type==='linear')d.value=dist(from,to);
      if(d.type==='horizontal'||d.type==='vertical'){
        const i=d.type==='horizontal'?0:1;
        d.value=Math.abs(from[i]-to[i]);
        if(d.value<=eps)throw Error('Проекционный размер стал нулевым');
      }
    }
  }
}
