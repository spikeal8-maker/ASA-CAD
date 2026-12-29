import {isSelectionTool,isSelectionEdit} from './SelectionIds';
import {isObjectTool} from './FusionObjectOps';
import {meshId,meshLabel,printId} from './FusionMeshExport';
import type {CadUiAction} from '../CadUiAction';
import {isRoundPrimitive} from './FusionRound';
import {roundAction} from './FusionRoundAction';
import {holeWizard} from './HoleWizard';
import {nativeLabel,nativeMap,reason,ref,run,tr} from './liveActions';
import {navigation} from './navigation';
import {requestSketchSelection} from './sketchView';

export type MenuItem = {
  id:string; kind:string; name?:string; commandId?:string; children?:MenuItem[];
  actionId?:string; icon?:string;
};
type Panel = {name:string; menu:MenuItem[]; promoted:MenuItem[]};
const actionItem = (actionId:string,icon?:string): MenuItem => ({id:actionId,kind:'action',actionId,icon});
const views = ['fit','iso','dim','front','back','top','bottom','left','right'].map(id=>actionItem('view.'+id));
const drawing = actionItem('part.createDrawing');
const bodyImport = actionItem('system.importBodies','system.open');
const solidTools:Record<string,MenuItem[]> = {
  Extrude:[actionItem('part.cutExtrude','part.cutExtrude')],
  Revolve:[actionItem('part.cutRevolve','Revolve')],
  FusionHoleCommand:[
    actionItem('part.hole.counterbore','FusionHoleCommand'),
    actionItem('part.hole.countersink','FusionHoleCommand'),
  ],
};
const panels = ref.panels as unknown as Record<string,Panel>;
export const ribbonPanels = {
  ...panels,
  SolidCreatePanel:{
    ...panels.SolidCreatePanel,
    menu:panels.SolidCreatePanel.menu.flatMap(item=>[item,...(solidTools[item.id]??[])]),
  },
} as Record<string,Panel>;

export function modelMenu(sketch:boolean):MenuItem[]{
  if(sketch)return [actionItem('sketch.finish','SketchStop')];
  return [
    actionItem('part.sketch.create','SketchCreate'),drawing,actionItem('system.saveAs','system.save'),
    bodyImport,{id:meshId,kind:'native',commandId:printId,actionId:meshId},
    {id:'views',kind:'group',name:'Стандартные виды',children:views},
  ];
}

export function ribbonCommand(item:MenuItem,get:(id:string)=>CadUiAction,sketch:boolean,promoted=false){
  const nativeId=item.commandId;
  if(item.id===bodyImport.id){
    const tool=get(bodyImport.id);
    return {name:tool.label,icon:item.icon,id:tool.id,enabled:tool.enabled,title:tool.enabled?tool.label:reason(tool),execute:tool.execute};
  }
  if(nativeId&&(isObjectTool(nativeId)||isSelectionTool(nativeId)||isSelectionEdit(nativeId))){
    const tool=get(nativeId);
    return {name:tool.label,icon:nativeId,id:tool.id,enabled:tool.enabled,title:tool.enabled?tool.label:tool.label+' — '+reason(tool),execute:tool.execute};
  }
  if(nativeId===printId){
    const tool=get(meshId);
    return {name:meshLabel,icon:printId,id:tool.id,enabled:tool.enabled,title:tool.enabled?meshLabel:meshLabel+' — '+reason(tool),execute:tool.execute};
  }
  const id=item.actionId??(nativeId?nativeMap[nativeId]:undefined);
  let action=id?get(id):null;
  // The promoted shortcut follows the available operation. The menu has separate add/cut entries.
  if(promoted&&nativeId==='Extrude'&&!action?.enabled&&get('part.cutExtrude').enabled)action=get('part.cutExtrude');
  const icon=item.icon??nativeId;
  const name=nativeId?nativeLabel(nativeId):action?.label??tr(item.name??item.id);
  if(nativeId&&isRoundPrimitive(nativeId)){
    const tool=roundAction(nativeId,name,get('part.box'));
    return {name,icon,id:tool.id,enabled:tool.enabled,title:tool.enabled?name:name+' — '+reason(tool),execute:tool.execute};
  }
  if(nativeId==='FusionHoleCommand'){
    const state=holeWizard.snapshot();
    const enabled=state.eligible&&state.stage==='idle'&&!sketch;
    return {name,icon,id:'fusion.hole.guided',enabled,title:name+' · Простое отверстие, цековка или зенковка'+(!enabled?' — '+state.disabledReason:''),execute:()=>holeWizard.start()};
  }
  if(nativeId==='SelectCommand'){
    return {name,icon,id:undefined,enabled:true,title:name,execute:()=>sketch?requestSketchSelection():navigation.setMode('select')};
  }
  const enabled=!!(item.children||action?.enabled);
  return {name,icon,id:action?.id,enabled,title:enabled?name:name+' — '+reason(action),execute:()=>{if(action?.enabled)run(action.id);}};
}

const normalize=(s:string)=>s.trim().toLowerCase().replaceAll('ё','е');
const nativeCommands=Object.keys(ref.commands).map(commandId=>({
  item:{id:commandId,kind:'native',commandId},label:normalize(nativeLabel(commandId)+(commandId===printId?' '+meshLabel+' экспорт 3d печать':'')),
}));
const additional=[drawing,bodyImport,actionItem('system.saveAs','system.save'),...Object.values(solidTools).flat(),...views];
export function searchRibbon(value:string,get:(id:string)=>CadUiAction){
  const needle=normalize(value);
  if(!needle)return [];
  const results=[
    ...nativeCommands.filter(entry=>entry.label.includes(needle)).map(entry=>entry.item),
    ...additional.filter(item=>normalize(get(item.id).label).includes(needle)),
  ];
  // Keep available commands reachable for broad searches such as «отверстие».
  return results.map(item=>ribbonCommand(item,get,false)).sort((a,b)=>Number(b.enabled)-Number(a.enabled)).slice(0,15);
}
