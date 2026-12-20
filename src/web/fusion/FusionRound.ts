import type {CadCommand} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {createCadId} from '../../contracts/ids';
import {objectsOf,type Block} from '../../contracts/objects';
import {checkPrimitive,turned,type Primitive} from '../../contracts/primitive';

const presets={
  PrimitiveCylinder:{kind:'cylinder',width:24,height:24,wall:4,color:'#f5831f'},
  PrimitiveSphere:{kind:'sphere',width:30,height:30,wall:4,color:'#009fd7'},
  PrimitiveTorus:{kind:'torus',width:32,height:8,wall:8,color:'#009fd7'},
  PrimitivePipe:{kind:'tube',width:30,height:24,wall:4,color:'#f5831f'},
} as const;
export type PrimitiveId=keyof typeof presets;
export const isRoundPrimitive=(id:string):id is PrimitiveId=>Object.hasOwn(presets,id);
export type PrimitiveField='length'|'width'|'height'|'wall'|'x'|'y'|'z';
export type PrimitiveDraft=Record<PrimitiveField,number> & {
  kind:typeof presets[PrimitiveId]['kind']|'box'; name:string; color:string; free:boolean;
};

export function roundDraft(id:PrimitiveId,name:string,free:boolean):PrimitiveDraft{
  return {...presets[id],name,free,length:presets[id].width,x:0,y:0,z:0};
}

/** A Box added to an ASA 3D object scene must not lock its existing figures into a feature tree. */
export function independentBox():PrimitiveDraft{
  return {kind:'box',width:60,length:40,height:10,wall:4,color:'#e91d2d',name:'Брусок',free:true,x:0,y:0,z:0};
}

export function primitiveFields({kind,free}:PrimitiveDraft){
  const fields:{key:PrimitiveField;name:string;coordinate?:boolean}[]=[
    {key:'width',name:kind==='box'?'Длина':kind==='tube'||kind==='torus'?'Внешний диаметр':'Диаметр'},
  ];
  if(kind==='box')fields.push({key:'length',name:'Ширина'});
  if(kind==='torus'||kind==='tube')fields.push({key:'wall',name:kind==='torus'?'Диаметр сечения':'Толщина стенки'});
  if(!turned(kind))fields.push({key:'height',name:'Высота'});
  fields.push({key:'x',name:'Центр X',coordinate:true});
  if(free||!turned(kind))fields.push({key:'y',name:'Центр Y',coordinate:true});
  if(free)fields.push({key:'z',name:'Основание Z',coordinate:true});
  return fields;
}

function shapeOf({kind,width,length,wall,height,x,y}:PrimitiveDraft):Primitive{
  return {kind,width,length:kind==='box'?length:width,height:kind==='sphere'?width:kind==='torus'?wall:height,
    angle:0,cut:false,wall,x,y};
}

export function primitiveError(draft:PrimitiveDraft):string|null{
  if(!Number.isFinite(draft.z)||Math.abs(draft.z)>100000)return 'Проверьте высоту основания';
  if(draft.kind==='torus'&&draft.wall*2>=draft.width)return 'Диаметр сечения должен быть меньше половины внешнего диаметра';
  try{checkPrimitive(shapeOf(draft),draft.free);return null;}
  catch(error){return error instanceof Error?error.message:String(error);}
}

/** Preserve independent ASA 3D objects. An existing feature tree instead receives a sketch and additive operation. */
export function primitiveCommand(part:CadPartDocument,draft:PrimitiveDraft):CadCommand{
  const shape=shapeOf(draft);
  if(!draft.free)return {id:'feature.primitive',payload:shape};
  const objects=objectsOf(part)??[];
  const names=new Set(objects.map(item=>item.name));
  let index=1;
  while(names.has(draft.name+' '+index))index++;
  const block:Block={id:String(createCadId('object')),name:draft.name+' '+index,color:draft.color,z:draft.z,shape};
  return {id:'feature.objects',payload:{objects:[...objects,block]}};
}
