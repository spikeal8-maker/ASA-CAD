import {currentCadClientRoute} from '../browser/routes';
import {useEffect,useMemo,useState} from 'react';
import {createSharedBrowserSketchSolverClient} from '../browser/SharedBrowserSketchSolver';
import {CadApplicationImpl} from '../application/CadApplicationImpl';
import {BrowserPartRuntimeAdapter} from '../browser/BrowserPartRuntimeAdapter';
import {createEmptyCadDocument} from '../contracts/document';
import {registerFusionMeasureHost} from './fusion/FusionMeasureState';
import {registerFusionBoxApplication} from './fusion/FusionBox';
import {registerFusionRevolveApplication} from './fusion/FusionRevolve';
import {registerFusionOffsetApplication} from './fusion/FusionOffset';
import {registerFusionParametersApplication} from './fusion/FusionParametersStore';
import {registerFusionShellApplication} from './fusion/FusionShell';
import {registerFusionTrimExtendApplication} from './fusion/FusionTrimExtend';
import {registerFusionSketchFilletApplication} from './fusion/FusionSketchFillet';

/** The single document, runtime and history owner survives presentation changes. */
export function useCadApplicationSession(){
 const initialDocument=useMemo(()=>createEmptyCadDocument('part',{title:'Деталь 1'}),[]);
 const route=useMemo(currentCadClientRoute,[]);
 const runtime=useMemo(()=>new BrowserPartRuntimeAdapter(undefined,route.kind==='local-editor'?route.projectId:undefined),[route]);
 const app=useMemo(()=>new CadApplicationImpl(initialDocument,runtime,createSharedBrowserSketchSolverClient()),[initialDocument,runtime]);
 useEffect(()=>{
  const shapes=route.kind==='local-editor'?route.mode==='vassalite':
    route.kind==='editor'&&new URLSearchParams(window.location.search).get('editor')==='vassalite';
  if(!shapes||('connection' in navigator&&(navigator.connection as {saveData?:boolean})?.saveData))return;
  const prepare=()=>runtime.prepareForPlacement();
  if(typeof requestIdleCallback==='function'){
    const id=requestIdleCallback(prepare,{timeout:1800});
    return ()=>cancelIdleCallback(id);
  }
  const id=window.setTimeout(prepare,600);
  return ()=>clearTimeout(id);
 },[route,runtime]);
 const [revisionToken,setRevisionToken]=useState(0);
 useEffect(()=>{
  const unsubscribe=app.subscribe(()=>setRevisionToken(value=>value+1));
  const offMeasure=registerFusionMeasureHost(runtime,app),offBox=registerFusionBoxApplication(app),
   offRevolve=registerFusionRevolveApplication(app),offOffset=registerFusionOffsetApplication(app),
   offParameters=registerFusionParametersApplication(app),offTrimExtend=registerFusionTrimExtendApplication(app),
   offShell=registerFusionShellApplication(app),offSketchFillet=registerFusionSketchFilletApplication(app);
  return()=>{offSketchFillet();offShell();offParameters();offTrimExtend();offMeasure();offBox();offRevolve();offOffset();unsubscribe();app.dispose();};
 },[app,runtime]);
 const document=app.getDocument();
 return {route,initialDocument,app,revisionToken,document,state:app.getState(),
   renderModel:runtime.getRenderModel(document),runtimeState:runtime.getLoadState()};
}
