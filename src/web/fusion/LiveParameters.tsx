import {FullFilletFields, FilletKind} from '../FullFilletPanel';
import {useTouchConfirm} from '../useTouchConfirm';
import {PressPullFields} from './PressPullPanel';
import React,{useRef,useState,useSyncExternalStore} from 'react';
import {holeWizard} from './HoleWizard';
import {commitFusionChamfer,fusionChamferStore} from './FusionChamferState';
import type {ParameterPanelProps} from '../ParameterPanel';
import {action,run} from './liveActions';
import {LiveIcon} from './LiveIcon';
import {useFusionCirclePresentation} from './FusionCircleParameters';
import {useFusionArcPresentation} from './FusionArcParameters';
import {useFusionRectanglePresentation} from './FusionRectangleParameters';
import {focusCadEditor} from '../CadKeyboardHandler';
import {names, constraintHints} from './LiveParameterLabels';
import {solidFeatureParameters} from './FusionSolidParameters';
import {isPointTool} from '../../contracts/sketchChanges';
type Props={panel:ParameterPanelProps;fallback:React.ReactNode;embedded?:boolean;dimensionEditUnit?:string};
function Field({name,children}:{name:string;children:React.ReactNode}){return <label className="live-param-row"><span>{name}</span><div>{children}</div></label>;}
function Numeric({name,value,onChange,unit='мм'}:{name:string;value:number;onChange:(n:number)=>void;unit?:string}){return <Field name={name}><input type="number" step="any" aria-label={name} value={Number.isFinite(value)?value:''} onChange={e=>onChange(e.target.value===''?NaN:Number(e.target.value))}/><small>{unit}</small></Field>;}
export function LiveParameters({panel:p,fallback,embedded=false,dimensionEditUnit=''}:Props){
 const [collapsed,setCollapsed]=useState(false),[position,setPosition]=useState<{x:number;y:number}|null>(null),[busy,setBusy]=useState(false);
 const holeState=useSyncExternalStore(holeWizard.subscribe,holeWizard.snapshot);
 const chamferState=useSyncExternalStore(fusionChamferStore.subscribe,fusionChamferStore.snapshot);
 const confirm=useTouchConfirm();
 const box=useRef<HTMLElement>(null),drag=useRef<{dx:number;dy:number}|null>(null);
 const id=p.activeCommand||'',x=p.extrude;
 const circle=useFusionCirclePresentation(p.circleInput,p.onCancel,box);
 const arc=useFusionArcPresentation(p.arcInput,p.onCancel,box);
 const rectangle=useFusionRectanglePresentation(p,box);
 if(id==='part.measureEdge'||id==='part.measureArea'||isPointTool(id))return null;
 // Fusion Create Sketch has no dialog: a small prompt floats beside the origin
 // planes while the canvas and tree stay the only plane/face selectors.
 if(id==='part.sketch.create')return <section className="live-parameters live-create-sketch-hint" role="status" aria-label="Создать эскиз" data-command={id}>
  <p className="live-param-note">{p.selectedPick?.kind==='face'
    ? 'Создаём эскиз на грани…' : holeState.stage==='support'?'Укажите плоскую грань для отверстия':'Выберите плоскость или плоскую грань'}</p>
  <p className="live-param-note live-param-note-secondary">Эскиз создастся сразу. Esc отменяет команду.</p>
 </section>;
 let content:React.ReactNode=null,submit:(()=>void|Promise<unknown>)|null=null,valid=true;
 if(id==='part.fullFillet'){
  content=<><FilletKind panel={p}/><FullFilletFields panel={p}/></>;
  valid=p.fullFillet.valid;submit=p.fullFillet.commit;
 }else if(id==='part.offsetFace'){
  content=<PressPullFields p={p}/>;valid=p.pressPull.valid;submit=p.pressPull.commit;
 }else if(id==='sketch.line'){
  content=embedded?<div className="sketch-palette-native-row sketch-palette-feature-row">
   <span>Отрезок</span><div className="sketch-palette-line-buttons">
    <button type="button" aria-label="Отрезок по двум точкам" aria-pressed="true" title="Укажите начальную и конечную точки. Esc завершает ввод." onClick={()=>run('sketch.line')}><LiveIcon id="sketch.line" size={24}/></button>
    <button type="button" aria-label="Другой вариант линии — недоступен" title="Этот вариант инструмента пока не подключён." disabled><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 21 18-18" fill="none" stroke="#818181" strokeWidth="1.5" strokeDasharray="7 3"/></svg></button>
   </div>
  </div>:<><p className="live-param-note">Укажите начальную и конечную точки отрезка левой кнопкой мыши.</p><p className="live-param-note">Колесо мыши изменяет масштаб плоскости эскиза. Esc отменяет текущий ввод, сохраняя уже построенные элементы.</p><button type="button" onClick={p.onCancel}>Завершить ввод</button></>;
 }else if(id==='sketch.arc'){
  ({content,submit,valid}=arc);p={...p,onCancel:arc.cancel};
 }else if(id==='sketch.rectangle'){
  ({content,submit,valid}=rectangle);p={...p,onCancel:rectangle.cancel};
 }else if(id==='sketch.circle'){
  ({content,submit,valid}=circle);p={...p,onCancel:circle.cancel};
 }else if(id==='part.extrude'||id==='part.cutExtrude'||id==='part.fillet'){
  const solid=solidFeatureParameters(p,id,holeState);
  content=id==='part.fillet'?<><FilletKind panel={p}/>{solid.content}</>:solid.content;valid=solid.valid;
  submit=id==='part.extrude'?x.commit:id==='part.cutExtrude'?p.onCut:p.onFillet;
 }else if(id==='part.chamfer'){
  const distanceInvalid=!Number.isFinite(chamferState.distance)||chamferState.distance<=0;
  content=<><Field name="Рёбра"><span>{p.selectedPick?.kind==='edge'?'Ребро выбрано':'Выберите ребро в модели'}</span></Field><Numeric name="Расстояние" value={chamferState.distance} onChange={v=>fusionChamferStore.setDistance(v)}/>{distanceInvalid&&<p role="alert" className="live-param-error">Расстояние фаски должно быть больше 0</p>}{!distanceInvalid&&chamferState.error&&<p role="alert" className="live-param-error">{chamferState.error}</p>}</>;
  valid=p.selectedPick?.kind==='edge'&&!distanceInvalid&&!chamferState.busy;
  submit=()=>commitFusionChamfer();
 }else if(p.dimensionCreation.mode){
  const d=p.dimensionCreation,angular=d.mode==='angular';
  content=<><Field name="Объект"><span>{d.targetKind==='line-pair'?(d.secondaryEntityId?'Выбраны два отрезка':'Выберите два отрезка'):d.targetKind==='circle'?'Окружность':d.targetKind==='arc'?'Дуга':'Отрезок'}</span></Field><Numeric name={angular?'Угол':'Размер'} value={d.value} onChange={d.setValue} unit={angular?'°':'мм'}/><p className="live-param-note">Изменение размера перестраивает геометрию эскиза.</p></>;
  submit=async()=>{await d.commit();};valid=d.canCommit;
 }else if(id==='dimension.edit'){
  content=<Numeric name="Значение" value={p.dimensionEditValue} onChange={p.setDimensionEditValue} unit={dimensionEditUnit}/>;
  valid=Number.isFinite(p.dimensionEditValue)&&p.dimensionEditValue>0;
  // Return focus before disabling or unmounting the field. Otherwise the next
  // shortcut targets the page body and never reaches the CAD keyboard handler.
  const {onDimensionEdit, onCancel}=p;
  submit=()=>{focusCadEditor(box.current);return onDimensionEdit();};
  p={...p,onCancel:()=>{focusCadEditor(box.current);onCancel();}};
 }else if(constraintHints[id]){
  content=<><p className="live-param-note">{constraintHints[id]}</p><p className="live-param-note">Esc отменяет выбор.</p></>;
 }
 const commit=async()=>{if(!valid||!submit||busy)return;setBusy(true);try{await submit();}finally{setBusy(false);}};
 const title=p.extrude?.editingId?'Изменить операцию':names[id]||action(id)?.label||'Параметры команды';
 return <section className={'live-parameters'+(embedded?' live-parameters-embedded':'')} data-standard-parameters="" ref={box} role={embedded?'group':'dialog'} aria-label={title} data-command={id} data-feature-compact={embedded&&id==='sketch.line'} style={!embedded&&position?{left:position.x,top:position.y,right:'auto'}:undefined}
  onKeyDown={e=>{if(e.key==='Enter'&&submit&&(e.target as Element).matches('input,select')){e.preventDefault();e.stopPropagation();void commit();}if(e.key==='Escape'){e.stopPropagation();p.onCancel();}}}
  onPointerMove={e=>{if(!drag.current||!box.current)return;const r=box.current.getBoundingClientRect();setPosition({x:Math.max(0,Math.min(innerWidth-r.width,e.clientX-drag.current.dx)),y:Math.max(115,Math.min(innerHeight-42-r.height,e.clientY-drag.current.dy))});}}
  onPointerUp={e=>{drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}} onPointerCancel={()=>{drag.current=null;}}>
  <header onPointerDown={e=>{if(embedded||e.button!==0||(e.target as Element).closest('button'))return;const r=box.current!.getBoundingClientRect();drag.current={dx:e.clientX-r.left,dy:e.clientY-r.top};box.current!.setPointerCapture(e.pointerId);e.preventDefault();}}><button type="button" aria-label={collapsed?'Развернуть параметры':'Свернуть параметры'} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?'+':'−'}</button><strong>{embedded?'Параметры инструмента':title}</strong><button type="button" aria-label="Отменить команду" onClick={p.onCancel}>×</button></header>
  {!collapsed&&<><div className="live-param-body">{content||fallback}</div>{submit&&<footer><small>{id==='dimension.edit'?dimensionEditUnit:p.dimensionCreation.mode==='angular'?'°':'мм'}</small><button type="button" className="live-commit" ref={id==='part.offsetFace'?confirm:undefined} disabled={!valid||busy} onClick={()=>void commit()}>{busy?'Расчёт…':'ОК'}</button><button type="button" disabled={busy} onClick={p.onCancel}>Отмена</button></footer>}</>}
 </section>;
}
