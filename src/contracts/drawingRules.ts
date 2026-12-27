import {evaluateFeatures,type Feature,type FeatureAction} from './drawingFeatures';
import type {DraftLayer} from './draftLayers';
import {evaluateRepeats,type RepeatAction,type RepeatFeature} from './drawingRepeats';
import type {CadDraftId,CadSheetId} from './ids';
import type {CadDrawingDocument} from './document';
import type {DraftEntity,Point} from './drafting';
import type {ProfilePattern} from './profilePattern';

export const ruleNames={
  length:'Длина',dx:'Размер по X',dy:'Размер по Y',radius:'Радиус',diameter:'Диаметр',angle:'Угол',
  horizontal:'Горизонтальность',vertical:'Вертикальность',fixed:'Зафиксировать',
  coincident:'Совпадение точек',parallel:'Параллельность',perpendicular:'Перпендикулярность',
  equal:'Равенство',tangent:'Касание',concentric:'Концентричность',pointOnCurve:'Точка на прямой',symmetric:'Симметрия'
};
export type RuleKind=keyof typeof ruleNames;
export type Port='a'|'b'|'c';
export interface DrawingRule {
  kind:RuleKind;ids:CadDraftId[];ports?:Port[];value?:number;off?:boolean;
  lock?:Point[];
}
export type ParamAction=FeatureAction|RepeatAction|{op:'solve';rules:DrawingRule[];seed?:{id:CadDraftId;points:Point[]}}|{op:'replay';index:number};
export interface EquationSet {rules:DrawingRule[];dof:number|null;redundant:boolean}
export interface Revision {
  // Positions relative to the corresponding side of the edit, not topology references.
  items:{index:number;entity:DraftEntity}[];
  /** Stored only on the sheet owning the model views. */
  references?:Pick<CadDrawingDocument,'linkedDocuments'|'modelReferences'>;
  append?:{key:CadDraftId;ids:CadDraftId[];step:import('./pathPlan').Step};
  features?:Feature[];layers?:DraftLayer[];repeats?:RepeatFeature[];equations?:EquationSet;patterns?:ProfilePattern[];
}
export interface DrawingTrack {
  cursor:number;
  steps:{label:string;before:Revision;after:Revision;rebuild?:{id:string;sheets:CadSheetId[]}}[];
}
export interface DrawingState {
  features?:Feature[];
  layers?:DraftLayer[];
  entities:DraftEntity[];
  equations?:EquationSet;
  track?:DrawingTrack;
  repeats?:RepeatFeature[];
  patterns?:ProfilePattern[];
}
export const isDriver=(kind:RuleKind)=>['length','dx','dy','radius','diameter','angle'].includes(kind);
export const arity=(kind:RuleKind)=>kind==='symmetric'?3:
  ['angle','parallel','perpendicular','equal','tangent','concentric','coincident','pointOnCurve'].includes(kind)?2:1;
export const supported=(e:DraftEntity)=>e.type==='line'||e.type==='circle'||e.type==='arc';
export function port(e:DraftEntity,s:Port):Point{
  const [a,b,c]=e.points;
  if(e.type==='line'&&s!=='c')return s==='a'?a:b;
  if(e.type==='arc')return s==='a'?b:s==='b'?c:a;
  if(e.type==='circle'&&s==='c')return a;
  throw Error('Укажите допустимую точку объекта');
}
export function checkRules(state:DrawingState,rules:DrawingRule[]){
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  if(!Array.isArray(rules)||rules.length>3000)throw Error('Проверьте список ограничений');
  for(const r of rules){
    const {ids,kind:k,ports:p,value}=r;
    if(!Object.hasOwn(ruleNames,k)||!Array.isArray(ids)||ids.length!==arity(k)||new Set(ids).size!==ids.length||
      ids.some(id=>!byId.has(id)||!supported(byId.get(id)!)))throw Error('Снимите ограничения до удаления или замены объекта');
    const [a,b,c]=ids.map(id=>byId.get(id)!);
    const line=a.type==='line',other=b?.type==='line';
    if(['horizontal','vertical','length','dx','dy'].includes(k)&&!line||
      ['radius','diameter'].includes(k)&&line||['angle','perpendicular','parallel'].includes(k)&&!(line&&other)||
      k==='equal'&&line!==other||k==='tangent'&&line&&other||k==='concentric'&&(line||other)||
      k==='pointOnCurve'&&!other||k==='symmetric'&&c.type!=='line')
      throw Error('Несовместимые объекты для ограничения «'+ruleNames[k]+'»');
    if(isDriver(k)&&(!Number.isFinite(value)||value!<=0||k==='angle'&&value!>=360))
      throw Error('Введите положительный размер или угол меньше 360°');
    const n=k==='pointOnCurve'?1:k==='coincident'||k==='symmetric'?2:0;
    for(let i=0;i<n;i++){
      if(!p||!['a','b','c'].includes(p[i]))throw Error('Выберите опорные точки');
      port(byId.get(ids[i])!,p[i]);
    }
    if(k==='fixed'&&(!Array.isArray(r.lock)||r.lock.length!==a.points.length||
      r.lock.some(q=>!Array.isArray(q)||q.length!==2||!q.every(Number.isFinite))))throw Error('Нет положения фиксации');
  }
}
export function checkDrawingState(state:DrawingState){
  evaluateFeatures(state);
  evaluateRepeats(state);
  if(state.equations)checkRules(state,state.equations.rules);
  const h=state.track;
  if(h&&(!Array.isArray(h.steps)||!Number.isInteger(h.cursor)||h.cursor<0||h.cursor>h.steps.length||
    h.steps.some(s=>typeof s.label!=='string'||[s.before,s.after].some(r=>!Array.isArray(r?.items)||
      r.references!==undefined&&(!Array.isArray(r.references?.linkedDocuments)||!Array.isArray(r.references?.modelReferences)))||
      s.rebuild!==undefined&&(!s.rebuild?.id||!Array.isArray(s.rebuild.sheets)||!s.rebuild.sheets.length))))
    throw Error('Неверная история построения');
}
