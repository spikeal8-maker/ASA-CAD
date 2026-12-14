import type { Lettering, MeasureFormat } from '../../../contracts/drawingText';
import {cutRound} from './curveIntersections';
import {accept,compute,isExtra,steps,type ExtraMode} from './extraTools';
import { vectorEdit } from './vectorEdit';
import { construction, checkBase, construct, isConstruction, reference, type Construction } from './construction';
import { hintByMode } from './modeHints';
import { isEdit,type EditOp } from './operations';
import {profiles} from '../../../contracts/drawingFeatures';
import {clipAt} from '../../../contracts/curveClip';
import {trimAt} from '../../../contracts/trimPlan';
import {curveNames,isCurve} from '../../../contracts/curvePlan';
import { useOperations } from './useOperations';
import { baseLayer, visibleEntities } from '../../../contracts/draftLayers';
import { useLayoutEffect, useState } from 'react';
import { canonicalGeometry, linkDimension, canHatch, distance, isRound, validateGeometry, type DraftDocument, type DraftEntity, type DraftGeometry, type DraftType, type Point, type Stroke } from '../../../contracts/drafting';
import type { WorkspaceProps } from '../WorkspaceProps';
import type { CadApplication } from '../../../contracts/application';
import type { CadDraftId, CadSheetId } from '../../../contracts/ids';
import { editEnd, hints, parallel, toolIds, translated } from './geometry';

export type DraftMode = ExtraMode | Construction | EditOp | DraftType | 'select' | 'distance' | 'pan' | 'trim' | 'extend' | 'offset' | 'hatch' | 'centerMark' | 'layers' | 'sheet';
export type DraftController = ReturnType<typeof useDraftCommands>;
export function useDraftCommands(app: CadApplication, doc: DraftDocument, setPendingEdit: WorkspaceProps['setPendingEdit'], snap:boolean) {
  const sheetKey='asa-cad:last-sheet:'+doc.documentId;
  const [sheetId,chooseSheet] = useState<CadSheetId|undefined>(()=>{
    try{return (sessionStorage.getItem(sheetKey)??undefined) as CadSheetId|undefined;}catch{return undefined;}
  });
  const sheets = doc.kind === 'drawing' ? doc.sheets : [];
  const sheet = sheets.find(s => s.id === sheetId) ?? sheets[0];
  useLayoutEffect(()=>{
    if(sheet)try{sessionStorage.setItem(sheetKey,sheet.id);}catch{/* optional */}
  },[sheetKey,sheet?.id]);
  const features=(doc.kind==='fragment'?doc:sheet).features??[];
  const layers=(doc.kind==='drawing' ? sheet.layers : doc.layers) ?? [];
  const [activeLayer,chooseLayer]=useState(baseLayer);
  const layer=layers.some(l=>l.name===activeLayer && l.visible) ? activeLayer : baseLayer;
  const list=visibleEntities(doc.kind==='drawing'?sheet.entities:doc.entities,layers);
  const [selectedId,select] = useState<CadDraftId>();
  const selected = list.find(e => e.id===selectedId);
  const [mode,setMode] = useState<DraftMode>('select');
  const [arcStep,setArcStep]=useState(false);
  const [origin,setOrigin]=useState<Point>();
  const [auto,setAuto]=useState(false);
  const [points,setPoints] = useState<Point[]>([]);
  const [style,setStyle] = useState<Stroke>('main');
  const [text,setText] = useState('');
  const [lettering,setLettering]=useState<Lettering>({}), [measure,setMeasure]=useState<MeasureFormat>({});
  const [sides,setSides] = useState(6);
  const [refs,referenceObjects]=useState<DraftEntity[]>([]);
  const [sweep,setSweep]=useState(90);
  const [instances,setInstances]=useState(6);
  const [gap,setGap] = useState(5);
  const [direction,setDirection] = useState<NonNullable<DraftGeometry['direction']>>('aligned');
  const [error,warn] = useState('');
  const [panel,showPanel] = useState<'tree'|'props'>('tree');
  useLayoutEffect(()=>{ start(); },[sheet?.id,doc]);
  const type = mode in toolIds ? mode as DraftType : null;
  const radial = type === 'diameter' || type === 'radius';
  const build=isConstruction(mode)?mode:null;
  const baseHint=build?reference(build):'';
  const extra=isExtra(mode)?mode:null;
  const step=extra?steps[extra][points.length]:'';
  const targetStep=step?.startsWith('#');
  const hint = auto&&arcStep ? construction.arcThree[points.length] : extra ? step?.replace(/^#/,'') : build ? (!selected&&baseHint||construction[build][points.length]) : radial && !selected ? 'Укажите окружность или дугу'
    : type ? hints[type][Math.min(points.length,hints[type].length-1)] : hintByMode[mode as keyof typeof hintByMode];

  function start(next:DraftMode='select', keep?:DraftEntity) {
    setAuto(false);setArcStep(false);setOrigin(undefined);referenceObjects([]);
    if(style==='auxiliary')setStyle('main');
    setMeasure({}); setLettering(next==='text'?{align:'start'}:{});
    setMode(next); setPoints([]); warn('');
    const target = keep;
    select(target?.id);
    showPanel(next==='select' && !target || next==='pan' ? 'tree' : 'props');
    if (next==='text' || next==='leader') setText('');
  }
  function changeSheet(id?:CadSheetId) { start(); chooseSheet(id); }
  function geometry(p:Point[]):DraftGeometry {
    return { type:type!, points:p, ...(layer===baseLayer?{}:{layer}), style: mode==='axis' ? 'center' : ['linear','angular','radius','diameter','leader'].includes(mode) ? 'thin' : style,
      ...(['linear','angular','radius','diameter','text','leader'].includes(mode)?{lettering}:{}),
      ...(['linear','angular','radius','diameter'].includes(mode)?{measure}:{}),
      ...(mode==='text'||mode==='leader'?{text}:{}), ...(mode==='polygon'?{sides}:{}),
      ...(mode==='linear'?{direction}:{}), ...(radial ? {source:selected?.id} : {}) };
  }
  async function commit(g:DraftGeometry, entityId?:CadDraftId, end?:Point) {
    if (snap && !entityId) g=linkDimension(g,list);
    const payload={sheetId:sheet?.id, geometry:g};
    const result = await app.execute(entityId ? {id:'draft.update',payload:{...payload,entityId}} : {id:'draft.create',payload});
    if (!result.ok) { warn(result.error?.message ?? 'Не удалось построить объект'); return false; }
    warn('');
    if(auto && type==='line' && !entityId){
      const last=end??g.points[1];
      if(origin&&distance(last,origin)<1e-6){setOrigin(undefined);setPoints([]);}
      else {setOrigin(origin??(end?points[0]:g.points[0]));setPoints([last]);}
      setArcStep(false);
    }else setPoints([]);
    const id=entityId ?? result.createdIds?.[0] as CadDraftId;
    if (type||build) {
      select(undefined);
    } else {
      start('select');
      select(id); showPanel('props');
    }
    return true;
  }
  async function remove() {
    if (!selected) return;
    const r=await app.execute({id:'draft.delete',payload:{sheetId:sheet?.id, entityId:selected.id}});
    if (!r.ok) warn(r.error?.message ?? 'Ошибка удаления');
    else start();
  }
  const ops=useOperations(app,sheet?.id,selected,select,warn,()=>start(),commit,gap,(doc.kind==='fragment'?doc:sheet).equations?.rules??[]);
  function pick(p:Point, e?:DraftEntity) {
    warn('');
    try {
      if(extra){
        if(targetStep&&(!e||!accept(extra,points.length,e)||refs.some(ref=>ref.id===e.id)))throw Error(hint);
        const targets=targetStep?[...refs,e!]:refs;
        const next=[...points,p];
        if(next.length<steps[extra].length){
          referenceObjects(targets);setPoints(next);return;
        }
        if(isCurve(extra))return void ops.buildPlan({kind:'curve',mode:extra,controls:next,lo:0,hi:1},curveNames[extra],style,layer);
        if(extra==='roundAll')return void ops.buildPlan({kind:'round',sides:[targets[0]],point:next[0],radius:gap,all:true},'Скруглить все углы');
        if(extra==='trimSpan')return void ops.buildPlan(trimAt(targets[0],next[0],list,next[1]),'Усечение участка');
        const result=compute(extra,next,targets,list,gap,instances,style,layer===baseLayer?undefined:layer,sweep);
        if(!result.add.length&&!window.confirm('Удалить объектов — '+result.remove?.length+'?')){start();return;}
        if(result.update)void commit(result.add[0],result.update);
        else void ops.batch(result.add,result.remove);
        return;
      }
      if(build){
        if(baseHint&&!selected){select(checkBase(build,e).id);return;}
        const next=[...points,p];
        if(next.length<construction[build].length)setPoints(next);
        else void commit(construct(build,next,style,layer===baseLayer?undefined:layer,selected));
        return;
      }
      if((mode==='copyVector'||mode==='reflectLine')&&selected){
        if(!points.length){setPoints([p]);return;}
        const g=vectorEdit(selected,points[0],p,mode==='copyVector');
        if(mode==='copyVector'||ops.values.copy)void ops.batch([g]);
        else if(g.type!==selected.type)void ops.batch([g],[selected.id]);
        else void commit(g,selected.id);
        return;
      }
      if(isEdit(mode))return ops.pick(mode,p,e);
      if (mode==='distance') {setPoints(points.length===2?[p]:[...points,p]);return;}
      if (mode==='select') { start('select',e); return; }
      if (mode==='trim' || mode==='extend') {
        if (!e) throw Error('Укажите отрезок');
        if(mode==='trim'&&e.type==='polyline'){
          const f=features.find(t=>t.ids.includes(e.id));
          if(f?.plan.kind!=='curve')throw Error('Для усечения нужен сплайн, кривая Безье или эллиптическая дуга');
          const all=doc.kind==='fragment'?doc.entities:sheet.entities;
          const curves=profiles(features,new Map(all.map(t=>[t.id,t])));
          const plan=clipAt(f.plan,new Map(list.map(t=>[t.id,t])),p,curves,e.id);
          return void ops.changePlan(f.key,plan,'Усечение · '+f.name);
        }
        if(mode==='trim'){
          const all=doc.kind==='fragment'?doc.entities:sheet.entities;
          return void ops.buildPlan(trimAt(e,p,list,undefined,profiles(features,new Map(all.map(t=>[t.id,t])))),'Усечение до границы');
        }
        if(isRound(e)){
          const add=cutRound(e,p,list,mode==='extend');
          if(e.type==='arc'&&add.length===1)void commit({...e,points:add[0].points},e.id);
          else void ops.batch(add,[e.id]);
          return;
        }
        void commit(editEnd(e,p,list,mode==='extend'),e.id); return;
      }
      if (mode==='offset') {
        if (selected) void commit(parallel(selected,p,gap));
        else if (e && ['line','axis','circle','arc'].includes(e.type)) select(e.id);
        else throw Error('Выберите отрезок или окружность');
        return;
      }
      if (mode==='hatch') {
        if (!e || !canHatch(e)) throw Error('Нужен прямоугольник, окружность, эллипс, многоугольник или замкнутая ломаная');
        void commit({...e,hatch:!e.hatch,solid:false},e.id); return;
      }
      if (mode==='centerMark') {
        if (!e || !isRound(e)) throw Error('Укажите окружность или дугу');
        void commit({...e,centerMark:!e.centerMark},e.id); return;
      }
      if (!type) return;
      if (radial && !selected) {
        if (!e || !isRound(e)) throw Error('Укажите окружность или дугу');
        select(e.id); return;
      }
      const next = [...points,p];
      if (points.length && distance(points[0],p)<1e-5 && points.length===1) throw Error('Укажите другую точку');
      if(auto&&arcStep){
        if(next.length===3)void commit(construct('arcThree',next,style,layer===baseLayer?undefined:layer),undefined,p);
        else setPoints(next);
        return;
      }
      if (type==='polyline') {
        if (points.length>=3 && distance(points[0],p)<1e-5) void commit(geometry(next));
        else setPoints(next);
      } else if (next.length===hints[type].length) void commit(geometry(next));
      else setPoints(next);
    } catch (reason) { warn((reason as Error).message); }
  }
  function preview(p?:Point) {
    if(mode==='distance' && points.length && (points[1]||p))return {type:'line',style:'thin',points:[points[0],points[1]??p!]} as DraftGeometry;
    if (!p) return;
    try {
      if((mode==='copyVector'||mode==='reflectLine')&&selected&&points[0])return vectorEdit(selected,points[0],p,mode==='copyVector');
      if (mode==='offset' && selected) return parallel(selected,p,gap);
      if(build){
        const next=[...points,p];
        if(baseHint&&!selected)return;
        if(next.length===construction[build].length)return construct(build,next,style,undefined,selected);
        if(points.length)return {type:'polyline',points:next,style:'thin'} as DraftGeometry;
        return;
      }
      if (!type || radial && !selected) return;
      const next = [...points,p];
      if(auto&&arcStep&&next.length===3)return construct('arcThree',next,style,undefined);
      if (next.length<hints[type].length) {
        if (next.length<2) return;
        return {type:'polyline', points:type==='angular' && points.length===2 ? [points[1],points[0],p] : next, style:'thin'} as DraftGeometry;
      }
      const g = canonicalGeometry(geometry(next));
      validateGeometry(g);
      return g;
    } catch { return; }
  }
  function extraPreview(p?:Point){
    if(!p||!extra||targetStep)return [];
    const next=[...points,p];
    if((extra==='clearBox'||['stretchBox','scaleBox','rotateBox'].includes(extra))&&points.length===1)
      return [{type:'rectangle' as const,points:next,style:'thin' as const}];
    if(next.length!==steps[extra].length)return [];
    try{return compute(extra,next,refs,list,gap,instances,style,undefined,sweep).add;}catch{return [];}
  }
  function arraySelection(items:DraftEntity[]){
    if(mode!=='array')return;
    referenceObjects(items);
    select(undefined);
    warn('');
  }
  return { arraySelection,arcStep,origin,toggleArc:()=>{setArcStep(!arcStep);setPoints(points.slice(0,1));warn('');},
    features,extra,refs,sweep,setSweep,extraPreview,targetStep,instances,setInstances,build,baseHint,backPoint:()=>{
    if(extra&&steps[extra][points.length-1]?.startsWith('#'))referenceObjects(refs.slice(0,-1));
    if(auto&&points.length===1)setOrigin(undefined);
    setPoints(points.slice(0,-1));warn('');},auto,setAuto,ops,lettering,setLettering,measure,setMeasure,toDimension:()=>{setMode('linear');setDirection('aligned');},setPendingEdit,layer,layers,chooseLayer,mode,type,selected,list,sheets,sheet,changeSheet,points,style,setStyle,text,setText,sides,setSides,gap,setGap,
    direction,setDirection,hint,error,warn,panel,showPanel,start,commit,remove,pick,geometry,preview,radial,
    copy:()=>{ if (selected) void commit(translated(selected,[5,5])); },
    finish:()=>{ if (type==='polyline' && points.length>=2) void commit(geometry(points)); },
  };
}
