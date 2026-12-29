import {editComponent} from '../../src/application/commands/AssemblyComponent';
import {createEmptyCadDocument,type CadAssemblyDocument} from '../../src/contracts/document';
import {box,fixture,source} from './reference-fixture';

export async function sleeveAssembly(){
  const doc=createEmptyCadDocument('assembly',{title:'Втулка Ø30/20 и вал Ø12'});
  doc.metadata.cadEditor='kompas';
  const base={origin:[0,0,0],axis:[1,0,0]} as const;
  for(const bore of [true,false]){
    const t=fixture();
    try{
      const width=bore?30:12,name=bore?'Втулка':'Вал',block=box(width,bore?20:30,0);
      block.shape={...block.shape,kind:bore?'tube':'cylinder',length:width,wall:bore?5:1};
      block.name=name;block.color=bore?'#6385a4':'#ddae59';
      await t.run(source(block));
      await t.build(Math.PI*(bore?125*20:36*30));
      const part=t.doc();
      editComponent(doc,{op:'add',placement:{name,translation:[0,0,bore?0:-5],part,source:{
        projectId:'10000000-1000-4000-8000-00000000000'+(bore?1:2),documentId:part.documentId,kind:'part',revision:1}}});
    }finally{t.app.dispose();}
  }
  editComponent(doc,{op:'attach',parent:doc.occurrences[0].id,child:doc.occurrences[1].id,asBuilt:true,
    spec:{base,tip:base,kind:'slider',values:{distance:0},limits:{distance:[-24,24]}}});
  return doc;
}

export async function insertStop(doc:CadAssemblyDocument){
  const t=fixture(),block=box(4,3,0);
  block.shape.length=4;
  try{
    await t.run(source(block));await t.build(48);
    const part=t.doc();
    editComponent(doc,{op:'add',placement:{name:'Упор',translation:[0,14,4],part,
      source:{projectId:'10000000-1000-4000-8000-000000000003',documentId:part.documentId,kind:'part',revision:1}}});
  }finally{t.app.dispose();}
}
