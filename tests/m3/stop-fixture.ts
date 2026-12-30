import {editComponent} from '../../src/application/commands/AssemblyComponent';
import {createEmptyCadDocument} from '../../src/contracts/document';
import {box,fixture,source} from './reference-fixture';

export const bearing=37.5;
export const delta=Math.asin(.08/80)*180/Math.PI;
export async function thinStop(){
  const doc=createEmptyCadDocument('assembly',{title:'Контакт между углами'});
  const axis={origin:[0,0,0],axis:[0,0,1]} as const;
  const angle=bearing*Math.PI/180;
  const arm=box(100,2,50),stop=box(.08,2,0);
  arm.shape.length=.08;
  Object.assign(stop.shape,{length:.08,kind:'cylinder',wall:.01});
  for(const [i,block] of [box(12,2,-18),arm,stop].entries()){
    const t=fixture();
    try{
      await t.run(source(block));await t.build();
      const part=t.doc();
      editComponent(doc,{op:'add',placement:{
        name:['Стойка','Рычаг','Упор Ø0,08'][i],part,
        translation:i===2?[80*Math.cos(angle),80*Math.sin(angle),0]:[0,0,0],
        source:{projectId:'10000000-1000-4000-8000-00000000000'+(i+1),documentId:part.documentId,kind:'part',revision:1},
      }});
    }finally{t.app.dispose();}
  }
  editComponent(doc,{op:'attach',parent:doc.occurrences[0].id,child:doc.occurrences[1].id,asBuilt:false,
    spec:{base:axis,tip:axis,kind:'revolute',values:{angle:0}}});
  return doc;
}
