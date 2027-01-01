import type {Construction,ConstructionChange} from '../../contracts/construction';

interface Props{
  name:string;rename(value:string):void;selected?:Construction;busy:boolean;
  commit(change:ConstructionChange):Promise<void>;
  plane:boolean;mate:boolean;raw:string[];
}
export function ConstructionDetails({name,rename,selected,busy,commit,plane,mate,raw}:Props){
  return <>
      <details><summary>Имя и опоры</summary>
        <input aria-label="Имя построения" value={name} onChange={e=>rename(e.target.value)} maxLength={96}/>
        <small>Выбор переносит текущие координаты в мм. Изменения исходной грани их не обновляют.</small>
      </details>
      {selected&&<div className="construct-actions">
        <button type="button" disabled={busy} onClick={()=>commit({op:'edit',item:{...selected,hidden:!selected.hidden}})}>{selected.hidden?'Показать':'Скрыть'}{mate?' оболочку':''}</button>
        {!mate&&<button type="button" disabled={busy} onClick={()=>commit({op:'delete',id:selected.id})}>Удалить</button>}
        {plane&&<button type="button" disabled={busy||raw!==selected.values||name!==selected.name}
          onClick={()=>commit({op:'sketch',id:selected.id})}>Эскиз на плоскости</button>}
      </div>}
  </>;
}

type Buttons={busy:boolean;close():void;blocked:boolean;trace():void;canvas:boolean;edit:boolean};
export function ConstructionFooter({busy,close,blocked,trace,canvas,edit}:Buttons){
  return <footer><button type="button" onClick={close} disabled={busy}>Отмена</button>
    {canvas&&<button type="button" className="trace-launch" disabled={blocked} onClick={trace}>Обвести</button>}
    <button type="submit" disabled={blocked}>{edit?'Применить':canvas?'Вставить':'Создать'}</button>
  </footer>;
}
