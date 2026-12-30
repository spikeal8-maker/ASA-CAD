import type { DraftEntity, DraftGeometry, Point } from './drafting';

export interface SectionLayout {
  axis:0|1|2;
  offset:number;
  origin:Point;
  flip:boolean;
  letter:string;
  reference:boolean;
  /** Centre of the original projection in drawing coordinates. */
  anchor?:Point;
  /** XY cutting line at z=0. Each following pair is a parallel step. */
  trace?:Point[];
  inclination?:number;
  hatch:boolean;
  angle:number;
  pitch:number;
}
export interface SectionBinding {
  layout:SectionLayout;
  part:{id:string;documentId:string;revision:number};
  owner:string;
  scale:number;
  signature:string;
}

function coordinate(p:Point){
  return Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
}
export function checkSectionLayout(l:SectionLayout){
  if(!l||![0,1,2].includes(l.axis)||!Number.isFinite(l.offset)||!coordinate(l.origin)||
    l.anchor!==undefined&&(!l.reference||!coordinate(l.anchor))||
    [l.flip,l.reference,l.hatch].some(v=>typeof v!=='boolean')||
    !Number.isFinite(l.angle)||Math.abs(l.angle)>180||!Number.isFinite(l.pitch)||l.pitch<.5||l.pitch>50||
    typeof l.letter!=='string'||!/^[А-ЯЁA-Z]{1,2}$/.test(l.letter))
    throw Error('Проверьте координаты, букву, угол и шаг штриховки от 0,5 до 50 мм.');
  if(l.inclination!==undefined&&(!l.trace||!Number.isFinite(l.inclination)||Math.abs(l.inclination)>=90))
    throw Error('Задайте наклон от −90° до 90° без крайних значений.');
  if(l.trace===undefined)return;
  if(l.axis!==1||!Array.isArray(l.trace)||l.trace.length<2||l.trace.length>16||l.trace.length%2||
    !l.trace.every(coordinate))throw Error('Для линии сечения задайте от 1 до 8 пар точек X Y.');
  const [a,b]=l.trace,dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
  if(d<1e-5)throw Error('Начало и конец линии сечения совпадают.');
  for(let i=2;i<l.trace.length;i++){
    const p=l.trace[i-1],q=l.trace[i],x=q[0]-p[0],y=q[1]-p[1];
    const u=(x*dx+y*dy)/d,v=(y*dx-x*dy)/d;
    if(i%2?u<1e-5||Math.abs(v)>1e-5:Math.abs(u)>1e-5||Math.abs(v)<1e-5)
      throw Error('Ступени ведите вдоль первой линии в одном направлении с перпендикулярными переходами.');
  }
}

export function checkSectionGroups(entities:DraftEntity[]){
  const groups=new Map<string,DraftEntity[]>();
  for(const g of entities){
    if(g.sectionKey===undefined&&g.sectionView===undefined)continue;
    if(typeof g.sectionKey!=='string'||!g.sectionKey||g.sectionKey.length>128)throw Error('Не указан ключ сечения.');
    const list=groups.get(g.sectionKey)??[];
    list.push(g);groups.set(g.sectionKey,list);
  }
  for(const [key,items] of groups){
    const {binding:v}=checkedSection(items,key);
    checkSectionLayout(v.layout);
    if(!v.part||!Number.isSafeInteger(v.part.revision)||v.part.revision<0||
       !Number.isFinite(v.scale)||v.scale<=0||[v.owner,v.part.id,v.part.documentId].some(s=>typeof s!=='string'||s.length>256))
      throw Error('Неверные данные связи сечения.');
  }
}

/** Object key order can change during server storage. Preserve array order.
 * The stamp covers all generated primitives, including layer and lettering,
 * but not their application-assigned IDs. Manual changes prevent replacement. */
export function sectionSignature(items:readonly DraftGeometry[]){
  let a=2166136261,b=5381;
  const text=JSON.stringify(items.map(item=>{
    const {id,sectionKey,sectionView,...geometry}=item as DraftEntity;
    return geometry;
  }),(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  for(let i=0;i<text.length;i++){
    a=Math.imul(a^text.charCodeAt(i),16777619);
    b=Math.imul(b,33)^text.charCodeAt(i);
  }
  return items.length+'-'+(a>>>0)+'-'+(b>>>0);
}

export function checkedSection(list:readonly DraftEntity[],key:string){
  const group=list.filter(e=>e.sectionKey===key);
  const binding=group[0]?.sectionView;
  if(!binding||group.slice(1).some(e=>e.sectionView)||binding.signature!==sectionSignature(group))
    throw Error('Изменяйте сечение целиком. Для правки отдельных линий выберите «Разрушить сечение».');
  return {binding,group};
}

export function bindSection(items:DraftGeometry[],key:string,binding:Omit<SectionBinding,'signature'>){
  const signature=sectionSignature(items);
  return items.map((g,i)=>({...g,sectionKey:key,...(!i?{sectionView:{...binding,signature}}:{})}));
}
