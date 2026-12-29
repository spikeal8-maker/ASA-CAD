import {useContext,useLayoutEffect,useRef,useState} from 'react';
import {serializeCadDocument,type CadPartDocument} from '../../contracts/document';
import type {V3} from '../../contracts/spatial';
import {useAssemblyParts} from '../kompas/useAssemblyParts';
import {LocalEditorContext} from '../launcher/LocalEditorContext';
import {LabMode} from '../launcher/LabMode';
import {download} from '../launcher/downloadFile';
import {useLabCopy} from '../launcher/useLabCopy';
import type {EditContext} from './SelectionContext';
import {nativeLabel} from './liveActions';
import {selectable} from './FusionBodyAction';
import {anchors,derivedPart,filePart,insertComponent,toAssembly} from './ComponentTransfer';

export function ComponentDialog({context:c,close}:{context:EditContext;close:()=>void}){
  const node=useRef<HTMLDialogElement>(null);
  const title=nativeLabel(c.id),part=c.part;
  const assembly=c.mode==='assembly',out=c.mode==='deriveOut'||assembly,duplicate=c.mode==='duplicateJoints';
  const lab=useContext(LabMode),copy=useLabCopy(),local=useContext(LocalEditorContext)?.session;
  const [name,rename]=useState((part.title+(assembly?' — сборка':' — производная')).slice(0,120));
  const [projects,browse]=useState(false);
  const list=useAssemblyParts(projects);
  const [file,read]=useState<CadPartDocument>();
  const [busy,working]=useState(false),[error,fail]=useState('');
  const [offset,place]=useState<V3>(duplicate?[30,0,0]:[0,0,0]);
  const [anchor,target]=useState('');
  const [sourceOrigin,from]=useState('');
  const source=list.source;
  const model=projects?source&&'part' in source?source.part:undefined:file;
  const choices=c.items.filter(i=>i.children&&selectable(i)&&
    (duplicate?i.component?.anchor:c.mode==='deriveIn'&&i.component?.derived));
  const [selected,select]=useState(duplicate?choices[0]?.id??'':'');
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const run=async(action:()=>Promise<void>)=>{
    if(busy)return;
    working(true);fail('');
    try{await action();}
    catch(error){fail(error instanceof Error?error.message:'Не удалось выполнить операцию');}
    finally{working(false);}
  };
  const submit=async()=>{
    if(c.app.getDocument()!==part)throw Error('Документ был заменён');
    const label=name.trim();
    if(out&&!label)throw Error('Введите название');
    if(assembly){
      if(copy&&lab)await copy(revision=>toAssembly(part,label,lab.projectId,revision,true),label);
      else if(local)await local.copy(toAssembly(part,label,local.active,0,false),label,true);
      else throw Error('Для сборки откройте проект ASA Lab или локальную вкладку');
    }else if(out){
      const doc=derivedPart(part,label);
      if(copy)await copy(doc,label);
      else if(local)await local.copy(doc,label,true);
      else download(label+'.asa-cad.json',serializeCadDocument(doc),'application/json');
    }else{
      if(projects&&lab)await lab.verify();
      const p=projects&&local&&source&&'revision' in source?await local.part(source.id,source.revision):model;
      await insertComponent(c,p,selected,anchor,sourceOrigin,offset);
    }
    close();
  };
  return <dialog ref={node} className="fusion-body-dialog" data-edit-selection={c.id} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void run(submit);}}>
      <header>{title}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        {out?<><label>Название<input required maxLength={120} value={name} onChange={e=>rename(e.target.value)}/></label>
          <p>{assembly?'В новой сборке откроется сохранённая версия детали.':'В новой детали сохранится копия модели со ссылкой на источник.'}</p>
        </>:<>
          {!duplicate&&<>
            {(lab||local)&&<div className="fb-row">
              <button type="button" disabled={!projects} onClick={()=>{browse(false);from('');}}>Из файла</button>
              <button type="button" disabled={projects} onClick={()=>{browse(true);from('');}}>Из проектов</button>
            </div>}
            {projects?<><label>Проект<select value={list.choice?.id??''} onChange={e=>{list.select(e.target.value);from('');}}>
              {list.parts.map(i=><option key={i.id} value={i.id}>{i.title}</option>)}
            </select></label>{list.message&&<p>{list.message}</p>}</>:<>
              <label>Деталь ASA-CAD<input type="file" accept=".json,.asa-cad.json" onChange={e=>{
                read(undefined);from('');
                const f=e.target.files?.[0];
                if(f)void run(async()=>read(await filePart(f)));
              }}/></label>
            </>}
            {model&&<strong>{model.title} · операций {model.features.length}</strong>}
            {anchors(model).length>0&&<label>Исходная точка<select value={sourceOrigin} onChange={e=>from(e.target.value)}>
              <option value="">Начало координат</option>
              {anchors(model).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}
            </select></label>}
            <label>Начало соединения<select value={anchor} onChange={e=>target(e.target.value)}>
              <option value="">Без привязки</option>
              {anchors(part).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}
            </select></label>
            <p>Подходят независимые тела ASA 3D. Для деталей с последующими операциями используйте сборку.</p>
          </>}
          {(duplicate||choices.length>0)&&<label>{duplicate?'Компонент':'Производная деталь'}
            <select value={selected} onChange={e=>select(e.target.value)}>
              {!duplicate&&<option value="">Добавить новую</option>}
              {choices.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>}
          {duplicate?<p>Копия сохранит привязку к тому же началу соединения.</p>:
            selected&&<p>Геометрия выбранной производной и её положение заменятся. Операцию можно отменить.</p>}
          <div className="fb-row">{offset.map((x,i)=><label key={i}>Сдвиг {'XYZ'[i]}, мм
            <input type="number" step="any" required value={Number.isFinite(x)?x:''}
              onChange={e=>{const v:V3=[...offset];v[i]=e.target.valueAsNumber;place(v);}}/>
          </label>)}</div>
        </>}
        {error&&<p role="alert">{error}</p>}
      </fieldset></div>
      <footer>
        <button type="submit" disabled={busy||!out&&!duplicate&&!(projects?source:file)}>{out?'Создать':'Применить'}</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
      </footer>
    </form>
  </dialog>;
}
