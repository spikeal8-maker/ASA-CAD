import type {DraftController} from './useDraftCommands';
import type {CadUiActionBinding} from '../../CadUiAction';
import {compactScreen} from '../usePortable';
import type {DraftType} from '../../../contracts/drafting';
import {steps,isExtra,type ExtraMode} from './extraTools';
import {construction,isConstruction,type Construction} from './construction';
import {editing,isEdit,type EditOp} from './operations';
import {toolIds} from './geometry';

export type DraftMode=ExtraMode|Construction|EditOp|DraftType|'traceImage'|'select'|'distance'|'pan'|'trim'|
  'extend'|'offset'|'hatch'|'centerMark'|'layers'|'sheet';

const modes:Record<string,DraftMode> = {
  ...Object.fromEntries(Object.keys(steps).map(key=>['draft.'+key,key as DraftMode])),
  ...Object.fromEntries(Object.keys(construction).map(key=>['draft.'+key,key as DraftMode])),
  ...Object.fromEntries(Object.keys(editing).map(key=>['draft.'+key,key as EditOp])),
  'draft.distance':'distance','drawing.layer':'layers','draft.select':'select','draft.pan':'pan','draft.trim':'trim','draft.extend':'extend','draft.offset':'offset',
  'drawing.annotation.centerMark':'centerMark','drawing.hatch':'hatch','drawing.sheet':'sheet',
  ...Object.fromEntries(Object.entries(toolIds).map(([type,id])=>[id,type as DraftType])),
};

export function modeBindings(c:DraftController,prepare:(action:()=>void)=>Promise<void>,collapse:(v:boolean)=>void){
  const bindings:Record<string,CadUiActionBinding>={};
  if(c.mode==='polyline') bindings['draft.finish']={enabled:c.points.length>=2,execute:c.finish};
  for (const [id,mode] of Object.entries(modes)) {
    if(mode==='sheet' && !c.sheet)continue;
    bindings[id]={checked:c.mode===mode&&!(mode==='line'&&(c.auto||c.style==='auxiliary')),execute:()=>prepare(()=>{
      c.start(mode,isEdit(mode)&&['move','mirror','rotate','scale','array','length','polarArray','divide','explode','copyVector','reflectLine'].includes(mode)?c.selected:undefined);
      if(mode==='linear')c.setDirection('aligned');
      if(compactScreen.matches)collapse(!(mode==='array'&&c.ops.last.length)&&!['layers','sheet','text','leader','offset'].includes(mode));
      else if(isExtra(mode)||isConstruction(mode)||isEdit(mode)||mode==='distance' || mode==='layers' || mode==='sheet' || mode==='text' || mode==='leader' || mode==='offset')collapse(false);
    })};
  }
  const active=c.mode==='traceImage'?'draft.traceImage':Object.keys(modes).find(id=>modes[id]===c.mode)!;
  return {active,tools:bindings};
}
