import {remapWalls} from './WallLinks';
import {guideOffsets,reflectedLayout,transformLayout} from './patternGuide';
import type { Item, Collection } from './objects';
import { createCadId } from './ids';
import { apply, checkPattern, compose, identity, minus, plus, spin, times, patternOffsets,
  type Basis, type V3, type Pattern } from './spatial';

const tidy=(v:V3)=>v.map(n=>+n.toFixed(9)||0) as V3;
const newId=()=>String(createCadId('object'));
export function rigid(item:Item,center:V3,matrix:Basis,shift:V3,copy=false,angleZ?:number):Item{
  const point=(v:V3)=>tidy(plus(plus(center,apply(matrix,minus(v,center))),shift));
  const id=copy?newId():item.id;
  if(item.children){
    const p=item.pattern;
    const pattern:Pattern|undefined=!p?undefined:p.kind==='linear'?{...p,step:apply(matrix,p.step)}:
      p.kind==='positions'?transformLayout(p,v=>apply(matrix,v)):
      {...p,origin:point(p.origin),axis:apply(matrix,p.axis)};
    const children=item.children.map(c=>rigid(c,center,matrix,shift,copy,angleZ));
    if(copy&&pattern?.kind==='positions'&&pattern.guide){
      const guide=pattern.guide,index=item.children.findIndex(c=>c.id===guide.body);
      if(index>=0)pattern.guide={...guide,body:children[index].id};
    }
    return {...item,id,...(pattern&&{pattern}),children};
  }
  const shape=item.shape;
  const [x,y,z]=point([shape.x,shape.y,item.z]);
  const pose=angleZ!==undefined&&!shape.basis?{angle:(shape.angle+angleZ)%360}:
    {basis:compose(matrix,shape.basis??identity)};
  return {...item,id,z,shape:{...shape,x,y,...pose}};
}

function retainIds(item:Item,old?:Item):Item{
  const id=old?.id??newId();
  if(!item.children)return {...item,id};
  return {...item,id,children:item.children.map((c,i)=>retainIds(c,old?.children?.[i]))};
}
export function regenerate(group:Collection,p:Pattern):Collection{
  checkPattern(p,p.count*p.stride);
  const source=group.children.slice(0,p.stride);
  function size(c:Item):number{return 1+(c.children?.reduce((n,t)=>n+size(t),0)??0);}
  if(source.length!==p.stride||source.reduce((n,t)=>n+size(t),0)*p.count>=600)
    throw Error('Слишком много элементов в массиве');
  const children=source.slice();
  const offsets=p.kind==='positions'?patternOffsets(p):undefined;
  for(let i=1;i<p.count;i++){
    const batch:Item[]=[];
    for(const seed of source){
      const duplicate=p.kind!=='circular'?rigid(seed,[0,0,0],identity,
        p.kind==='linear'?times(p.step,i):offsets![i-1],false,0):
        rigid(seed,p.origin,spin(p.axis,p.angle*i),[0,0,0],false,
          p.axis[2]===1&&p.axis[0]===0&&p.axis[1]===0?p.angle*i:undefined);
      batch.push(retainIds(duplicate,group.children[children.length+batch.length]));
    }
    children.push(...remapWalls(source,batch));
  }
  const name=/^По траектории × \d+$/.test(group.name)?'По траектории × '+p.count:group.name;
  return {...group,name,pattern:p,children};
}

/** Update only the editable source subtree and regenerate its parent patterns inside out. */
export function replaceSource(root:Item,id:string,fn:(source:Item)=>Item):Item{
  let found=false;
  function walk(c:Item):Item{
    if(c.locked)return c;
    if(c.id===id){found=true;return fn(c);}
    if(!c.children)return c;
    const children=c.children.map((v,i)=>c.pattern&&i>=c.pattern.stride?v:walk(v));
    if(children.every((v,i)=>v===c.children[i]))return c;
    const changed={...c,children};
    return c.pattern?regenerate(changed,c.pattern):changed;
  }
  const result=walk(root);
  if(!found)throw Error('Выберите исходную фигуру заново');
  return result;
}

export function mirrorPattern(p:Pattern,pivot:V3,factor:number,mirror?:'x'|'y'):Pattern{
  const reflect=([x,y,z]:V3):V3=>[mirror==='x'?-x:x,mirror==='y'?-y:y,z];
  if(p.kind==='linear')return {...p,step:times(reflect(p.step),factor)};
  if(p.kind==='positions')return mirror?reflectedLayout(p,v=>times(reflect(v),factor),factor):
    transformLayout(p,v=>times(v,factor),factor);
  return {...p,axis:times(reflect(p.axis),mirror?-1:1),origin:plus(pivot,times(reflect(minus(p.origin,pivot)),factor))};
}

export function layoutOf(p:Pattern):Pattern{
  if(p.kind==='positions'&&(p.route||p.guide?.kind==='rim'&&p.spacing||p.guide?.kind==='import'&&p.guide.arc)){
    const {route,guide,spacing,...layout}=p;
    return {...layout,layout:'points'};
  }
  if(p.kind!=='positions'||!p.guide)return p;
  const {guide,...layout}=p;
  return layout;
}

/** Template references target persistent root objects, never render ids.
 * Resolve templates before their followers and keep the follower's own seed. */
export function followPatterns(items:Item[],update=false){
  if(!items.some(c=>c.children&&(c.pattern?.templateId||c.pattern?.kind==='positions')))return;
  const index=new Map(items.map((item,i)=>[item.id,i]));
  for(const [i,item] of items.entries()){
    if(!item.children||item.pattern?.kind!=='positions'||item.pattern.templateId)continue;
    const p=item.pattern,g=p.guide;
    const body=g&&(items[index.get(g.body)??-1]??item.children.slice(0,p.stride).find(c=>c.id===g.body));
    const offsets=g?guideOffsets(g,body,p.count,p.spacing):p.offsets;
    if(update)items[i]=regenerate(item,{...p,offsets});
  }
  const visiting=new Set<number>(),done=new Set<number>();
  const visit=(i:number)=>{
    if(done.has(i))return;
    if(visiting.has(i))throw Error('Циклическая связь массивов по образцу');
    const item=items[i];
    if(!item.children||!item.pattern)throw Error('Укажите массив в качестве образца');
    const id=item.pattern.templateId;
    if(!id)return;
    const owner=index.get(id);
    if(owner===undefined)throw Error('Сначала разорвите связь зависимого массива с образцом');
    visiting.add(i);
    visit(owner);
    visiting.delete(i);done.add(i);
    if(update){
      const base=items[owner] as Collection;
      const next={...layoutOf(base.pattern!),stride:item.pattern.stride,templateId:id};
      items[i]=regenerate(item,next);
    }
  };
  for(const [i,item] of items.entries())if(item.children&&item.pattern?.templateId)visit(i);
}
