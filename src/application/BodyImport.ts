import {readMesh} from './MeshReader';
import {createCadId} from '../contracts/ids';
import type {CadApplication} from '../contracts/application';
import type {CadPartDocument} from '../contracts/document';
import {checkStep,facetBounds,maxStepBytes,type BodySource,type StepExchange} from '../contracts/importedBody';
import {objectsOf,validateObjects,type Block} from '../contracts/objects';
import type {CadRenderBounds} from '../contracts/render';

export type BodyFile={name:string;bodies:Block[];bounds:CadRenderBounds};
const palette=['#4199bf','#db854c','#648c63','#827bc1','#c0a145','#328e87'];
export async function readBodyFile(file:File,step?:StepExchange,color=0,repair=false):Promise<BodyFile>{
  const format=file.name.split('.').pop()!.toLowerCase();
  if(!['stl','obj','stp','step'].includes(format))throw Error('Выберите файл STL, OBJ, STEP или STP');
  const mesh=format==='obj'||format==='stl';
  if(!file.size)throw Error('Файл пуст');
  if(file.size>(mesh?4*1024*1024:maxStepBytes))throw Error(mesh?'Сетка больше 4 МиБ':'STEP больше 2 МиБ');
  const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,70)||'Модель';
  const bytes=await file.arrayBuffer();
  const parts:{source:BodySource;b:CadRenderBounds}[]=[];
  if(mesh){
    for(const source of readMesh(bytes,format,repair))parts.push({source,b:facetBounds(source.vertices)});
  }else{
    if(!step)throw Error('Импорт STEP недоступен');
    const source:BodySource={format:'step',text:new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim()};
    checkStep(source);
    parts.push({source,b:await step.inspectStep(source)});
  }
  const bounds={...parts[0].b};
  const bodies=parts.map(({source,b},i):Block=>{
    for(const k of ['minX','minY','minZ'] as const)bounds[k]=Math.min(bounds[k],b[k]);
    for(const k of ['maxX','maxY','maxZ'] as const)bounds[k]=Math.max(bounds[k],b[k]);
    return {id:String(createCadId('object')),name:parts.length>1?name+' · '+(i+1):name,
      color:palette[(color+i)%palette.length],z:b.minZ,
      shape:{kind:'imported',source,angle:0,wall:1,cut:false,x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,
        width:b.maxX-b.minX,length:b.maxY-b.minY,height:b.maxZ-b.minZ}};
  });
  validateObjects(bodies);
  return {name:file.name,bodies,bounds};
}

/** Lay out whole files, keeping all internal offsets and rotations intact. */
export function placeBodies(files:BodyFile[],grid:boolean){
  if(!grid||!files.length)return files.flatMap(f=>f.bodies);
  const cols=Math.ceil(Math.sqrt(files.length)),rows=Math.ceil(files.length/cols);
  const dx=Math.max(...files.map(({bounds:b})=>b.maxX-b.minX))+5;
  const dy=Math.max(...files.map(({bounds:b})=>b.maxY-b.minY))+5;
  return files.flatMap(({bounds:b,bodies},i)=>{
    const x=(i%cols-(cols-1)/2)*dx-(b.maxX+b.minX)/2;
    const y=(Math.floor(i/cols)-(rows-1)/2)*dy-(b.maxY+b.minY)/2;
    return bodies.map(body=>({...body,z:body.z-b.minZ,shape:{...body.shape,x:body.shape.x+x,y:body.shape.y+y}}));
  });
}

/** One application edit for the entire selection. Undo it completely on any
 * kernel error, preserving both the existing part and its redo history. */
export async function importBodies(app:CadApplication,part:Readonly<CadPartDocument>,snapshot:string,added:Block[]){
  if(app.getDocument()!==part||JSON.stringify(part)!==snapshot||!app.getCommandAvailability('feature.objects').enabled)
    throw Error('Документ изменился. Откройте импорт ещё раз.');
  if(!added.length)throw Error('Выберите модели');
  const objects=[...objectsOf(part)??[],...added];
  validateObjects(objects);
  if(new TextEncoder().encode(JSON.stringify(added)).length+new TextEncoder().encode(snapshot).length>8*1024*1024-8192)
    throw Error('Размер проекта превысит 8 МиБ. Загрузите меньше моделей.');
  const result=await app.execute({id:'feature.objects',payload:{objects}});
  if(!result.ok)throw Error(result.error?.message??'Не удалось добавить модели');
  const committed=objectsOf(part);
  try{
    const rebuild=await app.execute({id:'document.rebuild',payload:{}});
    if(app.getDocument()!==part||objectsOf(part)!==committed)throw Error('Документ изменился');
    if(!rebuild.ok)throw Error(rebuild.error?.message??'Не удалось построить все тела');
  }catch(error){
    if(app.getDocument()===part&&objectsOf(part)===committed){
      const undo=await (app.discardLastChange?.()??app.undo());
      if(!undo.ok)throw Error('Проверьте результат и отмените изменение');
    }
    throw error;
  }
}
