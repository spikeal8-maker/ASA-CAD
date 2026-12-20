import type {CadPartDocument} from './document';
import type {Item} from './objects';

export function validColor(value:unknown):value is string {
  return typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
}

/** Parametric parts can predate project colours. Missing or foreign metadata
 * keeps the editor's normal material. Independent objects own their colours. */
export function partColor(part:CadPartDocument){
  const color=part.metadata?.color;
  if(validColor(color))return color;
}

export type VisibleObject={name:string;color:string;transparent:boolean;opacity?:number};
export function visibleObjects(nodes:Item[],visible=new Map<string,VisibleObject>(),inherited?:number){
  for(const item of nodes){
    if(item.hidden||item.shape?.cut)continue;
    const opacity=item.transparent?(item.opacity??.38):inherited;
    if(item.children&&item.mode==='group')visibleObjects(item.children,visible,opacity);
    else visible.set(item.id,{name:item.name,color:item.color,transparent:opacity!==undefined,opacity});
  }
  return visible;
}
