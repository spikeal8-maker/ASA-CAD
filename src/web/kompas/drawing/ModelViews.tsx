import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import { LabMode } from '../../launcher/LabMode';
import { CadNavigationContext } from '../../launcher/CadNavigation';
import { reportCadFailure } from '../../../browser/LabDiagnostics';
import { makeView } from '../../../browser/projectDrawing';
import type { CadApplication } from '../../../contracts/application';
import type { DraftGeometry } from '../../../contracts/drafting';
import type { LabPartChoice } from '../../../host/LabAssemblyParts';
import { sameJsonValue } from '../../../host/sameJsonValue';
import type { DraftController } from './useDraftCommands';
import { paperSize } from './SheetFrame';
import { baseLayer } from '../../../contracts/draftLayers';
import { projectionSource } from './ProjectionSource';
import { ProjectionPreview } from './ProjectionPreview';

const captions={front:'Спереди · XZ',top:'Сверху · XY',left:'Слева · YZ',iso:'Изометрия',standard:'Три стандартных вида',section:'Контур XY · копия'};
type Mode=keyof typeof captions;
type Source=NonNullable<ReturnType<typeof projectionSource>>;
type Preview=Awaited<ReturnType<Source['read']>>&{lines:DraftGeometry[]};
export function useModelViews(app:CadApplication,c:DraftController,prepare:(open:()=>void)=>Promise<void>){
  const repo=projectionSource(useContext(LabMode),useContext(LocalEditorContext),useContext(CadNavigationContext));
  const [dialog,set]=useState<{mode:Mode;repo:Source}>();
  const command=(mode:Mode)=>({enabled:!!repo,execute:()=>prepare(()=>repo&&set({mode,repo}))});
  return {commands:{'draft.view':command('front'),'draft.standard':command('standard')},
    dialog:dialog&&dialog.repo.owner===repo?.owner&&<ModelViews {...dialog} close={()=>set(undefined)} c={c} app={app}/>};
}
function ModelViews({mode,close,app,c,repo}:{mode:Mode;close():void;app:CadApplication;c:DraftController;repo:Source}){
  const lab=useContext(LabMode);
  const ref=useRef<HTMLDialogElement>(null);
  const [parts,list]=useState<LabPartChoice[]>();
  const [busy,work]=useState(false),[error,warn]=useState(''),[view,choose]=useState(mode);
  const [preview,set]=useState<Preview>();
  const {width:w,height:h,scale:s}=paperSize(c.sheet);
  const op=useRef(0);
  function failure(e:unknown){
    if(lab)reportCadFailure('source');
    warn(e instanceof Error?e.message:'Не удалось получить модель.');
  }
  async function load(){
    const key=++op.current;
    warn('');list(undefined);set(undefined);
    try{
      const rows=await repo.choices();
      if(key===op.current)list(rows);
    }catch(e){if(key===op.current){list([]);failure(e);}}
  }
  useLayoutEffect(()=>{
    const el=ref.current!;el.showModal();void load();
    return ()=>{op.current++;el.close();};
  },[]);
  const defaultX=Math.round((mode==='standard'?w*.32:w/2)/s),defaultY=Math.round(h*.66/s);
  async function create(form:HTMLFormElement) {
    if(busy)return;
    const key=++op.current;
    try{
      const fields=new FormData(form),n=(k:string)=>Number(fields.get(k));
      const selected=parts?.find(p=>p.id===fields.get('part'));
      if(!selected)throw Error('Выберите деталь из списка.');
      const target=app.getDocument();
      work(true);warn('');
      // Recheck personal project access and revision at both clicks. A stale
      // preview or a closed dialog must never insert lines in another sheet.
      const current=await repo.read(selected.id);
      if(key!==op.current)return;
      if(app.getDocument()!==target||target.kind==='drawing'&&!target.sheets.includes(c.sheet!))
        throw Error('Лист изменился. Откройте вид заново.');
      if(preview) {
        if(current.source.revision!==preview.source.revision||!sameJsonValue(current.part,preview.part))
          throw Error('Деталь изменилась. Постройте вид заново.');
        const add=preview.lines.map(g=>c.layer===baseLayer?g:{...g,layer:c.layer});
        const r=await app.execute({id:'draft.batch',payload:{sheetId:c.sheet?.id,remove:[],add}});
        if(!r.ok)throw Error(r.error?.message??'Ошибка вставки вида');
        if(key===op.current){c.start();close();}return;
      }
      const lines=await makeView(current.part,view,[n('x'),n('y')],n('z'),n('space')/s);
      if(op.current!==key)return;
      const outside=c.sheet&&lines.some(g=>g.points.some(([x,y])=>x*s<20||y*s<5||x*s>w-5||y*s>h-5||
        x*s>w-190&&y*s<(c.sheet!.stamp.form==='2a'?20:60)));
      if(outside)throw Error('Контур выходит за рамку или попадает в штамп. Измените центр либо масштаб листа.');
      set({...current,lines});
    }catch(e){if(key===op.current){set(undefined);failure(e);}}
    finally{if(key===op.current)work(false);}
  }
  return <dialog className="kd-stamp-dialog kd-file kd-model-view" ref={ref} aria-label="Вид с модели" onCancel={close}>
    <header><strong>Вид с модели</strong><button aria-label="Закрыть" onClick={close}>×</button></header>
    {!parts?<p role="status">Загрузка деталей…</p>:!parts.length?<article>
      {error?<p role="alert">{error}</p>:<p>Создайте и сохраните деталь с объёмным телом {lab?'в личных проектах ASA Lab':'в этом браузере'}. Затем вернитесь к чертежу.</p>}
      <footer><button type="button" onClick={()=>void load()}>Обновить список</button></footer>
    </article>:
    <form onSubmit={e=>{e.preventDefault();void create(e.currentTarget);}} onChange={()=>{set(undefined);warn('');}}>
      <fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
        <label>Деталь<select name="part">{parts.map(p=><option value={p.id} key={p.id}>{p.title}{'revision' in p?' · ред. '+p.revision:''}</option>)}</select></label>
        <label>Проекция<select name="view" value={view} onChange={e=>choose(e.target.value as Mode)}>
          {Object.entries(captions).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr'}}>
          <label>Центр X, мм<input name="x" type="number" step="any" required defaultValue={defaultX}/></label>
          <label>Центр Y, мм<input name="y" type="number" step="any" required defaultValue={defaultY}/></label>
        </div>
        {view==='section'&&<label>Сечение Z, мм<input name="z" type="number" required step="any" defaultValue={5}/></label>}
        {view==='standard'&&<label>Зазор между видами, мм<input name="space" type="number" min={0} required defaultValue={15}/></label>}
        {preview&&<ProjectionPreview lines={preview.lines} sheet={c.sheet}/>}
        <p>{preview&&'Редакция '+preview.source.revision+' · '}Копию можно править на листе. Она не обновляется при изменении модели.</p>
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" onClick={close}>Отмена</button>
          <button type="submit" className="kd-accept">{busy?'Построение…':preview?'Вставить на лист':'Построить вид'}</button>
        </footer>
      </fieldset>
    </form>}
  </dialog>;
}
