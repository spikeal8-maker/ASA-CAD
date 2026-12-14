import {useLayoutEffect,useRef} from 'react';
import type {CadSheetId} from '../../../contracts/ids';
import {run,type Actions} from '../DocumentBar';
import type {DraftController} from './useDraftCommands';
import './sheets.css';

export function SheetTabs({c,actions,removing,cancel,confirm,focus,edit}:{
  c:DraftController;actions:Actions;removing?:CadSheetId;cancel():void;
  confirm(id:CadSheetId):Promise<void>;focus(id:CadSheetId):void;edit():void;
}){
  const modal=useRef<HTMLDialogElement>(null), row=useRef<HTMLDivElement>(null);
  const active=c.sheet!;
  const busy=useRef(false);
  useLayoutEffect(()=>{
    row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[active.id]);
  useLayoutEffect(()=>{
    const d=modal.current!;
    if(removing===active.id)d.showModal(); else d.close();
  },[removing,active.id]);
  return <div className="kd-sheets">
    <div ref={row} className="kd-pages">
      {c.sheets.map(s=><button key={s.id} aria-pressed={s===active} onClick={()=>focus(s.id)}
        onDoubleClick={edit}>{s.name} · {s.format}</button>)}
    </div>
    <button title="Добавить лист" aria-label="Добавить лист" onClick={()=>run(actions,'draft.newSheet')}>＋</button>
    <button className="kd-drop-page" aria-label="Удалить текущий лист" disabled={c.sheets.length<2}
      title={c.sheets.length<2?'В чертеже должен остаться один лист':'Удалить '+active.name}
      onClick={()=>run(actions,'draft.removeSheet')}>Удалить лист…</button>
    <dialog ref={modal} aria-labelledby="drop-sheet" onCancel={cancel}>
      <strong id="drop-sheet">Удалить «{active.name}»?</strong>
      <p>Объектов на листе — {active.entities.length}. Основная надпись также будет удалена.</p>
      <p>После удаления можно нажать Ctrl+Z для отмены.</p>
      <footer><button onClick={cancel}>Отмена</button>
        <button className="kd-confirm-drop" onClick={async()=>{if(busy.current)return;busy.current=true;try{await confirm(active.id);}finally{busy.current=false;}}}>Удалить лист</button></footer>
    </dialog>
  </div>;
}
