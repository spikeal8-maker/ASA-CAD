import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import type {CadShellMainProps} from '../CadShellMain';
import type {DocumentTreeProps} from '../DocumentTree';
import type {ParameterPanelProps} from '../ParameterPanel';
import type {PartModelStageProps} from '../PartModelStage';
import {LiveParameters} from './LiveParameters';
import {LiveIcon} from './LiveIcon';
import {ViewCube} from './ViewCube';
import {MarkingMenu} from './MarkingMenu';
import {HoleWizardPanel} from './HoleWizardPanel';
import {FusionMeasurePanel} from './FusionMeasurePanel';
import {FusionBoxPanel} from './FusionBoxPanel';
import {FusionShellPanel} from './FusionShellPanel';
import {addFusionShellPick,getFusionShellStateFor,subscribeFusionShell} from './FusionShell';
import {FusionOffsetPanel} from './FusionOffsetPanel';
import {FusionParametersPanel} from './FusionParametersPanel';
import {SketchPalette} from './SketchPalette';
import {SketchPlaneCube} from './SketchPlaneCube';
import {useSketchView,toggleSketchDisplay,requestSketchView,setSketchPanMode,registerSketchDimensionEditor,requestSketchWorkspaceExit} from './sketchView';
import {holeWizard} from './HoleWizard';
import {navigation} from './navigation';
import {action,run,repeat,lastAction,reason} from './liveActions';
import type {CadDimensionId} from '../../contracts/ids';
import {acceptLiveLine,focusLineStage,handleLiveLineKey} from './LiveLineInput';
import {liveLineInteraction} from './LiveLineInteraction';
import {useRightDragGate} from './liveRightDrag';
import {DisplaySettingsMenu} from './DisplaySettingsMenu';
import {setPlanePickActive,getFusionDisplay,subscribeFusionDisplay} from './fusionDisplay';
import {setPlaneHoverEnabled} from '../viewport/planeHoverGate';
import {LiveNavIcon} from './LiveNavIcon';
import {useTree} from './useTree';
import {useFusionDocumentEscape} from './useFusionDocumentEscape';
export function CadShellMain(p:CadShellMainProps){
 const [treeOpen,setTreeOpen]=useTree(),[context,setContext]=useState<{x:number;y:number;selectionContext:boolean}|null>(null);
 const rightDrag=useRightDragGate();
 const contextFrame=useRef<number|null>(null);
 const closeContext=useCallback(()=>{
  if(contextFrame.current!==null)cancelAnimationFrame(contextFrame.current);
  contextFrame.current=null;
  // Keep the next Escape / numeric keystroke inside the active Line surface.
  if(liveLineInteraction.getSnapshot().active&&document.activeElement?.closest('.live-context'))focusLineStage();
  setContext(null);
 },[]);
 const [editingDimensionId,setEditingDimensionId]=useState<CadDimensionId|null>(null);
 const view=useSyncExternalStore(navigation.subscribe,navigation.snapshot);
 const sketchView=useSketchView();
 const holeState=useSyncExternalStore(holeWizard.subscribe,holeWizard.snapshot);
 const tree=React.isValidElement<DocumentTreeProps>(p.treeContent)?p.treeContent.props:null;
 const params=React.isValidElement<ParameterPanelProps>(p.parametersContent)?p.parametersContent.props:null;
 const part=tree?.document.kind==='part'?tree.document:null;
 // FUS/SCENE01 v2.2: re-arm the navigation scene state per document owner in the
 // render body, before any child viewport/driver mounts and attaches: a project
 // switch opens on its own fresh home pose, a same-document remount keeps v2.1 restore.
 navigation.beginScene(part?.documentId||null);
 const modelProps=React.isValidElement<PartModelStageProps>(p.modelContent)?p.modelContent.props:null;
 const renderModel=modelProps?.renderModel||null;
 const activeSketch=part?.sketches.find(s=>s.id===tree?.activeSketchId);
 const sketchMode=modelProps?.activeWorkspace==='sketch'&&!!activeSketch;
 const shellState=useSyncExternalStore(subscribeFusionShell,()=>getFusionShellStateFor(part),()=>getFusionShellStateFor(part));
 const shellMode=shellState.open&&!!part&&!sketchMode&&!p.activeCommand;
 let modelContent=p.modelContent;
 if(shellMode&&modelProps&&React.isValidElement<PartModelStageProps>(p.modelContent)){
  const basePick=modelProps.onPick;
  modelContent=React.cloneElement(p.modelContent as React.ReactElement<PartModelStageProps>,{
   selectionMode:'face',
   onPick:(pick)=>{
    if(pick.kind==='face'&&pick.sourceFeatureId&&part)addFusionShellPick(part,{sourceFeatureId:pick.sourceFeatureId,point:pick.point});
    basePick?.(pick);
   },
  });
 }
 const selectedEntity=activeSketch?.entities.find(e=>e.id===p.selectedSketchEntityId);
 const editingDimension=part?.dimensions.find(d=>d.id===editingDimensionId);
 const dimensionEditUnit=editingDimension?(editingDimension.type==='angular'?'°':'мм'):'';
 const editDimension=useCallback((id:CadDimensionId)=>{if(tree){setEditingDimensionId(id);tree.onEditDimension(id);}},[tree?.onEditDimension]);
 const treeContent=tree?React.cloneElement(p.treeContent as React.ReactElement<DocumentTreeProps>,{onEditDimension:editDimension}):p.treeContent;
 const orphanedSketchTool=!!part&&!activeSketch&&/^(sketch|constraint)\./.test(p.activeCommand||'');
 useEffect(()=>{if(orphanedSketchTool){p.cancelCommand();requestSketchWorkspaceExit();}},[orphanedSketchTool,p.cancelCommand]);
 function cancel(){
  if(!p.activeCommand)return;
  if(p.activeCommand==='sketch.line'){focusLineStage();liveLineInteraction.exitTool();return;}
  p.cancelCommand();
  if(sketchMode&&p.activeCommand==='dimension.edit'&&tree?.activeSketchId)tree.onEditSketch(tree.activeSketchId);
 }
 const dimensionCreation=params?.dimensionCreation;
 const missingDimensionTarget=!!dimensionCreation?.mode&&[dimensionCreation.entityId,dimensionCreation.secondaryEntityId].some(id=>id&&!activeSketch?.entities.some(entity=>entity.id===id));
 const missingEditedDimension=p.activeCommand==='dimension.edit'&&!!editingDimensionId&&!editingDimension;
 useEffect(()=>{if(missingDimensionTarget)dimensionCreation?.cancel();},[missingDimensionTarget,dimensionCreation?.cancel]);
 useEffect(()=>{if(missingEditedDimension)cancel();},[missingEditedDimension]);
 const liveParams=params?{...params,onCancel:cancel}:null;
 useEffect(()=>tree?registerSketchDimensionEditor(editDimension):undefined,[editDimension,!!tree]);
 useEffect(()=>{if(p.activeCommand!=='dimension.edit')setEditingDimensionId(null);},[p.activeCommand]);
 useEffect(()=>{navigation.setBounds(renderModel?.bounds||null);},[renderModel]);
 useEffect(()=>{holeWizard.sync({
  documentId:part?.documentId||null,activeWorkspace:modelProps?.activeWorkspace||'solid',
  activeCommand:p.activeCommand||null,activeSketchId:tree?.activeSketchId||null,
  bodyCount:part?.bodies.length||0,
  sketches:(part?.sketches||[]).map(s=>({id:s.id,entities:s.entities.map(e=>({id:e.id,type:e.type,diameter:e.type==='circle'?e.data.diameter:undefined,construction:e.type==='line'?e.data.construction:undefined}))})),
  features:(part?.features||[]).map(f=>({id:f.id,type:f.type,sketchId:(f.parameters as {sketchId?:string}).sketchId})),
 });},[part,modelProps?.activeWorkspace,p.activeCommand,tree?.activeSketchId]);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!(e.target as Element).closest('.live-context'))closeContext();};const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){closeContext();navigation.setMode('select');setSketchPanMode(false);}};document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);if(contextFrame.current!==null)cancelAnimationFrame(contextFrame.current);};},[closeContext]);
 useFusionDocumentEscape(p.activeCommand||null,cancel);
 function fit(){if(sketchMode)requestSketchView('fit');else run('view.fit');}
 function showContext(nextContext:{x:number;y:number;selectionContext:boolean}){
  // The shared selection and LiveTop's action bridge commit before menu mount.
  // This avoids rendering availability from the previous selected entity.
  if(contextFrame.current!==null)cancelAnimationFrame(contextFrame.current);
  if(sketchMode)contextFrame.current=requestAnimationFrame(()=>{contextFrame.current=null;setContext(nextContext);});else setContext(nextContext);
 }
 function openContext(e:React.MouseEvent<HTMLElement>){
  e.preventDefault();
  if(e.target instanceof Element&&e.target.closest('.live-context'))return;
  let selectionContext=false;
  if(sketchMode&&!p.activeCommand){
   const target=e.target instanceof Element?e.target:null;
   const entityId=target?.closest('[data-sketch-select-id]')?.getAttribute('data-sketch-select-id');
   const entity=activeSketch?.entities.find(item=>item.id===entityId);
   if(entity){modelProps?.onSketchEntitySelect(entity.id);selectionContext=true;}
   else{
    // The public null-selection callback clears the shared sketch selection.
    // A profile/empty context must never act on a previously selected entity.
    modelProps?.onBodySelect(null);
    // Test the already rendered profile. It remains a presentation hit, with
    // no second profile model and no fabricated product selection operation.
    for(const path of Array.from(e.currentTarget.querySelectorAll<SVGGeometryElement>('[data-sketch-layer="profiles"] path'))){
     const matrix=path.getScreenCTM();
     if(matrix&&path.isPointInFill(new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()))){selectionContext=true;break;}
    }
   }
  }
  const nextContext={x:sketchMode?e.clientX:Math.min(e.clientX,innerWidth-265),y:sketchMode?e.clientY:Math.min(e.clientY,innerHeight-305),selectionContext};
  // A right-button drag orbits the viewport; only a click opens the marking menu.
  // Linux engines deliver contextmenu while the button is still down, so the
  // click opens on pointerup (finishGesture); Windows opens here.
  if(rightDrag.beginContext(nextContext)==='open')showContext(nextContext);
 }
 function sketchKeys(e:React.KeyboardEvent<HTMLElement>){
  if(!sketchMode)return;
  if(e.key==='Escape'&&p.activeCommand==='dimension.edit'){e.preventDefault();e.stopPropagation();cancel();return;}
  if((e.target as Element).closest('input,textarea,select,button,[role="button"],[role="menu"],[contenteditable]'))return;
  const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
  const command=!ctrl&&!e.altKey&&key==='f'?'fit':ctrl&&(key==='+'||key==='=')?'zoom-in':ctrl&&key==='-'?'zoom-out':null;
  if(command){e.preventDefault();e.stopPropagation();requestSketchView(command);return;}
  if(e.key==='Enter'&&p.activeCommand){e.preventDefault();e.stopPropagation();void Promise.resolve(p.commitActiveCommand()).catch(error=>window.dispatchEvent(new CustomEvent('asa-live-error',{detail:String(error)})));}
 }
  useEffect(()=>{const active=p.activeCommand==='part.sketch.create';setPlanePickActive(active);setPlaneHoverEnabled(active);return()=>{setPlanePickActive(false);setPlaneHoverEnabled(false);};},[p.activeCommand]);
  const display=useSyncExternalStore(subscribeFusionDisplay,getFusionDisplay,getFusionDisplay);
 return <main className="live-workarea" data-workspace={sketchMode?'sketch':'solid'} data-active-command={p.activeCommand||''} data-grid-visible={display.gridVisible?'on':'off'} data-grid-mode={display.gridMode} data-plane-pick={display.planePickActive?'active':'off'}
  onKeyDown={sketchKeys} onKeyDownCapture={event=>{if(sketchMode&&p.activeCommand==='sketch.line')handleLiveLineKey(event);}}>
  <section className="live-scene" aria-label="Область моделирования" onPointerDown={rightDrag.onPointerDown} onPointerMove={rightDrag.onPointerMove} onPointerUp={e=>{if(e.button!==2)return;const pending=rightDrag.finishGesture();if(pending)showContext(pending);}} onContextMenu={openContext}>{modelContent}</section>
  <aside className={'live-tree '+(!treeOpen?'collapsed':'')}><header><button type="button" aria-label={treeOpen?'Свернуть обозреватель':'Развернуть обозреватель'} onClick={()=>setTreeOpen(v=>!v)}>{treeOpen?'«':'»'}</button><span>ОБОЗРЕВАТЕЛЬ</span><button type="button" aria-label="Скрыть дерево" onClick={()=>setTreeOpen(false)}>−</button></header>{treeOpen&&<div className="live-tree-body">{treeContent}</div>}</aside>
  {sketchMode?<SketchPlaneCube view={sketchView}/>:<ViewCube/>}
  {holeState.stage!=='idle'&&<HoleWizardPanel state={holeState} activeCommand={p.activeCommand||null} cancelActive={p.cancelCommand} clearCutError={params?.extrude.clearCutError}/>}
  <FusionMeasurePanel document={part} activeSketch={activeSketch??null} selectedSketchEntityId={p.selectedSketchEntityId??null} workspace={modelProps?.activeWorkspace||'solid'}/>
  <FusionBoxPanel document={part} activeCommand={p.activeCommand||null} workspace={sketchMode?'sketch':'solid'}/>
  <FusionShellPanel document={part} activeCommand={p.activeCommand||null} workspace={sketchMode?'sketch':'solid'}/>
  <FusionOffsetPanel document={part} activeSketch={activeSketch??null} selectedSketchEntityId={p.selectedSketchEntityId??null} activeCommand={p.activeCommand||null} workspace={sketchMode?'sketch':'solid'}/>
  <FusionParametersPanel document={part} activeCommand={p.activeCommand||null} workspace={sketchMode?'sketch':'solid'}/>
  {sketchMode?<SketchPalette settings={sketchView.settings}
    onToggle={toggleSketchDisplay} supportLabel={sketchView.active?.supportLabel||activeSketch?.support||'Эскиз'}
    onLookAt={()=>requestSketchView('look-at')} construction={action('sketch.construction')}
    constructionChecked={selectedEntity?.type==='line'&&!!selectedEntity.data.construction} finish={action('sketch.finish')}
    parameters={p.activeCommand&&liveParams?<LiveParameters panel={liveParams} fallback={p.parametersContent} dimensionEditUnit={dimensionEditUnit} embedded/>:null}/>
    :p.activeCommand&&liveParams&&<LiveParameters panel={liveParams} fallback={p.parametersContent} dimensionEditUnit={dimensionEditUnit}/>}
  <div className="live-navigation" role="toolbar" aria-label="Навигация по модели">
   <button type="button" aria-label="Главный вид модели" title="Главный вид" onClick={()=>sketchMode?requestSketchView('reset'):navigation.home()}><LiveNavIcon id="home"/></button>
   <button type="button" aria-label="Панорамирование" title="Панорамирование · средняя кнопка" aria-pressed={sketchMode?sketchView.panMode:view.mode==='pan'} onClick={()=>sketchMode?setSketchPanMode(!sketchView.panMode):navigation.setMode(view.mode==='pan'?'select':'pan')}><LiveNavIcon id="hand"/></button>
   <button type="button" aria-label="Орбита" disabled={sketchMode} title={sketchMode?'Вращение при редактировании эскиза пока недоступно':'Орбита · Shift + средняя кнопка'} aria-pressed={!sketchMode&&view.mode==='orbit'} onClick={()=>navigation.setMode(view.mode==='orbit'?'select':'orbit')}><LiveNavIcon id="orbit"/></button>
   <button type="button" aria-label="Выбор объектов" title="Выбор объектов" aria-pressed={sketchMode?!sketchView.panMode:view.mode==='select'} onClick={()=>sketchMode?setSketchPanMode(false):navigation.setMode('select')}><LiveNavIcon id="select"/></button><i/>
   <button type="button" aria-label="Приблизить" title="Приблизить" onClick={()=>sketchMode?requestSketchView('zoom-in'):navigation.zoom(.8)}><LiveNavIcon id="zoomIn"/></button><button type="button" aria-label="Отдалить" title="Отдалить" onClick={()=>sketchMode?requestSketchView('zoom-out'):navigation.zoom(1.25)}><LiveNavIcon id="zoomOut"/></button>
   <button type="button" aria-label="Показать всё" title="Показать всё" onClick={fit}><LiveNavIcon id="fit"/></button><i/><DisplaySettingsMenu/>
  </div>
  <div className="live-timeline" aria-label="История построения"><div className="live-timeline-playback" role="group" aria-label="Прокрутка истории (пока не реализована)"><button type="button" disabled aria-label="В начало истории — прокрутка истории пока не реализована" title="Прокрутка истории пока не реализована">|◀</button><button type="button" disabled aria-label="Предыдущий элемент — прокрутка истории пока не реализована" title="Прокрутка истории пока не реализована">◀</button><button type="button" disabled aria-label="Воспроизвести историю — прокрутка истории пока не реализована" title="Прокрутка истории пока не реализована">▶</button><button type="button" disabled aria-label="Следующий элемент — прокрутка истории пока не реализована" title="Прокрутка истории пока не реализована">▶</button><button type="button" disabled aria-label="В конец истории — прокрутка истории пока не реализована" title="Прокрутка истории пока не реализована">▶|</button></div>{part?.sketches.map(s=><button type="button" key={s.id} data-timeline-sketch={s.id} title={'Редактировать '+s.name} onClick={()=>tree?.onEditSketch(s.id)}><LiveIcon id="SketchCreate" size={22}/></button>)}{part?.features.map(f=><span key={f.id} data-timeline-feature={f.id} title={f.name}><LiveIcon id={f.type==='extrude'?'Extrude':f.type==='fillet'?'FusionFilletEdgesCommand':f.type==='shell'?'FusionShellBodyCommand':'part.cutExtrude'} size={23}/></span>)}<b className="live-timeline-cursor"/></div>
  {context&&<MarkingMenu x={context.x} y={context.y} selectionContext={context.selectionContext} workspace={sketchMode?'sketch':'solid'} activeCommand={p.activeCommand} commit={p.activeCommand==='sketch.line'?acceptLiveLine:p.commitActiveCommand} cancel={cancel} close={closeContext}/>}

 </main>;
}
