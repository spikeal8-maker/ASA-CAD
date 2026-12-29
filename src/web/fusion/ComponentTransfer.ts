import {createEmptyCadDocument,parseCadDocument,type CadPartDocument} from '../../contracts/document';
import {objectsOf,validateObjects,type Item,type Collection} from '../../contracts/objects';
import {remapWalls} from '../../contracts/WallLinks';
import {identity,minus,plus,type V3} from '../../contracts/spatial';
import {construct} from '../../contracts/construction';
import {editComponent} from '../../application/commands/AssemblyComponent';
import {commitSourceObjects} from '../../application/CommitSourceObjects';
import {join} from '../vassalite/arrange';
import {rigid} from '../vassalite/spatialItems';
import type {EditContext} from './SelectionContext';

export const anchors=(p?:Readonly<CadPartDocument>)=>p?.constructions?.filter(c=>c.tool==='jointOrigin')??[];
function point(p:Readonly<CadPartDocument>,id:string):V3{
  if(!id)return [0,0,0];
  const a=anchors(p).find(c=>c.id===id);
  if(!a)throw Error('Выберите существующее начало соединения');
  return [...construct(a.tool,a.values).points![0]];
}

export async function filePart(file:File){
  if(file.size>8*1024*1024)throw Error('Документ превышает 8 МиБ');
  const doc=parseCadDocument(await file.text());
  if(doc.kind!=='part'||doc.units!=='mm'||!doc.bodies.length)throw Error('Выберите деталь в миллиметрах с телом');
  return doc;
}

function copy(source:Item[],shift:V3){
  const children=source.map(i=>rigid(i,[0,0,0],identity,shift,true));
  return remapWalls(source,children);
}

/** Nested placements belong to the imported file, not to an unrelated
 * origin with the same id in the destination. Bake those placements. */
function detach(item:Item){
  if(!item.children)return;
  delete item.component;
  item.children.forEach(detach);
}
function instance(part:Readonly<CadPartDocument>,title:string,delta:V3,anchor:string,derived:boolean){
  const source=objectsOf(part);
  if(!source?.length||part.features.length!==1)
    throw Error('Для вставки нужны исходные тела без последующих операций. Для полной истории используйте сборку');
  const children=copy(source,delta);
  children.forEach(detach);
  const component={documentId:part.documentId,derived,...anchor&&{anchor}};
  return {...join(children,'group',title.slice(0,96)),component} as Collection;
}

export function derivedPart(part:Readonly<CadPartDocument>,title:string){
  const ref={documentId:part.documentId,kind:'part' as const};
  const derived=createEmptyCadDocument('part',{title});
  const result=structuredClone(part);
  return {...result,documentId:derived.documentId,title,linkedDocuments:[...result.linkedDocuments,ref]};
}

export function toAssembly(part:Readonly<CadPartDocument>,title:string,projectId:string,revision:number,embed:boolean){
  const assembly=createEmptyCadDocument('assembly',{title});
  assembly.metadata.cadEditor='kompas';
  const source={documentId:part.documentId,projectId,revision,kind:'part' as const};
  editComponent(assembly,{op:'add',placement:{name:part.title,source,translation:[0,0,0],...embed&&{part:structuredClone(part)}}});
  return assembly;
}

export async function insertComponent(c:EditContext,model:Readonly<CadPartDocument>|undefined,
  selection:string,anchor:string,from:string,offset:V3){
  if(!offset.every(Number.isFinite))throw Error('Проверьте смещение');
  const {part,items,app}=c;
  if(items.length&&objectsOf(part)!==items)throw Error('Документ изменился. Откройте операцию заново');
  let result:Item[];
  const previous=items.find(i=>i.id===selection);
  if(c.mode==='duplicateJoints'){
    if(!previous?.children||!previous.component?.anchor)throw Error('Выберите компонент с соединением');
    if(Math.hypot(...offset)<1e-8)throw Error('Задайте ненулевое смещение копии');
    point(part,previous.component.anchor);
    result=[...items,...copy([previous],offset)];
  }else{
    if(!model||model.documentId===part.documentId)throw Error('Выберите другую деталь');
    const delta=plus(minus(point(part,anchor),point(model,from)),offset);
    const added=instance(model,model.title,delta,anchor,c.mode==='deriveIn');
    if(previous){
      if(!previous.children||!previous.component?.derived||previous.component.documentId!==model.documentId)
        throw Error('Для обновления выберите ту же исходную деталь');
      if(previous.locked||previous.hidden)throw Error('Покажите и разблокируйте производную деталь');
      result=items.map(i=>i===previous?{...added,id:previous.id,name:previous.name}:i);
    }else result=[...items,added];
  }
  validateObjects(result);
  if(!await commitSourceObjects(app,part,result))throw Error('Документ был заменён');
}
