import {excludedOf,objectsOf,type Item} from '../../contracts/objects';
import {getFusionMeasureHost} from './FusionMeasureState';
import {selectable} from './FusionBodyAction';
import {edits,meshEdits,type EditId,type EditMode} from './SelectionIds';

export const meshed=new Set<EditMode>(['smooth','meshScale','meshExclude','meshCombine','convert']);
export const independent=new Set<EditMode>(['tessellate','convert','replace','split']);
const facet=(item:Item)=>['stl','obj'].includes(item.shape?.source?.format??'');
export const combined=(mode:EditMode)=>mode==='combine'||mode==='meshCombine';
const facetCollection=(item:Item):boolean=>item.children?item.children.every(facetCollection):facet(item);
export function editContext(id:EditId){
  const app=getFusionMeasureHost()?.app;
  const part=app?.getDocument();
  if(!app||part?.kind!=='part')return null;
  const mode=edits[id];
  const items=objectsOf(part)??[],ex=excludedOf(part);
  const mesh=Object.hasOwn(meshEdits,id);
  const component=['component','duplicateJoints','deriveOut','deriveIn','assembly'].includes(mode);
  const add=mode==='base'||mode==='repair'||mode==='direct'||component&&!['deriveOut','assembly'].includes(mode);
  const configure=mode==='newConfig'||mode==='configs'||mode==='rules';
  const all=component||add||configure||mode==='removeFeatures'||mode==='material'||mode==='library'||mode==='color'&&app.getCommandAvailability('part.color').enabled;
  const editable=(item:Item)=>selectable(item)&&(mode==='separate'?item.children&&item.mode!=='group'&&facetCollection(item):
    !(meshed.has(mode)||mesh||mode==='showGroups')||facet(item))
    &&(!independent.has(mode)||!item.children||item.mode!=='group');
  const choices=all?[]:items.filter(editable);
  const excluded=mode==='exclude'||mode==='meshExclude'?ex.filter(editable):[];
  return {app,part,id,mode,items,choices,excluded,all,mesh,add,component,configure,combined:combined(mode)};
}
export type EditContext=NonNullable<ReturnType<typeof editContext>>;
