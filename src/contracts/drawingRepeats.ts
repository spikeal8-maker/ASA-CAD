import type {CadDraftId} from './ids';
import type {DrawingState} from './drawingRules';
import type {Point,DraftEntity} from './drafting';

export type Layout={kind:'grid';nx:number;ny:number;x:number;y:number}|
  {kind:'polar';ox:number;oy:number;count:number;sweep:number};
export interface RepeatFeature {
  layout:Layout;
  sources:CadDraftId[];
  copies:CadDraftId[][];
}
export type RepeatAction={op:'repeat';sources:CadDraftId[];layout:Layout}|
  {op:'revise';id:CadDraftId;layout?:Layout};

export function positions(l:Layout,n:number){
  const count=l.kind==='grid'?l.nx*l.ny:l.count;
  if(!Number.isInteger(count)||count<2||n<1||(count-1)*n>500)throw Error('В массиве допустимо от 1 до 500 копий');
  if(l.kind==='grid'){
    if(!Number.isInteger(l.nx)||!Number.isInteger(l.ny)||l.nx<1||l.ny<1||
      !Number.isFinite(l.x)||!Number.isFinite(l.y)||l.nx>1&&!l.x||l.ny>1&&!l.y)
      throw Error('Проверьте число строк, столбцов и ненулевой шаг');
  }else if(l.kind!=='polar'||![l.ox,l.oy,l.sweep].every(Number.isFinite)||!l.sweep||Math.abs(l.sweep)>360)
    throw Error('Проверьте центр и угол массива');
  return count;
}
export function place(p:Point,l:Layout,i:number):Point{
  if(l.kind==='grid')return [p[0]+(i%l.nx)*l.x,p[1]+Math.floor(i/l.nx)*l.y];
  const a=i*l.sweep*Math.PI/180/(Math.abs(l.sweep)===360?l.count:l.count-1);
  const x=p[0]-l.ox,y=p[1]-l.oy;
  return [l.ox+x*Math.cos(a)-y*Math.sin(a),l.oy+x*Math.sin(a)+y*Math.cos(a)];
}
export const repeatable=(e:DraftEntity)=>['line','arc','circle','point','polygon','polyline'].includes(e.type);
export function generated(state:DrawingState){
  return new Set(state.repeats?.flatMap(f=>f.copies.flat()));
}
export function evaluateRepeats(state:DrawingState,update=false){
  if(!state.repeats)return;
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  const pending=generated(state);
  const occupied=new Set(state.patterns?.flatMap(p=>p.rows.flat()));
  if(state.equations?.rules.some(r=>r.ids.some(id=>pending.has(id)||occupied.has(id))))
    throw Error('Задайте ограничение на образце, а не на копии или связанном профиле');
  for(const {sources,copies,layout} of state.repeats){
    if(copies.length!==positions(layout,sources.length)-1||new Set(sources).size!==sources.length||
      sources.some(id=>pending.has(id)||!byId.has(id)||!repeatable(byId.get(id)!)||occupied.has(id)))
      throw Error('Проверьте образец и порядок построения массивов');
    for(const [i,row] of copies.entries()){
      if(row.length!==sources.length)throw Error('Неверный состав массива');
      for(const [j,id] of row.entries()){
        const source=byId.get(sources[j])!,target=byId.get(id);
        if(!pending.delete(id)||occupied.has(id)||!target||target.type!==source.type)throw Error('Потеряна связь массива');
        const points=source.points.map(p=>place(p,layout,i+1));
        if(update){
          target.points=points;
          if(source.type==='polygon')target.sides=source.sides;
        }else if(points.length!==target.points.length||target.sides!==source.sides||
          points.some(([x,y],k)=>Math.hypot(x-target.points[k][0],y-target.points[k][1])>1e-6))
          throw Error('Измените образец или разорвите связь массива');
      }
    }
  }
}