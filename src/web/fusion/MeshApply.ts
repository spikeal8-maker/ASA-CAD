import {readBodyFile,importBodies} from '../../application/BodyImport';
import {commitPartEdit,commitSourceObjects} from '../../application/CommitSourceObjects';
import {simplifyMesh} from '../../application/MeshTolerance';
import {faceGroups,meshBlock,subdivide,worldFacets} from '../../application/MeshOperations';
import {clipMesh,meshInset,meshPlane,type Axis} from '../../application/MeshPlane';
import {objectsOf,type Item} from '../../contracts/objects';
import {flipNormals,type FacetSource} from '../../contracts/importedBody';
import type {V3} from '../../contracts/spatial';
import {fresh,join} from '../vassalite/arrange';
import type {EditContext} from './SelectionContext';
import {meshSource} from './FusionMeshExport';
import {binaryStl} from './binaryStl';

export type MeshInput={
  axis:Axis;offset:number;position:V3;dims:V3;index:number;degrees:number;target:number;tolerance?:number;thickness:number;file?:File;
  first:number;second:number;
};
const base=({position:[x,y,z],dims:[w,l,h]}:MeshInput)=>{
  if(![x,y,z,w,l,h].every(Number.isFinite)||Math.min(w,l,h)<=0)throw Error('Проверьте габариты и положение');
  const vertices:number[]=[];
  for(const height of [z,z+h])for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]])vertices.push(x+a*w/2,y+b*l/2,height);
  const indices=[0,2,1,0,3,2,4,5,6,4,6,7];
  for(let i=0;i<4;i++){const j=(i+1)%4;indices.push(i,j,j+4,i,j+4,i+4);}
  const block={id:fresh(),name:'Базовая сетка',color:'#3290ad'};
  return meshBlock(block,{format:'obj',vertices,indices});
};

async function separate(item:Item,c:EditContext){
  const scene=meshSource(),mesh=scene?.entries.find(row=>row.mesh.meshId===item.id)?.mesh;
  if(!scene||scene.part!==c.part||!mesh)throw Error('Выберите отдельное видимое тело');
  const file=new File([binaryStl([mesh],c.part.units)],'Сетка.stl');
  const data=await readBodyFile(file);
  if(data.bodies.length<2)throw Error('Найдена одна связная оболочка. Используйте разрез плоскостью');
  return data.bodies.map((row,i)=>({...row,color:item.color,name:item.name.slice(0,86)+' · '+(i+1)}));
}

function change(item:Item,c:EditContext,s:FacetSource,v:MeshInput):Item[]{
  const source=item.shape?.source;
  const inward=source&&source.format!=='step'&&source.inward;
  const persist=(body:FacetSource)=>meshBlock(item,inward?flipNormals(body):body);
  switch(c.mode){
    case 'reverseNormals':{
      if(!item.shape||!source||source.format==='step')throw Error('Выберите отдельную сетку');
      return [{...item,shape:{...item.shape,source:flipNormals(source)}}];
    }
    case 'meshCut':{
      const level=meshPlane(s,v.axis,v.offset);
      return ([-1,1] as const).map((side,i)=>({...persist(clipMesh(s,v.axis,level,side).body),
        id:i?fresh():item.id,name:item.name.slice(0,90)+' · '+(i+1)}));
    }
    case 'hollow':{
      const cavity=meshBlock(item,meshInset(s,v.thickness));
      return [join([item,{...cavity,id:fresh(),name:'Полость',shape:{...cavity.shape,cut:true}}],'union','Оболочка')];
    }
    case 'vertex':{
      const vertices=[...s.vertices];
      vertices.splice(3*v.index,3,...v.position);
      return [persist({...s,vertices})];
    }
    case 'remesh':return [persist(subdivide(s))];
    case 'reduce':return [persist(simplifyMesh(s,v.target,v.tolerance))];
    case 'groupFaces':return [persist({...s,groups:faceGroups(s,v.degrees)})];
    case 'mergeGroups':{
      if(!s.groups?.includes(v.first)||!s.groups.includes(v.second)||v.first===v.second)
        throw Error('Выберите две разные группы');
      return [persist({...s,groups:s.groups.map(g=>g===v.second?v.first:g)})];
    }
    default:throw Error('Неизвестная операция с сеткой');
  }
}
export async function applyMesh(c:EditContext,item:Item|undefined,v:MeshInput){
  const {app,part,items}=c;
  const snapshot=JSON.stringify(part);
  const valid=()=>app.getDocument()===part&&(!items.length||objectsOf(part)===items)&&app.getState().recompute.status==='clean';
  if(!valid())throw Error('Документ изменился. Откройте операцию заново');
  if(c.add){
    if(c.mode==='repair'&&(!v.file||!/\.(stl|obj)$/i.test(v.file.name)))throw Error('Укажите файл STL или OBJ');
    const added=c.mode==='base'?[base(v)]:(await readBodyFile(v.file!,undefined,0,true)).bodies;
    await importBodies(app,part,snapshot,added);
    return;
  }
  if(!item||!items.includes(item))throw Error('Выберите исходную сетку');
  if(c.mode==='section'){
    const changed=await commitPartEdit(app,part,{id:'feature.construction',
      payload:{op:'meshSection',source:item.id,axis:v.axis,offset:v.offset}});
    if(!changed)throw Error('Документ изменился. Откройте операцию заново');
    return;
  }
  const changed=c.mode==='separate'?await separate(item,c):change(item,c,worldFacets(item),v);
  if(!valid()||!await commitSourceObjects(app,part,items.flatMap(i=>i===item?changed:[i])))
    throw Error('Документ изменился. Откройте операцию заново');
}
