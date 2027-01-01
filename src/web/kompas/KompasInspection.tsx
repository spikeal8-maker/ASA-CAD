import React,{useEffect,useLayoutEffect,useSyncExternalStore} from 'react';
import {inspectionLabels,sharedAnalysis,isSurface,isFaceEdit} from './inspectionLabels';
import {candidates,inspector} from './kompasInspectionBindings';
import {kompasShell} from './kompasShellStore';
import {useKompasDesktop} from './useKompasDesktop';
import {fusionMeasurePanel} from '../fusion/FusionMeasureState';
import type {PartModelStageProps} from '../PartModelStage';
import {operationFields} from '../../contracts/operationFields';
import type {CadSketch,CadPartDocument,CadDimension} from '../../contracts/document';
import {useFeatureEditor} from '../useFeatureEditor';
import {InspectionDialog} from './SectionAnalysis';
import {KompasPrintModel} from './KompasPrintModel';
import {SketchInspection} from './SketchInspection';
import {MeasureCurves,MeasureSolids} from './MeasurePair';
import {MeasureEdges} from './MeasureEdges';
import {KIcon} from './KompasIcon';

function Resize({part,id}:{part:CadPartDocument;id:keyof typeof inspectionLabels}){
  const editor=useFeatureEditor();
  const fillet=id==='part.resizeFillet';
  const choices=candidates(part,fillet);
  return <InspectionDialog title={inspectionLabels[id]}>
    <p>{fillet?'Укажите скругление в истории построения.':'Выберите операцию, определяющую диаметр или смещение грани.'}</p>
    {choices.map((feature,i)=>{
      const fields=operationFields(feature,part).filter(f=>f.coordinate===undefined&&!f.angle&&!f.unit&&(fillet||f.circle||f.key==='hole.diameter'||f.key==='offset'));
      const enabled=editor.canEdit(feature);
      return <button type="button" className="k-resize-option" disabled={!enabled} key={feature.id}
        onClick={()=>{inspector.close();editor.edit(feature);}}>
        <strong>{i+1}. {feature.name}</strong>
        <small>{fields.map(f=>f.name+' '+(+f.value.toFixed(5))+' '+(part.units==='mm'?'мм':part.units)).join(' · ')}</small>
      </button>;
    })}
    {choices.length>0&&choices.every(f=>!editor.canEdit(f))&&<p role="alert">Дождитесь перестроения и завершите редактирование.</p>}
  </InspectionDialog>;
}

export function KompasInspection({stage,solved,edit}:{
  stage:PartModelStageProps;
  solved?:Readonly<CadSketch>|null;
  edit(id:CadDimension['id']):void;
}){
  const request=useSyncExternalStore(inspector.subscribe,inspector.snapshot);
  const measure=useSyncExternalStore(fusionMeasurePanel.subscribe,fusionMeasurePanel.isOpen);
  const part=stage.document;
  const active=stage.activeWorkspace==='sketch'?stage.activeSketch:null;
  const sketch=active&&solved?.id===active.id?solved:active;
  const own=request&&!sharedAnalysis(request.id)&&!isFaceEdit(request.id);
  const visible=own&&request.part===part&&request.sketchId===(active?.id??null)&&!measure&&!stage.activeCommand;
  const desktop=useKompasDesktop();
  useLayoutEffect(()=>{
    // On touch layouts the tree and the report share the same lower viewport.
    // Release that space once per report, leaving subsequent manual toggles alone.
    if(visible&&!desktop&&kompasShell.get().panelOpen)kompasShell.requestPanel('toggle');
  },[desktop,visible,request]);
  useLayoutEffect(()=>{
    if(own&&!visible)inspector.close();
    return ()=>{if(own&&inspector.snapshot()===request)inspector.close();};
  },[request,own,visible]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&visible){e.preventDefault();inspector.close();return;}
      if((e.ctrlKey||e.metaKey)&&e.code==='KeyP'&&!e.altKey&&!e.shiftKey&&
        !document.querySelector('dialog[open]')&&!kompasShell.commands.unavailable('part.print')){
        e.preventDefault();kompasShell.run('part.print','Печать');
      }
    };
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  },[visible]);
  if(!visible||isSurface(request.id)||isFaceEdit(request.id))return null;
  const {id}=request;
  if(id==='part.print'||id==='part.printPreview')
    return <KompasPrintModel part={part} sketch={sketch} direct={id==='part.print'}/>;
  if(id==='part.resizeFillet'||id==='part.resizeFace')return <Resize part={part} id={id}/>;
  const title=inspectionLabels[id];
  const curve=id.startsWith('part.')||id==='sketch.measureCurve';
  return <aside key={id} role="dialog" className="k-measure k-inspection" data-inspection={id} aria-label={title}>
    <header><KIcon name="measure" size={16}/><strong>{title}</strong>
      <button type="button" aria-label="Закрыть" onClick={inspector.close}>×</button></header>
    <div aria-live="polite">
      {id==='sketch.checkHelp'?<>
        <p>«Проверка наложения элементов» находит совпадающие участки отрезков, дуг и окружностей.</p>
        <p>«Проверка размеров» сравнивает значения с геометрией. Выберите строку, чтобы изменить управляющий размер.</p>
        <p>«Удалить результаты проверок» закрывает отчёт без изменения эскиза.</p>
      </>:sketch?
        curve?<MeasureCurves id={id} part={part} sketch={sketch} selected={stage.selectedSketchEntityId}/>:
          <SketchInspection id={id} part={part} sketch={sketch}
            select={stage.onSketchEntitySelect} dimension={d=>{inspector.close();edit(d);}}/>:
        id==='part.checkTangency'||id==='part.checkContinuity'||id==='part.measureDeviation'?
          <MeasureEdges stage={stage} id={id}/>:
          <MeasureSolids part={part} selected={stage.selectedPick} pair={id==='part.measureDistanceAngle'}/>}
    </div>
  </aside>;
}
