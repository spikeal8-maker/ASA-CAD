import {createCadId} from '../contracts/ids';
import {construct,constructionTools,makesBody} from '../contracts/construction';
import {solidSource} from '../contracts/construction/solids';
import {ruleSlots} from '../contracts/construction/hardware';
import {validateObjects,type Item,type Block} from '../contracts/objects';
import type {Construction} from '../contracts/construction';

export function plastic(items:Item[],rule:Construction){
  const result:{item:Block;values:string[];warnings:string[]}[]=[];
  if(rule.tool!=='plasticRule')throw Error('Выберите правило для пластика');
  construct(rule.tool,rule.values);
  for(const item of items){
    const c=item.construction;
    if(!c||!item.shape||item.locked||item.hidden||item.shape.cut)continue;
    const slots=ruleSlots.plasticRule[c.tool];
    if(!Array.isArray(slots))continue;
    const values=[...c.values],warnings:string[]=[];
    for(const [j,i] of slots.entries())if(i>=0){
      const target=rule.values[j];
      if(+values[i].replace(',','.')!==+target.replace(',','.'))warnings.push('Толщина '+values[i]+' → '+target+' мм');
      values[i]=target;
    }
    result.push({item,values,warnings});
  }
  return result;
}
export function assignRule(items:Item[],rule:Construction){
  const rows=plastic(items,rule);
  if(!rows.length)throw Error('Нужны стенки, рёбра или защёлки');
  return items.map(o=>{
    const row=rows.find(r=>r.item===o);
    if(!row||!row.warnings.length)return o;
    const tool=row.item.construction!.tool,values=row.values;
    const next=solidSource(construct(tool,values)),prior=solidSource(construct(tool,row.item.construction!.values));
    const s=row.item.shape;
    // Do not silently restore edited mesh vertices or resize the part.
    if(s.angle||s.basis||s.deform||s.flip||s.width!==prior.shape.width||s.height!==prior.shape.height||
      s.length!==prior.shape.length||JSON.stringify(s.source)!==JSON.stringify(prior.shape.source))
      throw Error('Фигура «'+o.name+'» изменена вручную. Сначала проверьте её размеры.');
    const shape={...next.shape,x:next.shape.x+s.x-prior.shape.x,y:next.shape.y+s.y-prior.shape.y};
    return {...row.item,shape,z:next.z+row.item.z-prior.z,construction:{tool,values}};
  });
}

export function nest(items:Item[],width:number,height:number,gap:number){
  if(![width,height,gap].every(Number.isFinite)||width<=0||height<=0||gap<0||Math.max(width,height)>100000)
    throw Error('Проверьте размер листа и зазор');
  let x=gap,y=gap,row=0;
  const rows=items.flatMap(item=>{
    const s=item.shape;
    if(!s||s.cut||item.hidden||s.deform||s.basis||s.angle||s.flip||
      !(s.kind==='box'&&!s.radius||['board','sheet','unbend','flatSheet'].includes(item.construction?.tool??'')))return [];
    return [{item,w:s.width,h:s.length,t:s.height}];
  }).sort((a,b)=>b.h-a.h);
  if(!rows.length)throw Error('Нужны плоские прямоугольные заготовки вдоль XY');
  return rows.map(({item,w,h,t})=>{
    if(t!==rows[0].t)throw Error('Разложите заготовки разной толщины на отдельных листах');
    if(x+w+gap>width){y+=row+gap;x=gap;row=0;}
    if(x+w+gap>width||y+h+gap>height)throw Error('Недостаточно места для «'+item.name+'»');
    const cell={name:item.name,x,y,w,h};x+=w+gap;row=Math.max(row,h);
    return cell;
  });
}

// Portable declarative CAD scripts only. No eval, external URLs, network,
// imported code or filesystem access. Each node may use earlier values.
export function program(text:string){
  if(text.length>24000)throw Error('Максимальный размер сценария 24 000 знаков');
  const spec=JSON.parse(text);
  if(!spec||!Array.isArray(spec.bodies)||spec.bodies.length<1||spec.bodies.length>12||
     spec.nodes!==undefined&&!Array.isArray(spec.nodes)||(spec.nodes??[]).length>80)
    throw Error('Нужно от 1 до 12 тел и не более 80 узлов');
  const data=new Map<string,number>();
  const resolve=(v:unknown):number=>{
    const n=typeof v==='string'?data.get(v):v;
    if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e6)throw Error('Проверьте число или ссылку на узел '+String(v));
    return n;
  };
  for(const node of spec.nodes??[]){
    if(!Array.isArray(node)||![2,4].includes(node.length)||typeof node[0]!=='string'||!/^\w{1,32}$/.test(node[0])||data.has(node[0]))
      throw Error('Проверьте имя узла и его входы');
    const [key,v,op,rhs]=node;
    const a=resolve(v),b=node.length===4?resolve(rhs):0;
    data.set(key,resolve(node.length===2?a:op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:op==='/'?a/b:NaN));
  }
  const items:Block[]=spec.bodies.map((row:unknown)=>{
    if(!Array.isArray(row)||typeof row[0]!=='string'||!makesBody(row[0])||row[0].startsWith('cut'))
      throw Error('Нужна команда создания тела');
    const tool=row[0];
    const values=row.slice(1).map(v=>{
      if(typeof v!=='string')return String(resolve(v));
      return v.replace(/\$(\w+)/g,(_,name)=>String(resolve(name)));
    });
    const geometry=solidSource(construct(tool,values));
    return {...geometry,construction:{tool,values},color:'#327eae',name:constructionTools[tool].title,id:createCadId('object')};
  });
  validateObjects(items);
  return {items,data};
}
