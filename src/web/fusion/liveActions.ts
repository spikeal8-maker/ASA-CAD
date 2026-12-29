import {workshopIds} from './WorkshopActions';
import {resourceIds} from './Resources';
import {nativeConstructions} from '../../contracts/construction';
import type {CadUiAction} from '../CadUiAction';
import reference from './native-reference.v5.json';
import {russianLabels} from './nativeLabels';
export const ref=reference;
export const russian=russianLabels;
export const tr=(n:string)=>russian[n]||n;
export const nativeMap:Readonly<Record<string,string>>={
 FusionSplitFaceCommand:'part.splitFace',FusionPartingLineSplitCmd:'part.splitSilhouette',
 FusionSheetMetalFilletCommand:'part.fillet',FusionSheetMetalChamferCommand:'part.chamfer',
 FusionRemoveFacesCommand:'part.removeFaces',FusionReplaceFaceCommand:'part.replaceFace',
 InterferenceCheckCommand:'part.interference',
 FusionCurvatureCombAnalysisCommand:'part.analysis.comb',FusionCurvatureMapAnalysisCommand:'part.analysis.curvature',
 FusionDraftAnalysisCommand:'part.analysis.draft',FusionEnvironmentMapAnalysisCommand:'part.analysis.reflection',
 FusionIsoCurveAnalysisCommand:'part.analysis.iso',FusionZebraAnalysisCommand:'part.analysis.zebra',
 FusionAccessibilityAnalysisCommand:'part.analysis.access',FusionMinimumRadiusAnalysisCommand:'part.analysis.radius',
 ...workshopIds,...resourceIds,...nativeConstructions,FusionHalfSectionViewCommand:'part.sectionAnalysis',FusionCenterOfMassCommand:'part.measure',
 FusionPressPullCommand:'part.offsetFace',FusionOffsetFacesCommand:'part.offsetFace',FusionDraftCommand:'part.draft',
 SketchCreate:'part.sketch.create',PrimitiveBox:'part.box',Extrude:'part.extrude',Revolve:'part.revolve',FusionFilletEdgesCommand:'part.fillet',FusionChamferCommand:'part.chamfer',FusionShellBodyCommand:'part.shell',FusionComputeAllCommand:'system.rebuild',
 MeasureCommand:'part.measure',ChangeParameterCommand:'part.parameters',MeasureEdgeLengthCommand:'part.measureEdge',MeasureFaceAreaCommand:'part.measureArea',
};
export const featureIconId=(type:string)=>type==='face-prism'?'FusionPressPullCommand':type==='draft'?'FusionDraftCommand':type==='full-fillet'?'FusionFilletEdgesCommand':type.endsWith('revolve')?'Revolve':type==='extrude'?'Extrude':type==='fillet'?'FusionFilletEdgesCommand':type==='chamfer'?'FusionChamferCommand':type==='shell'?'FusionShellBodyCommand':'part.cutExtrude';
let bound:((id:string)=>CadUiAction)|null=null,last:string|null=null;
export function bindActions(get:(id:string)=>CadUiAction){bound=get;return()=>{if(bound===get)bound=null;};}
export function action(id:string):CadUiAction|null{try{return bound?.(id)||null;}catch{return null;}}
export function forNative(id:string){const a=nativeMap[id]?action(nativeMap[id]):null;if(id==='Extrude'&&!a?.enabled&&action('part.cutExtrude')?.enabled)return action('part.cutExtrude');return a;}
export function run(id:string){const a=action(id);if(!a?.enabled)return;if(!id.startsWith('system.')&&!id.startsWith('view.'))last=id;void Promise.resolve().then(()=>a.execute()).catch(err=>window.dispatchEvent(new CustomEvent('asa-live-error',{detail:err instanceof Error?err.message:String(err)})));}
export function repeat(){if(last)run(last);}
export function lastAction(){return last;}
export function nativeLabel(id:string){if(id==='PrimitiveBox')return 'Брусок';return tr((ref.commands as Record<string,{name:string}>)[id]?.name||id);}
export function reason(a:CadUiAction|null){const r=a?.disabledReason;if(r&&/[А-Яа-яЁё]/.test(r))return r;return a?'Команда недоступна в текущем состоянии':'Операция пока не реализована в ядре ASA-CAD';}
