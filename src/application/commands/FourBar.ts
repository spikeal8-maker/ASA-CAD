import { createEmptyCadDocument, validateCadDocument, type CadAssemblyDocument } from '../../contracts/document';
import { createCadId, type CadMateId, type CadOccurrenceId, type CadStableReferenceId } from '../../contracts/ids';
import { isJoint,jointType,type Joint,type JointFrame } from '../../contracts/assemblyJoints';
import { barSpec,linkedBars,type Bar,type FourBarSpec } from '../../contracts/fourBar';
import { neutral } from '../../contracts/jointTransforms';
import { objectsFeature } from './ObjectsFeature';

/** A single transaction creates the three articulated transforms. The fourth
 * revolute bearing is a closure condition stored on the driver. */
export function defineLoop(doc:CadAssemblyDocument,s:FourBarSpec,id?:CadMateId){
  const current=doc.mates.find(m=>m.id===id);
  if(id!==undefined&&(!current||!isJoint(current)||!current.parameters.loop))
    throw Error('Четырёхзвенник удалён или изменён.');
  const prev=current as Joint|undefined;
  if(prev&&barSpec(doc,prev).bars.some((b,i)=>b.id!==s.bars[i].id))
    throw Error('Для замены звеньев сначала разъедините механизм.');
  const old=prev?linkedBars(doc,prev):[];
  const items=s.bars.map(b=>{
    const item=doc.occurrences.find(o=>o.id===b.id);
    if(!item?.part)throw Error('Для каждого звена нужна закреплённая деталь');
    return item;
  });
  const [ground,crank,rod,rocker]=s.bars;
  const joint=(i:number,parent:Bar,base:JointFrame):Joint=>{
    const child=s.bars[i+1],item=items[i+1],wasFixed=old[i]?.parameters.wasFixed??item.fixed;
    if(!prev?.suppressed)item.fixed=false;
    return {id:old[i]?.id??createCadId<CadMateId>('mate'),type:jointType,references:[],
      occurrenceIds:[parent.id,child.id],suppressed:prev?.suppressed??false,
      parameters:{base,tip:child.start,wasFixed,offset:neutral(),kind:'revolute',
        gap:s.gaps[i],values:{angle:i?0:s.angle}}};
  };
  const a=joint(0,ground,ground.start),b=joint(1,crank,crank.end),d=joint(2,ground,ground.end);
  a.parameters.loop={rod:b.id,rocker:d.id,pin:rod.end,pivot:rocker.end,gap:s.gaps[3],side:s.side};
  if(s.limit!==undefined)a.parameters.limits={angle:s.limit};
  for(const [i,m] of [a,b,d].entries()){
    if(prev)doc.mates[doc.mates.indexOf(old[i])]=m;
    else doc.mates.push(m);
  }
  return {ok:true,changed:true,...prev?{}:{createdIds:[a.id,b.id,d.id]}};
}

function link(doc:CadAssemblyDocument,length:number,name:string,color:string,pair:string):Bar{
  const part=createEmptyCadDocument('part',{title:name});
  const cylinder=(x:number,cut:boolean)=>{
    const diameter=cut?5:12;
    return {id:createCadId('object'),name:cut?'Отверстие':'Проушина',color,z:cut?-1:0,
      shape:{kind:'cylinder' as const,x,y:0,width:diameter,length:diameter,height:cut?5:3,wall:1,angle:0,cut}};
  };
  objectsFeature(part,{id:'feature.objects',payload:{objects:[{
    mode:'union',id:createCadId('object'),name,color,children:[
      {id:createCadId('object'),name:'Планка',color,z:0,
        shape:{kind:'box',width:length,length:12,height:3,x:length/2,y:0,wall:1,angle:0,cut:false}},
      cylinder(0,false),cylinder(length,false),cylinder(0,true),cylinder(length,true),
    ],
  }]}});
  part.constructions=[0,length].map((x,i)=>({
    id:createCadId<CadStableReferenceId>('ref_datum'),name:'Ось '+pair[i],tool:'jointOrigin',values:[x+' 0 0'],
  }));
  validateCadDocument(part);
  const id=createCadId<CadOccurrenceId>('occ');
  doc.occurrences.push({id,name,part,source:{projectId:'builtin:fourbar-'+pair,
    kind:'part',documentId:part.documentId,revision:1,versionId:'builtin:fourbar-v1'},
    fixed:true,visible:true,suppressed:false,transform:neutral()});
  const axis=(i:number):JointFrame=>({origin:[i*length,0,0],axis:[0,0,1],
    anchor:part.constructions![i].id,anchorTool:'jointOrigin'});
  return {id,start:axis(0),end:axis(1)};
}
export function installExample(doc:CadAssemblyDocument){
  if(doc.units!=='mm'||doc.occurrences.length||doc.mates.length)
    throw Error('Откройте пустую сборку в миллиметрах.');
  return defineLoop(doc,{bars:[
    link(doc,86,'Стойка AD','#45617c','AD'),link(doc,24,'Кривошип AB','#e38413','AB'),
    link(doc,74,'Шатун BC','#077fc6','BC'),link(doc,46,'Коромысло DC','#19966c','DC'),
  ],gaps:[4,4,4,4],angle:45,side:1});
}
