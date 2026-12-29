import {commitPartEdit,commitSourceObjects} from '../../application/CommitSourceObjects';
import {readBodyFile} from '../../application/BodyImport';
import {excludedOf,objectsOf,type Item} from '../../contracts/objects';
import type {FacetSource} from '../../contracts/importedBody';
import type {PartMaterial} from '../../contracts/partMaterial';
import {stepExchange} from '../exchange/StepExchange';
import {fresh,reshape} from '../vassalite/arrange';
import {binaryStl} from './binaryStl';
import {meshSource} from './FusionMeshExport';
import {selectionCenter} from './FusionBodyAction';
import {extents} from './SelectionGeometry';
import {modelPaths,patternOnPath} from './SelectionPath';
import type {EditContext} from './SelectionContext';
import {splitBody} from './SplitBody';

export type EditOptions={
  color:string;factor:number;material:PartMaterial|null;
  library?:PartMaterial[];axis:0|1|2;offset:number;
  operation:'union'|'common'|'cut';target:string;restore:boolean;
  primitive:'box'|'cylinder'|'sphere';path?:ReturnType<typeof modelPaths>[number];count:number;reverse:boolean;
  linked?:boolean;tail?:import('../../contracts/patternRoute').RoutePiece[];spacing?:number;
};
function tint(item:Item,color:string):Item{
  return item.children?{...item,color,children:item.children.map(i=>tint(i,color))}:{...item,color};
}

function smooth(source:FacetSource,strength:number):FacetSource{
  if(!Number.isFinite(strength)||strength<=0||strength>1)throw Error('Коэффициент сглаживания больше 0 и до 1');
  const {indices,vertices}=source,links=Array.from({length:vertices.length/3},()=>new Set<number>());
  for(let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
    const a=indices[i+k],b=indices[i+(k+1)%3];
    links[a].add(b);links[b].add(a);
  }
  return {...source,vertices:vertices.map((x,i)=>{
    const ring=links[Math.floor(i/3)];
    let sum=0;
    for(const n of ring)sum+=vertices[3*n+i%3];
    return x+(sum/ring.size-x)*strength;
  })};
}

function combine(selected:Item[],v:EditOptions):Item{
  let children=selected;
  if(v.operation==='cut'){
    if(!selected.some(i=>i.id===v.target))throw Error('Выберите целевое тело');
    children=selected.map(item=>{
      if(item.id===v.target)return item;
      if(item.children)throw Error('Режущее тело должно быть отдельной фигурой');
      return {...item,shape:{...item.shape,cut:true}};
    });
  }
  const base=children.find(i=>!i.shape?.cut)!;
  return {id:fresh(),name:{cut:'Вычитание',union:'Объединение',common:'Пересечение'}[v.operation],
    mode:v.operation==='common'?'common':'union',children,color:base.color};
}

async function convertBody(item:Item,c:EditContext,v:EditOptions){
  const scene=meshSource(),mesh=scene?.entries.find(row=>row.mesh.meshId===item.id)?.mesh;
  if(!scene||scene.part!==c.part||!mesh)throw Error('Выберите отдельное видимое тело');
  if(c.mode==='replace'){
    const {center:[x,y,z],x:width,y:length,z:height}=extents(mesh);
    return {id:item.id,name:item.name,color:item.color,z:z-height/2,
      shape:{kind:v.primitive,width,length,height,x,y,...v.primitive!=='box'&&{independent:true as const},wall:1,angle:0,cut:false}};
  }
  const step=stepExchange();
  if(c.mode==='convert'&&!step)throw Error('Экспорт B-Rep недоступен');
  const file=c.mode==='convert'?new File([new Uint8Array(step!.exportStep(c.part,[item.id]))],'Тело.step'):
    new File([binaryStl([mesh],c.part.units)],'Сетка.stl');
  const data=await readBodyFile(file,step);
  if(data.bodies.length!==1)throw Error('Выберите одно связное замкнутое тело');
  return {...data.bodies[0],id:item.id,name:item.name,color:item.color};
}

export async function applyEdit(c:EditContext,ids:Set<string>,v:EditOptions,pathPart=c.part){
  const {part,app,mode,items}=c;
  const valid=()=>app.getDocument()===part&&(!items.length||objectsOf(part)===items)&&app.getState().recompute.status==='clean';
  if(!valid())throw Error('Деталь изменилась. Откройте команду заново');
  if(mode==='removeFeatures')return commitPartEdit(app,part,{id:'feature.remove',
    payload:{ids:part.features.filter(f=>ids.has(f.id)).map(f=>f.id)}});
  if(mode==='material'||mode==='library')return commitPartEdit(app,part,{id:'feature.material',payload:{material:v.material,library:v.library}});
  if(mode==='color'&&c.all)return commitPartEdit(app,part,{id:'part.color',payload:{color:v.color}});
  const selected=(v.restore?c.excluded:c.choices).filter(i=>ids.has(i.id));
  if(!selected.length||selected.length!==ids.size)throw Error('Выберите доступные исходные тела');
  const rest=items.filter(i=>!ids.has(i.id));
  if(mode==='exclude'||mode==='meshExclude'){
    const prior=excludedOf(part);
    const objects=v.restore?[...items,...selected]:rest;
    const excluded=v.restore?prior.filter(i=>!ids.has(i.id)):[...prior,...selected];
    return commitPartEdit(app,part,{id:'feature.objects',payload:{objects,excluded}});
  }
  if(mode==='delete')return commitSourceObjects(app,part,rest);
  if(c.combined||mode==='path'){
    if(c.combined&&selected.length<2)throw Error('Выберите два или более тел');
    if(mode==='path'&&!v.path)throw Error('Укажите ребро траектории');
    const result=mode==='path'?patternOnPath(selected,v.path!,v.count,v.reverse,v.linked,items,pathPart,v.tail,v.spacing):combine(selected,v);
    return commitSourceObjects(app,part,[...rest,result]);
  }
  const center=mode==='meshScale'?selectionCenter(items,ids):undefined;
  if(mode==='meshScale'&&(!center||!Number.isFinite(v.factor)||v.factor<=0||v.factor===1))
    throw Error('Укажите положительный масштаб, отличный от 1');
  const result:Item[]=[];
  for(const item of items){
    if(!ids.has(item.id))result.push(item);
    else if(mode==='split')result.push(...splitBody(item,v.axis,v.offset));
    else if(mode==='color')result.push(tint(item,v.color));
    else if(mode==='meshScale')result.push(reshape(item,center!,v.factor));
    else if(mode==='smooth'){
      const source=item.shape?.source;
      if(!item.shape||!source||source.format==='step')throw Error('Выберите сетку STL или OBJ');
      result.push({...item,shape:{...item.shape,source:smooth(source,v.factor)}});
    }else if(mode==='replace'||mode==='convert'||mode==='tessellate'){
      const {z,shape}=await convertBody(item,c,v);
      result.push({id:item.id,name:item.name,color:item.color,note:item.note,transparent:item.transparent,opacity:item.opacity,z,shape});
    }else throw Error('Неизвестная операция');
  }
  if(!valid())throw Error('Деталь изменилась. Откройте команду заново');
  return commitSourceObjects(app,part,result);
}
