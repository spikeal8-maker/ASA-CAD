import type {CadSketchEntityId as Id} from './ids';
import type {CadPartSketchCollections,CadPoint2 as P,CadSketch,CadSketchEntity as Entity} from './sketch';

export type PatternMode='sketch.patternGrid'|'sketch.patternCircle';
export function isPatternMode(value:string):value is PatternMode {
  return value==='sketch.patternGrid'||value==='sketch.patternCircle';
}

/** The first position is the source. Grid order: row, column, source.
 * Circular order: angular index, source. The stored ids survive recomputation. */
export interface SketchPattern {
  id:string;
  mode:PatternMode;
  anchor:P;
  values:Record<string,number>;
  sources:Id[];
  copies:Id[];
}
type Sketch=CadSketch & {patterns?:SketchPattern[]};
type Definition=Omit<SketchPattern,'id'|'copies'>;
type Part=Pick<CadPartSketchCollections,'constraints'|'dimensions'>;
type Placement={key:string;source:Id;angle:number;map:(p:P)=>P};

export function patternCopyIds(sketch:Sketch):Set<Id>{
  return new Set(sketch.patterns?.flatMap(p=>p.copies));
}

export function patternPlacements({mode,anchor:o,values:v,sources}:Definition):Placement[]{
  const grid=mode==='sketch.patternGrid';
  if(!isPatternMode(mode)||!Array.isArray(o)||o.length!==2||!o.every(Number.isFinite)
    ||!v||typeof v!=='object'||Array.isArray(v)||!Object.values(v).every(Number.isFinite))
    throw Error('Проверьте параметры массива');
  const required=grid?['cols','rows','dx','dy']:['count','angle'];
  if(required.some(k=>!Number.isFinite(v[k]))||Object.keys(v).length!==required.length)
    throw Error('Проверьте параметры массива');
  if(!Array.isArray(sources)||!sources.length||new Set(sources).size!==sources.length)
    throw Error('Укажите уникальные исходные кривые массива');
  if(grid){
    if(![v.cols,v.rows].every(n=>Number.isInteger(n)&&n>=1)
      ||v.cols>1&&Math.abs(v.dx)<1e-6||v.rows>1&&Math.abs(v.dy)<1e-6)
      throw Error('Проверьте количество и ненулевой шаг');
  }else if(Math.abs(v.angle)<1e-6||Math.abs(v.angle)>360)throw Error('Размах должен быть до 360° включительно');
  const n=grid?v.cols*v.rows:v.count;
  if(!Number.isInteger(n)||n<2||n>100||(n-1)*sources.length>512)
    throw Error('Нужно от 2 до 100 позиций и не более 512 новых кривых');
  const items:Placement[]=[];
  for(let i=1;i<n;i++){
    const row=grid?Math.floor(i/v.cols):0,col=grid?i%v.cols:i;
    const angle=grid?0:i*v.angle*Math.PI/180/(Math.abs(v.angle)===360?n:n-1);
    const c=Math.cos(angle),s=Math.sin(angle);
    const map=([x,y]:P):P=>grid?[x+col*v.dx,y+row*v.dy]:
      [o[0]+c*(x-o[0])-s*(y-o[1]),o[1]+s*(x-o[0])+c*(y-o[1])];
    for(const source of sources)items.push({source,key:row+':'+col+':'+source,angle,map});
  }
  return items;
}

export function patternEntity(src:Entity,id:Id,{angle,map}:Placement):Entity {
  if(src.type==='line')return {id,type:'line',data:{...src.data,from:map(src.data.from),to:map(src.data.to)}};
  const center=map(src.data.center);
  if(src.type==='circle')return {id,type:'circle',data:{...src.data,center}};
  const tau=Math.PI*2,startAngle=angle?((src.data.startAngle+angle)%tau+tau)%tau:src.data.startAngle;
  return {id,type:'arc',data:{...src.data,center,startAngle,endAngle:startAngle+(src.data.endAngle-src.data.startAngle)}};
}

function order(sketch:Sketch,path:string,part?:Part){
  const patterns=sketch.patterns;
  if(!Array.isArray(patterns)||patterns.length>256)throw Error(path+': допустимо до 256 массивов');
  const index=new Map(sketch.entities.map((e,i)=>[e.id,i]));
  const names=new Set<string>(),owners=new Map<Id,SketchPattern>();
  const slots=new Map<SketchPattern,Placement[]>();
  if(index.size!==sketch.entities.length)throw Error(path+': повтор идентификаторов в эскизе');
  for(const p of patterns){
    if(!p||typeof p.id!=='string'||!p.id.startsWith('pattern_')||p.id.length>120||names.has(p.id))
      throw Error(path+': неверный идентификатор массива');
    names.add(p.id);
    const plan=patternPlacements(p);
    if(!Array.isArray(p.copies)||p.copies.length!==plan.length)
      throw Error(path+': число копий не соответствует параметрам массива');
    slots.set(p,plan);
    for(const [i,id] of p.copies.entries()){
      const source=index.get(plan[i].source),copy=index.get(id);
      if(source===undefined)throw Error('Сначала измените или разорвите связь зависимого массива');
      if(copy===undefined||owners.has(id)||sketch.entities[source].type!==sketch.entities[copy].type)
        throw Error('Проверьте ссылки и типы копий массива');
      owners.set(id,p);
    }
  }
  if(part&&(part.constraints.some(c=>c.entityIds.some(id=>owners.has(id)))||
     part.dimensions.some(d=>d.entityIds.some(id=>owners.has(id)))))
    throw Error('Размер или ограничение нужно задать на исходном объекте массива');
  const done=new Set<SketchPattern>(),inPath=new Set<SketchPattern>();
  function visit(p:SketchPattern){
    if(done.has(p))return;
    if(inPath.has(p))throw Error('Циклическая зависимость массивов эскиза');
    inPath.add(p);
    for(const source of p.sources){
      const parent=owners.get(source);
      if(parent)visit(parent);
    }
    inPath.delete(p);done.add(p);
  }
  for(const p of patterns)visit(p);
  return {index,slots,done};
}

export function validateSketchPatterns(sketch:Sketch,path='Эскиз',part?:Part):void{
  if(sketch.patterns!==undefined)order(sketch,path,part);
}

/** Source patterns precede any pattern built from their copies. */
export function orderedPatterns(sketch:Sketch){
  return order(sketch,'Эскиз').done;
}

/** Rebuild using the supplied coordinates, including solver results if present.
 * Never mutate shared entity objects. A failed rebuild leaves the sketch intact. */
export function refreshSketchPatterns(sketch:Sketch):boolean{
  if(!sketch.patterns?.length)return false;
  const {index,slots,done}=order(sketch,'Эскиз');
  const entities=[...sketch.entities];
  let changed=false;
  for(const pattern of done){
    const placements=slots.get(pattern)!;
    for(const [i,id] of pattern.copies.entries()){
      const placement=placements[i],source=entities[index.get(placement.source)!];
      const slot=index.get(id)!,next=patternEntity(source,id,placement);
      const values=next.type==='line'?[...next.data.from,...next.data.to]:next.data.center;
      if(!values.every(Number.isFinite))throw Error('Проверьте шаг и центр массива');
      if(JSON.stringify(entities[slot].data)!==JSON.stringify(next.data)){
        entities[slot]=next;changed=true;
      }
    }
  }
  if(changed)sketch.entities=entities;
  return changed;
}
