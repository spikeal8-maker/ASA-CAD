import { validateCadDocument, type CadPartDocument, type CadTransform } from '../contracts/document';
import { partColor, visibleObjects } from '../contracts/partColor';
import { objectsOf } from '../contracts/objects';

export type PreviewMesh = {
  positions: Float32Array; indices: Uint32Array; normals: Float32Array; edges: Float32Array;
  color: string; opacity: number; transform?: CadTransform; occurrence?:number;
};
export type PreviewGeometry=Pick<PreviewMesh,'positions'|'indices'|'normals'|'edges'>&{meshId:string};

// Work only with the complete authorised payload. Resolve each component
// separately: a simple part next to an imported STEP need not be rebuilt by OCC.
type EditRequest={kind:'operation-preview';part:CadPartDocument;edit:import('../application/OperationPreview').OperationPreviewEdit};

async function tessellate(input: unknown) {
  const request=(input as {kind?:string})?.kind==='operation-preview'?input as EditRequest:undefined;
  const value=request?request.part:input;
  validateCadDocument(value);
  if(request&&(value.kind!=='part'||!request.edit))throw Error('Missing part edit');
  const parts: {part: CadPartDocument; transform?: CadTransform; occurrence?:number}[] = [];
  if (value.kind === 'part') parts.push({part:value});
  else if (value.kind === 'assembly') {
    for (const [occurrence,item] of value.occurrences.entries()) {
      if (!item.visible || item.suppressed) continue;
      if (!item.part) throw Error('Missing component');
      parts.push({part:item.part, transform:item.transform,occurrence});
    }
  } else throw Error('Not a solid');
  const meshes: PreviewMesh[] = [];
  const built=new Map<string,PreviewGeometry[]>();
  // Each range indexes local-space buffers before the occurrence transform.
  const components:{key:string;first:number;end:number}[]=[];
  let count = 0;
  for (const {part,transform,occurrence} of parts) {
    if (!part.features.some(f => !f.suppressed)||!part.bodies.some(b=>b.visible)) continue;
    const styles=part.features.length===1&&objectsOf(part)?visibleObjects(objectsOf(part)!):undefined;
    const tint=partColor(part)??(part.metadata?.cadEditor==='vassalite' ? '#e91d2d' :
      part.metadata?.cadEditor==='fusion' ? '#b1bfcb' : '#c8d3df');
    const key=value.kind==='assembly'?JSON.stringify(part):'';
    const first=meshes.length;
    let geometry=built.get(key);
    if(!geometry){
      // Keep chunk loading inside the job so cancellation during importScripts
      // does not turn a discarded preview into a global worker error.
      geometry=(request?undefined:await (await import('./PreviewDirect')).displayDirect(part))??
        await (await import('./PreviewBrep')).displayExact(part,request?.edit);
      built.set(key,geometry);
    }
    for(const {meshId,...buffers} of geometry){
      const style=styles?.get(meshId);
      if(styles&&!style)continue;
      count+=buffers.indices.length;
      if(count>6000000)throw Error('Preview triangle limit');
      meshes.push({...buffers,color:style?.color??tint,opacity:style?.opacity??1,transform,occurrence});
    }
    if(key&&meshes.length>first&&components.length<6&&!components.some(c=>c.key===key))
      components.push({key,first,end:meshes.length});
  }
  return {meshes,components};
}

self.onmessage = ({data}:MessageEvent) => {
  void tessellate(JSON.parse(data)).then(({meshes,components}) => {
    const transfer = [...new Set(meshes.flatMap(m=>[m.positions.buffer,m.normals.buffer,m.indices.buffer,m.edges.buffer]))];
    self.postMessage({meshes,components},{transfer});
  }).catch((error:unknown)=>{
    // Only relay a short user-facing modelling diagnostic. Never send
    // worker exception objects, input JSON or kernel stacks to the portal.
    const detail=error instanceof Error&&/^(Перестановка |При перестановке |Нельзя перестроить группу|Проверьте (опору|ссылку)|Не удалось сравнить тела)/.test(error.message)
      ?error.message.split(/[\r\n]/)[0].slice(0,200):undefined;
    self.postMessage({failed:true,detail});
  });
};
