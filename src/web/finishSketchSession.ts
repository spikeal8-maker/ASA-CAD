import type {CadSketchId} from '../contracts/ids';
import {selectFinished} from './PartSketchSelection';
import type {SketchEditingControllerOptions} from './useSketchEditingController';

/** Finishing an edit and rebuilding a consuming feature are separate outcomes.
 * A broken profile stays editable from the tree and must leave the solid in its
 * real error state, without trapping the user in the sketch workspace. */
export async function finishSketchSession(options:SketchEditingControllerOptions,sketchId:CadSketchId){
  const {app,setNotice}=options;
  const before=app.getDocument();
  if(before.kind!=='part')return;
  const result=await app.execute({id:'sketch.finish',payload:{sketchId}});
  if(!result.ok){setNotice(result.error?.message??'Не удалось завершить эскиз');return;}
  if(app.getDocument()!==before)return;
  const source=before.sketches.find(s=>s.id===sketchId);
  const linked=!!(source?.patterns?.length||source?.projections?.length||
    before.constructions?.some(c=>c.link?.sketchId===sketchId));
  const driven=before.features.some(f=>!f.suppressed&&(f.parameters.sketchId===sketchId||linked));
  let failure:string|undefined;
  if(driven&&!['clean','warning'].includes(app.getState().recompute.status)){
    const update=await app.execute({id:'document.rebuild',payload:{}});
    if(app.getDocument()!==before||update.error?.code==='CAD_OPERATION_SUPERSEDED')return;
    if(!update.ok)failure=update.error?.message||app.getState().recompute.message||'Проверьте контуры эскиза';
  }
  options.setActiveCommand(null);
  options.setPanel('tree');
  options.setActiveWorkspace('solid');
  options.clearTransientSelection();
  options.finishSession();
  selectFinished(app.getDocument(),sketchId);
  setNotice(failure?'Модель не перестроена. '+failure:'Эскиз завершен');
}
