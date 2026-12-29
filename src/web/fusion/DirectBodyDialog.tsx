import {useLayoutEffect,useRef,useState} from 'react';
import {commitSourceObjects} from '../../application/CommitSourceObjects';
import {objectsOf,type Block,type Collection} from '../../contracts/objects';
import {fresh,join} from '../vassalite/arrange';
import {selectable} from './FusionBodyAction';
import type {EditContext} from './SelectionContext';
import {nativeLabel} from './liveActions';

const names={box:'Брусок',cylinder:'Цилиндр',sphere:'Сфера'};
function create(kind:keyof typeof names):Block{
  return {id:fresh(),name:names[kind],color:'#4884ad',z:0,shape:{
    kind,height:20,width:20,length:20,wall:1,cut:false,x:0,y:0,angle:0,
    ...kind!=='box'&&{independent:true},
  }};
}

export function DirectBodyDialog({context:c,close}:{context:EditContext;close:()=>void}){
  const node=useRef<HTMLDialogElement>(null);
  const title=nativeLabel(c.id);
  const prior=c.items.filter((item):item is Collection=>!!item.children&&!!item.direct&&selectable(item)&&!item.pattern
    &&item.children.every(i=>i.shape&&Object.hasOwn(names,i.shape.kind)));
  const [id,choose]=useState('');
  const [rows,set]=useState<Block[]>(()=>[create('box')]);
  const [index,focus]=useState(0);
  const [merge,group]=useState(false);
  const [name,rename]=useState('Базовый элемент');
  const [busy,working]=useState(false),[error,fail]=useState('');
  const selected=rows[index];
  const replace=(patch:Partial<Block>)=>set(rows.map((item,k)=>k===index?{...item,...patch}:item));
  const select=(value:string)=>{
    const current=prior.find(i=>i.id===value);
    choose(value);focus(0);
    group(current?.mode==='union');rename(current?.name??'Базовый элемент');
    set(current?current.children as Block[]:[create('box')]);fail('');
  };
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const submit=async()=>{
    if(busy)return;
    working(true);fail('');
    try{
      if(c.items.length&&objectsOf(c.part)!==c.items)throw Error('Документ изменился. Откройте операцию заново');
      if(rows.every(item=>item.shape.cut))throw Error('Нужно хотя бы одно тело');
      if(!merge&&rows.some(item=>item.shape.cut))throw Error('Для выреза включите объединение');
      const current=prior.find(i=>i.id===id);
      const source=current??join(rows,'group',name);
      if(!source.children)throw Error('Не удалось создать группу тел');
      const direct:Collection={...source,name:name.trim(),mode:merge?'union':'group',children:rows,direct:true};
      const items=current?c.items.map(i=>i.id===id?direct:i):[...c.items,direct];
      if(!await commitSourceObjects(c.app,c.part,items))throw Error('Документ был заменён');
      close();
    }catch(error){fail(error instanceof Error?error.message:'Не удалось создать элемент');working(false);}
  };
  const labels={x:'X',y:'Y',z:'Z',width:'Ширина',length:'Длина',height:'Высота',angle:'Угол Z'};
  const dimension=(key:keyof typeof labels)=>{
    const value=key==='z'?selected.z:selected.shape[key];
    return <label key={key}>{labels[key]}, {key==='angle'?'°':'мм'}
      <input type="number" step="any" required value={Number.isFinite(value)?value:''}
        onChange={e=>replace(key==='z'?{z:e.target.valueAsNumber}:{shape:{...selected.shape,[key]:e.target.valueAsNumber}})}/>
    </label>;
  };
  return <dialog ref={node} className="fusion-body-dialog" data-edit-selection={c.id} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header>{title}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        {prior.length>0&&<label>Прямое редактирование<select value={id} onChange={e=>select(e.target.value)}>
          <option value="">Новый элемент</option>{prior.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
        </select></label>}
        <label>Имя элемента<input required maxLength={96} value={name} onChange={e=>rename(e.target.value)}/></label>
        <div className="fb-row">
          {(Object.keys(names) as (keyof typeof names)[]).map(kind=><button type="button" key={kind}
            onClick={()=>{focus(rows.length);set([...rows,create(kind)]);}}>+ {names[kind]}</button>)}
        </div>
        <div className="fb-row">
          <label>Тело<select value={index} onChange={e=>focus(Number(e.target.value))}>
            {rows.map((i,k)=><option value={k} key={i.id}>{k+1} · {i.name}</option>)}
          </select></label>
          <button type="button" disabled={rows.length===1} onClick={()=>{
            set(rows.filter((_,k)=>k!==index));focus(Math.max(0,index-1));
          }}>Убрать</button>
        </div>
        <div className="fb-row">{dimension('width')}{dimension('length')}{dimension('height')}</div>
        <div className="fb-row">{dimension('x')}{dimension('y')}{dimension('z')}</div>
        <div className="fb-row">{dimension('angle')}
          <label className="fb-check"><input type="checkbox" checked={selected.shape.cut}
            onChange={e=>{replace({shape:{...selected.shape,cut:e.target.checked}});if(e.target.checked)group(true);}}/>Вырез</label>
        </div>
        <label className="fb-check"><input type="checkbox" checked={merge}
          onChange={e=>group(e.target.checked)}/>Объединить тела</label>
        <p>Построения сохраняются в общей группе исходных тел, без отдельных шагов истории.</p>
        {error&&<p role="alert">{error}</p>}
      </fieldset></div>
      <footer>
        <button type="submit" disabled={busy}>Завершить</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
      </footer>
    </form>
  </dialog>;
}
