import React,{useEffect,useState} from 'react';
import {actionId,constructionTools,sketchAnnotations,makesBody} from '../contracts/construction';
import type {CadApplication,CadApplicationState} from '../contracts/application';
import type {CadUiActionBindings,CadUiActionExecutor} from './CadUiAction';
import type {PartSketchWorkspace} from './PartCadUiActionCatalogTypes';
import type {useDocumentReplacementGuard} from './useDocumentReplacementGuard';
import {usePartCadUiActionCatalog} from './usePartCadUiActionCatalog';
import {workshop} from './fusion/WorkshopActions';
import {WorkshopDialog} from './fusion/WorkshopDialog';
import {ResourceDialog} from './fusion/ResourceDialog';
import {resources,resourceIds} from './fusion/Resources';
import {ConstructionPanel} from './construction/ConstructionPanel';
import type {Preview} from './construction/ConstructionView';

export function usePartActions(app:CadApplication,workspace:PartSketchWorkspace,state:CadApplicationState,
  r:ReturnType<typeof useDocumentReplacementGuard>,undo:CadUiActionExecutor,redo:CadUiActionExecutor,
  rebuild:CadUiActionExecutor,requestView:(label:string)=>void,bindings:CadUiActionBindings){
  const [dialog,open]=useState<{tool:string;doc:typeof workspace.part}|null>(null);
  const [preview,show]=useState<Preview>(null);
  const {part,activeCommand}=workspace;
  const close=()=>{open(null);show(null);};
  const reason=!part?'Откройте деталь':activeCommand?'Завершите текущую команду':
    undefined;
  const sketch=workspace.activeWorkspace==='sketch';
  useEffect(()=>{if(reason||part!==dialog?.doc||sketch&&!sketchAnnotations.has(dialog?.tool??''))close();},[part,reason,sketch]);
  const actions=Object.fromEntries(Object.keys(constructionTools).map(tool=>{
    const disabledReason=reason??(sketch&&!sketchAnnotations.has(tool)?'Завершите эскиз для построения в 3D':undefined)??(makesBody(tool)?!app.getCommandAvailability('feature.objects').enabled?
      'Откройте деталь с исходными фигурами ASA 3D или новую деталь':tool.startsWith('cut')&&!part?.bodies.length?
      'Постройте исходное тело для выреза':undefined:undefined);
    return [actionId(tool),{
      enabled:!disabledReason,disabledReason,execute:()=>{if(!disabledReason){show(null);open({tool,doc:part});}},
    }];
  }));
  const other={...resourceIds,...Object.fromEntries(Object.keys(workshop).map(k=>[k,'part.workshop.'+k]))};
  for(const [tool,id] of Object.entries(other)){
    const disabledReason=reason??(sketch?'Завершите эскиз':undefined);
    actions[id]={enabled:!disabledReason,disabledReason,execute:()=>{if(!disabledReason){show(null);open({tool,doc:part});}}};
  }
  const uiActions=usePartCadUiActionCatalog({
    workspace, canUndo:state.canUndo, canRedo:state.canRedo,
    newDocument:r.newDocument,open:r.openDocument,save:r.saveDocument,undo,redo,rebuild,
    horizontalConstraint:workspace.applyHorizontalConstraint,verticalConstraint:workspace.applyVerticalConstraint,
    fixedConstraint:workspace.applyFixedConstraint,concentricConstraint:workspace.beginConcentricConstraint,
    equalConstraint:workspace.beginEqualConstraint,symmetricConstraint:workspace.beginSymmetryConstraint,
    pointOnCurveConstraint:workspace.beginPointOnCurveConstraint,requestView,
  },{...bindings,...actions});
  const construction=dialog&&part&&dialog.doc===part&&!reason&&
    (Object.hasOwn(workshop,dialog.tool)?
      <WorkshopDialog key={dialog.tool} tool={dialog.tool} app={app} part={part} close={close} rule={()=>open({tool:'plasticRule',doc:part})}/>:
      Object.hasOwn(resources,dialog.tool)?<ResourceDialog key={dialog.tool} tool={dialog.tool} app={app} part={part} close={close} fit={()=>requestView('fit')}/>:<ConstructionPanel key={dialog.tool} tool={dialog.tool} part={part} app={app} workspace={workspace} show={show} close={close}/>);
  return {uiActions,construction,preview};
}
