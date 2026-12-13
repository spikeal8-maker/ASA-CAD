import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import { makeView } from '../../../browser/projectDrawing';
import type { CadApplication } from '../../../contracts/application';
import type { DraftGeometry } from '../../../contracts/drafting';
import type { DraftController } from './useDraftCommands';
import { paperSize } from './SheetFrame';
import { baseLayer } from '../../../contracts/draftLayers';

const captions={front:'Спереди · XZ',top:'Сверху · XY',left:'Слева · YZ',iso:'Изометрия',standard:'Три стандартных вида',section:'Сечение · XY'};
type Mode=keyof typeof captions;
export function useModelViews(app:CadApplication,c:DraftController,prepare:(open:()=>void)=>Promise<void>){
  const local=useContext(LocalEditorContext);
  const [mode,set]=useState<Mode>();
  const command=(view:Mode)=>({enabled:!!local,execute:()=>prepare(()=>set(view))});
  return {commands:{'draft.view':command('front'),'draft.standard':command('standard'),'draft.section':command('section')},
    dialog:mode&&local&&<ModelViews mode={mode} close={()=>set(undefined)} c={c} app={app} local={local}/>};
}
function ModelViews({mode,close,app,c,local}:{mode:Mode;close():void;app:CadApplication;c:DraftController;
  local:NonNullable<React.ContextType<typeof LocalEditorContext>>}){
  const ref=useRef<HTMLDialogElement>(null);
  const [parts]=useState(()=>local.projects().filter(p=>p.kind==='part'));
  const [busy,work]=useState(false),[error,warn]=useState(''),[view,choose]=useState(mode);
  const [preview,set]=useState<DraftGeometry[]>();
  const {width:w,height:h,scale:s}=paperSize(c.sheet);
  const op=useRef(0);
  useLayoutEffect(()=>{const el=ref.current!;el.showModal();return ()=>{op.current++;el.close();};},[]);
  const defaultX=Math.round((mode==='standard'?w*.32:w/2)/s),defaultY=Math.round(h*.66/s);
  async function create(form:HTMLFormElement) {
    const key=++op.current;
    try{
      work(true);warn('');
      if(preview) {
        const add=preview.map(g=>c.layer===baseLayer?g:{...g,layer:c.layer});
        const r=await app.execute({id:'draft.batch',payload:{sheetId:c.sheet?.id,remove:[],add}});
        if(!r.ok)throw Error(r.error?.message??'Ошибка вставки вида');
        c.start();close();return;
      }
      const fields=new FormData(form),n=(k:string)=>Number(fields.get(k));
      const part=parts[n('part')];
      const doc=await local.session.part(part.id,part.revision);
      const lines=await makeView(doc,view,[n('x'),n('y')],n('z'),n('space')/s);
      if(op.current!==key)return;
      const outside=c.sheet&&lines.some(g=>g.points.some(([x,y])=>x*s<20||y*s<5||x*s>w-5||y*s>h-5||
        x*s>w-190&&y*s<(c.sheet!.stamp.form==='2a'?20:60)));
      if(outside)throw Error('Контур выходит за рамку или попадает в штамп. Измените центр либо масштаб листа.');
      set(lines);
    }catch(e){if(key===op.current)warn((e as Error).message);}
    finally{if(key===op.current)work(false);}
  }
  return <dialog className="kd-stamp-dialog kd-file" ref={ref} aria-label="Вид с модели" onCancel={close}>
    <header><strong>Вид с модели</strong><button aria-label="Закрыть" onClick={close}>×</button></header>
    {!parts.length?<p>Создайте и сохраните деталь с объёмным телом в этом браузере. Затем вернитесь к чертежу.</p>:
    <form onSubmit={e=>{e.preventDefault();void create(e.currentTarget);}} onChange={()=>{set(undefined);warn('');}}>
      <fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
        <label>Деталь<select name="part">{parts.map((p,i)=><option value={i} key={p.id}>{p.title} · ред. {p.revision}</option>)}</select></label>
        <label>Проекция<select name="view" value={view} onChange={e=>choose(e.target.value as Mode)}>
          {Object.entries(captions).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr'}}>
          <label>Центр X, мм<input name="x" type="number" step="any" required defaultValue={defaultX}/></label>
          <label>Центр Y, мм<input name="y" type="number" step="any" required defaultValue={defaultY}/></label>
        </div>
        {view==='section'&&<label>Сечение Z, мм<input name="z" type="number" required step="any" defaultValue={5}/></label>}
        {view==='standard'&&<label>Зазор между видами, мм<input name="space" type="number" min={0} required defaultValue={15}/></label>}
        {preview&&<svg data-projection="" viewBox={'0 0 '+w+' '+h} style={{display:'block',height:180,width:'100%',background:'#fff'}}>
          <rect x={20} y={5} width={w-25} height={h-10} fill="none" stroke="#0684df"/>
          <g transform={'translate(0 '+h+') scale('+s+' '+(-s)+')'} fill="none" stroke="#111" strokeWidth={1/s}>
            {preview.map((g,i)=><polyline key={i} points={g.points.join(' ')}/>)}
          </g>
        </svg>}
        <p>Создаётся редактируемая 2D-копия. Кривые аппроксимируются ломаными, невидимые рёбра не удаляются. При изменении детали повторите вставку.</p>
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" onClick={close}>Отмена</button>
          <button type="submit" className="kd-accept">{busy?'Построение…':preview?'Вставить на лист':'Построить вид'}</button>
        </footer>
      </fieldset>
    </form>}
  </dialog>;
}
