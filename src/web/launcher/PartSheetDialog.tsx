import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { partSheet, type Layout, type Paper } from '../../application/PartSheet';
import { scaleText } from '../kompas/drawing/stampCells';
import { LocalEditorContext } from './LocalEditorContext';
import { LabMode } from './LabMode';
import { useLabCopy } from './useLabCopy';
import type { CadPartDocument } from '../../contracts/document';
import { bindModelViews } from '../../application/ModelProjection';
import { reportCadFailure } from '../../browser/LabDiagnostics';
import type { CadRenderModel } from '../../contracts/render';
import './part-sheet.css';

const views:Record<Layout,string> = {
  standard:'Три стандартных вида', front:'Спереди', top:'Сверху', left:'Слева', iso:'Изометрия',
};

export default function PartSheetDialog({model,partDoc,close}:{model:CadRenderModel;partDoc:CadPartDocument;close():void}) {
  const {units,documentId}=partDoc;
  const local = useContext(LocalEditorContext),lab=useContext(LabMode);
  const copy=useLabCopy();
  const session = local?.session;
  const part = session?.tabs.find(t => t.id===session.active)??{title:lab?.title??'Деталь',dirty:false};
  const ref = useRef<HTMLDialogElement>(null);
  const [layout,setLayout] = useState<Layout>('standard');
  const [paper,setPaper] = useState<Paper>('A4');
  const [title,rename] = useState(() => {
    const taken = new Set(local?.projects().map(p=>p.title));
    const base = part.title.slice(0,100)+' — Чертёж';
    let name = base;
    for(let i=2;taken.has(name);i++)name = base+' '+i;
    return name;
  });
  const [busy,wait] = useState(false);
  const [error,warn] = useState('');
  const preview = useMemo(() => {
    try { return partSheet(model,units,part.title,layout,paper); }
    catch (e) { return String((e as Error).message); }
  }, [model,units,part.title,layout,paper]);
  const sheet = typeof preview==='string' ? null : preview.doc.sheets[0];
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  async function create(){
    if(busy || typeof preview==='string' || !title.trim()) return;
    wait(true);warn('');
    try {
      const build=(revision:number)=>{
        const doc=structuredClone(preview.doc);
        bindModelViews(doc,{kind:'part',units,documentId,revision,title:part.title,
          host:lab?'lab':'local',projectId:lab?.projectId??session!.active},layout,model);
        return doc;
      };
      if(copy)await copy(build,title.trim());
      else if(session)await session.copy(build(local?.projects().find(p=>p.id===session.active)?.revision??0),title.trim(),true);
    }
    catch(e){if(lab)reportCadFailure('save');warn((e as Error).message);}
    finally {wait(false);}
  }
  return createPortal(<dialog className="part-sheet" ref={ref} aria-label="Чертёж из детали"
    onCancel={e=>{e.preventDefault();if(!busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();void create();}}>
      <header>Чертёж из детали<button type="button" disabled={busy} aria-label="Закрыть" onClick={close}>×</button></header>
      <fieldset disabled={busy}>
        <label>Название чертежа<input maxLength={120} required value={title} onChange={e=>rename(e.target.value)}/></label>
        <div>
          <label>Виды<select value={layout} onChange={e=>setLayout(e.target.value as Layout)}>
            {Object.entries(views).map(([key,text])=><option key={key} value={key}>{text}</option>)}
          </select></label>
          <label>Лист<select value={paper} onChange={e=>setPaper(e.target.value as Paper)}>
            <option value="A4">А4 горизонтальный</option>
            <option value="portrait">А4 вертикальный</option>
            <option value="A3">А3 горизонтальный</option>
          </select></label>
        </div>
        {typeof preview==='string'?<p role="alert">{preview}</p>:<>
          <svg aria-label="Предпросмотр листа" viewBox={`0 0 ${preview.width} ${preview.height}`} fill="none" strokeWidth=".6">
            <rect x="20" y="5" width={preview.width-25} height={preview.height-10} stroke="#398ad3"/>
            <rect x={preview.width-190} y={preview.height-60} width="185" height="55" stroke="#398ad3"/>
            <g transform={`translate(0 ${preview.height}) scale(${preview.scale} ${-preview.scale})`} stroke="#223345" strokeWidth={.6/preview.scale}>
              {sheet?.entities.map(e=><polyline key={e.id} points={e.points.join(' ')}
                strokeWidth={(e.style==='dashed'?.35:.6)/preview.scale}
                strokeDasharray={e.style==='dashed'?[2/preview.scale,1/preview.scale].join(' '):undefined}/>)}
            </g>
          </svg>
          <strong>Масштаб {scaleText(preview.scale)}</strong>
        </>}
        <p>Скрытые рёбра показаны штрихами. После сохранения модели виды обновятся при открытии чертежа или возврате в его вкладку. Кнопка «К модели» откроет исходную деталь.</p>
        {part.dirty && <p>Перед созданием чертежа деталь сохранится.{session?.linkedEdit() && ' Сохранение ручных правок отключит связь с исходным чертежом.'}</p>}
        {copy && <p>Изменения детали сохранятся в ASA Lab. Чертёж откроется отдельным проектом.</p>}
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" onClick={close}>Отмена</button>
          <button type="submit" disabled={!sheet||!title.trim()}>{busy?'Создание…':'Создать чертёж'}</button></footer>
      </fieldset>
    </form>
  </dialog>,document.body);
}
