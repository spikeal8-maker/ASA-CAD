import React,{useEffect,useLayoutEffect,useState,useSyncExternalStore} from 'react';
import {facePrismTarget} from '../../contracts/facePrism';
import type {CadPartDocument} from '../../contracts/document';
import type {CadViewportPick} from '../../contracts/render';
import type {CadShellPanel} from '../CadShellMain';
import type {PartModelStageProps} from '../PartModelStage';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {getFusionBoxStateFor,subscribeFusionBox} from '../fusion/FusionBoxSession';
import {getFusionRevolveStateFor,subscribeFusionRevolve} from '../fusion/FusionRevolveSession';
import {inspectionLabels,isFaceEdit,isSplit,splitLabels} from './inspectionLabels';
import {inspector} from './kompasInspectionBindings';

export function useDirectFaces(part:CadPartDocument|null,content:React.ReactNode,blocked:boolean,
  setPanel:(value:CadShellPanel)=>void){
  const req=useSyncExternalStore(inspector.subscribe,inspector.snapshot);
  const box=useSyncExternalStore(subscribeFusionBox,()=>getFusionBoxStateFor(part).open);
  const revolve=useSyncExternalStore(subscribeFusionRevolve,()=>getFusionRevolveStateFor(part).open);
  const edit=req&&isFaceEdit(req.id)?req:null;
  const [picked,set]=useState<CadViewportPick[]>([]);
  const [axis,direction]=useState<0|1|2>(0);
  const [offset,move]=useState(0);
  const [busy,wait]=useState(false),[error,warn]=useState(''),[compact,fold]=useState(false);
  const visible=!!edit&&edit.part===part&&!blocked&&!box&&!revolve;
  useLayoutEffect(()=>{
    if(!edit)return;
    if(!visible){if(inspector.snapshot()===edit)inspector.close();return;}
    set(edit.face?[edit.face]:[]);warn(edit.error??'');fold(false);direction(0);move(0);
    if(window.innerWidth<900)setPanel('closed');
    return ()=>{if(inspector.snapshot()===edit)inspector.close();};
  },[edit,visible]);
  useEffect(()=>{
    if(!visible)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.stopPropagation();e.preventDefault();if(!busy)inspector.close();}
    };
    document.addEventListener('keydown',escape,true);
    return ()=>document.removeEventListener('keydown',escape,true);
  },[visible,busy]);
  if(!visible||!part||!edit||!isFaceEdit(edit.id)||!React.isValidElement<PartModelStageProps>(content))
    return {modelContent:content,panel:null};
  const source=facePrismTarget(part);
  const split=isSplit(edit.id),silhouette=edit.id==='part.splitSilhouette';
  const replace=edit.id==='part.replaceFace',max=split?1:replace?2:32;
  const title=isSplit(edit.id)?splitLabels[edit.id]:inspectionLabels[edit.id];
  const ready=!busy&&source&&Number.isFinite(offset)&&(replace?picked.length===2:picked.length>0);
  const modelContent=React.cloneElement(content,{
    selectionMode:'face',
    selectedPick:replace?picked[0]:picked.at(-1),fixedPick:replace?picked[1]:null,
    pickedFaces:replace?undefined:picked,
    onPick(pick){
      if(busy||pick.kind!=='face'||!pick.sourceFeatureId)return;
      if(pick.sourceFeatureId!==source?.id){warn('Модель изменилась. Выберите грань заново.');return;}
      const duplicate=picked.findIndex(p=>p.meshId===pick.meshId&&p.faceIndex===pick.faceIndex);
      warn('');
      if(duplicate>=0)set(picked.filter((_,i)=>i!==duplicate));
      else if(picked.length<max)set([...picked,pick]);
      else if(split)set([pick]);
      else if(replace)set([picked[0],pick]);
      else warn('Удаляйте не более 32 граней за один раз.');
    },
  });
  async function submit(){
    if(!ready||!part||!source||!edit)return;
    const app=getFusionMeasureHost()?.app;
    if(!app?.executeReferenced||!app.discardLastChange||app.getDocument()!==part||app.getState().recompute.status!=='clean'||
        picked.some(p=>p.sourceFeatureId!==source.id))return warn('Дождитесь перестроения и выберите грани заново.');
    const operation=replace?'replace':'remove';
    wait(true);warn('');
    let pending:string|undefined;
    try{
      const changed=await app.executeReferenced(picked.map(p=>({kind:'face',sourceFeatureId:source.id,
        point:p.point,semanticRole:split?'direct-split':'direct-'+operation})),references=>({id:'feature.editFaces',
          payload:split?{operation:silhouette?'silhouette':'split',axis,offset,references}:{operation,references}}));
      if(!changed.ok||!changed.changed)throw Error(changed.error?.message??'Не удалось захватить грани');
      pending=changed.createdIds?.[0];
      const result=await app.execute({id:'document.rebuild',payload:{}});
      if(!result.ok)throw Error(result.error?.message??'Не удалось перестроить деталь');
      if(inspector.snapshot()===edit)inspector.close();
    }catch(cause){
      const message=cause instanceof Error?cause.message:'Не удалось изменить грани';
      if(!pending)return warn(message);
      if(app.getDocument()!==part||part.features.at(-1)?.id!==pending)return;
      const restore=await app.discardLastChange().catch(()=>null);
      const prior=app.getDocument();
      if(prior.kind==='part'&&getFusionMeasureHost()?.app===app)
        inspector.recover(edit,prior,restore?.ok?message:'Не удалось восстановить модель. Проверьте историю детали.');
    }finally{wait(false);}
  }
  const panel=<section className="live-parameters live-shell-parameters draft-angle" role="dialog" aria-label={title}
    data-command={edit.id} data-face-count={picked.length}>
    <header>
      <button type="button" aria-label="Свернуть параметры" aria-expanded={!compact} onClick={()=>fold(!compact)}>{compact?'+':'−'}</button>
      <strong>{title}</strong><button type="button" aria-label="Отменить команду" disabled={busy} onClick={inspector.close}>×</button>
    </header>
    {!compact&&<>
      <div className="live-param-body">
        {split&&<label className="live-param-row">
          <span>{silhouette?'Взгляд по оси':'Плоскость'}</span>
          <select disabled={busy} value={axis} onChange={e=>{direction(+e.target.value as 0|1|2);warn('');}}>
            {(silhouette?['X','Y','Z']:['YZ','XZ','XY']).map((name,i)=><option key={i} value={i}>{name}</option>)}
          </select>
        </label>}
        {split&&!silhouette&&<label className="live-param-row"><span>От центра, мм</span>
          <input type="number" step="any" disabled={busy} value={Number.isFinite(offset)?offset:''}
            onChange={e=>{move(e.target.valueAsNumber);warn('');}}/>
        </label>}
        <p className="live-param-note" role="status">{split?
          silhouette?'Выберите цилиндрическую или сферическую грань.':'Выберите грань и смещение плоскости от центра габаритов грани.':
          replace?
          picked.length===0?'Укажите заменяемую плоскую грань':picked.length===1?'Укажите опорную плоскость или цилиндр':
          'Продолжить стенки до опоры. Для цилиндра используется ближайшая сторона.':
          'Выберите грани. Соседние поверхности будут продолжены до замыкания тела.'}</p>
        <div className="draft-picks">
          <button type="button" onClick={()=>{set([]);warn('');}} disabled={busy||!picked.length}>
            Сбросить выбор ({picked.length})
          </button>
          {replace&&<button type="button" onClick={()=>{set([...picked].reverse());warn('');}} disabled={!ready}>
            Поменять местами
          </button>}
        </div>
        {error&&<p role="alert" className="live-param-error">{error}</p>}
      </div>
      <footer>
        <button type="button" className="live-commit" disabled={!ready} onClick={submit}>{busy?'Расчёт…':'Применить'}</button>
        <button type="button" disabled={busy} onClick={inspector.close}>Отмена</button>
      </footer>
    </>}
  </section>;
  return {modelContent,panel};
}
