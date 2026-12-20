import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CadAssemblyOccurrence } from '../../contracts/document';
import { checkComponentRevision } from '../../host/LabAssemblyRevisions';
import type { LabPartSnapshot } from '../../host/LabAssemblyParts';
import mount from '../preview/entry';

type Props={item:CadAssemblyOccurrence; count:number; verify:()=>Promise<string>;
  close():void; update(candidate:LabPartSnapshot,all:boolean):Promise<void>};

export function RevisionDialog({item,count,verify,close,update}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const model=useRef<HTMLDivElement>(null);
  const [snapshot,show]=useState<LabPartSnapshot>();
  const [all,setAll]=useState(false),[error,warn]=useState('');
  const [ready,confirm]=useState(false),[busy,wait]=useState(false);
  const [attempt,recheck]=useState(0);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    let active=true;
    confirm(false);show(undefined);warn('');setAll(false);
    void checkComponentRevision(item,verify).then(data=>{
      if(active)show(data);
    }).catch(e=>{if(active)warn(e.message);});
    return ()=>{active=false;};
  },[item,attempt,verify]);
  const from=item.source.revision!;
  const newer=snapshot&&snapshot.revision>from;
  useEffect(()=>{
    if(!newer||!model.current||!snapshot)return;
    let active=true;
    const node=model.current;
    const unavailable=()=>{if(active)warn('Новую редакцию не удалось построить. Сохранённая деталь осталась в сборке.')};
    try{
      const view=mount(node,snapshot.part,{passive:false,ready:()=>{if(active)confirm(true);},unavailable});
      return ()=>{active=false;view.dispose();node.replaceChildren();};
    }catch{unavailable();}
  },[newer,snapshot]);
  async function accept(){
    if(busy||error||!ready||!newer||!snapshot)return;
    wait(true);
    try{await update(snapshot,all);}
    catch(e){warn((e as Error).message);wait(false);}
  }
  return <dialog ref={dialog} aria-label="Обновление компонента" className="kd-revision"
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <h2>{item.name}</h2>
    {error?<p role="alert">{error}</p>:!snapshot?<p role="status">Проверяем редакцию в ASA Lab…</p>:newer?
      <p>В сборке используется редакция {from}. В ASA Lab доступна редакция <strong>{snapshot.revision}</strong>.</p>:
      <p role="status">Установлена последняя редакция {from}.</p>}
    {newer&&<>
      <div className="kd-revision-model" ref={model}/>
      {!ready&&!error&&<p role="status">Строим новую редакцию…</p>}
      {count>1&&<label><input type="checkbox" checked={all} disabled={busy}
        onChange={e=>setAll(e.target.checked)}/> Обновить все экземпляры редакции {from} ({count})</label>}
      <p>Перед заменой сохраним сборку в истории проекта. Координаты, поворот и видимость останутся прежними.</p>
    </>}
    <footer>
      <button disabled={busy} onClick={close}>{newer?'Отмена':'Закрыть'}</button>
      {error?<button onClick={()=>{show(undefined);confirm(false);warn('');setAll(false);recheck(i=>i+1);}}>Проверить снова</button>:newer&&
        <button className="kd-confirm" disabled={busy||!ready} onClick={()=>void accept()}>
          {busy?'Сохраняем версию…':'Применить редакцию '+snapshot.revision}
        </button>}
    </footer>
  </dialog>;
}
