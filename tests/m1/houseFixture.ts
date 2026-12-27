import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { objectsFeature } from '../../src/application/commands/ObjectsFeature';
import { createEmptyCadDocument } from '../../src/contracts/document';
import type { Block, Item } from '../../src/contracts/objects';
import type { PrimitiveKind } from '../../src/contracts/primitive';
import { OpenCascadePartRuntime } from '../../src/runtime/OpenCascadePartRuntime';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';

const shell='#ca1f28';
export const box=(id:string,x:number,y:number,z:number,width:number,length:number,height:number,
  cut=false,kind:PrimitiveKind='box',color=shell):Block=>({id,name:id,color,z,
    shape:{kind,x,y,width,length,height,cut,wall:1,angle:0}});

// Local reconstruction, in millimetres. No saved user data in this fixture.
export const house=(roofHeight=21.5):Item[]=>[{id:'house',name:'Домик',color:shell,mode:'union',children:[
  box('Wall',0,0,0,20,20,20),box('Cavity',0,0,-1,18,18,22,true),
  box('Door',3.6,-10,-1,7,5,16,true),box('Window',-5,-10,6,5,5,9,true)
]},box('Roof',0,0,20,20,20,roofHeight,false,'pyramid','#f9cc18')];

export async function scene(){
  const core=new OpenCascadePartRuntime(await initOpenCascade());
  const render=new OpenCascadePartRenderAdapter(core);
  const part=createEmptyCadDocument('part',{title:'Домик'});
  const frame=async (objects:Item[])=>{
    assert.equal(part.kind,'part');
    const op=objectsFeature(part,{id:'feature.objects',payload:{objects}});
    assert.ok(op.ok);
    const result=await core.recompute(part);
    assert.ok(result.ok,result.diagnostics[0]?.message);
    return render.getRenderModel(part)!;
  };
  return {core,part,frame};
}
