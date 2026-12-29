import {useAlignment} from './FusionAlignFields';
import {preselected} from './SelectionState';
import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {applyBodies,selectable,selectionCenter,type BodySource} from './FusionBodyAction';
import {defaults,invalid,objectTools,type Options} from './FusionObjectOps';
import {nativeLabel,run} from './liveActions';
import './fusionBodyTools.css';

type Props={context:BodySource;close:()=>void;label?:string;copyOnly?:boolean};
export function FusionBodyDialog({context,close,label,copyOnly=false}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const {items,tool}=context,mode=objectTools[tool];
  const [ids,setIds]=useState(()=>{
    const editable=items.filter(selectable);
    const selection=preselected(context.part,editable);
    return new Set(selection??editable.slice(0,1).map(item=>item.id));
  });
  const [v,set]=useState({...defaults,axis:mode==='ring'?2:0,copy:copyOnly});
  const center=useMemo(()=>mode==='scale'?selectionCenter(items,ids):undefined,[mode,items,ids]);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const {plan,fields}=useAlignment(items,mode==='align',ids);
  const warning=plan?typeof plan==='string'?plan:null:!ids.size?'Выберите тела для операции':
    copyOnly&&!v.x&&!v.y&&!v.z?'Укажите смещение копии':invalid(tool,v);
  const update=(change:Partial<Options>)=>{setError('');set({...v,...change});};
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        event.preventDefault();
        event.stopImmediatePropagation();
        if(!dialog.querySelector('fieldset')?.disabled)close();
      }
    };
    window.addEventListener('keydown',escape,true);
    return()=>{window.removeEventListener('keydown',escape,true);dialog.close();};
  },[close]);

  const submit=async()=>{
    if(busy||warning||typeof plan==='string')return;
    setBusy(true);
    setError('');
    try{
      await applyBodies(context,plan?new Set([plan.id]):ids,v,plan);
      close();
      // Copies or scaled stock can lie entirely outside the previous frame.
      if(mode==='scale'||mode==='ring'||mode==='grid'||mode==='mirror'||v.copy)run('view.fit');
    }
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false);}
  };
  function number(key:keyof Options,title:string){
    const n=Number(v[key]);
    return <label>{title}
      <input type="number" step={key==='count'||key==='rows'?1:'any'} aria-label={title}
        value={Number.isFinite(n)?n:''} required onChange={e=>update({[key]:e.target.valueAsNumber})}/>
    </label>;
  }
  function direction(key:'axis'|'other',title:string,labels=['X','Y','Z']){
    return <label>{title}
      <select aria-label={title} value={v[key]} onChange={e=>update({[key]:Number(e.target.value)})}>
        {labels.map((label,index)=><option value={index} key={label}>{label}</option>)}
      </select>
    </label>;
  }
  function check(key:'partial'|'extent'|'copy',title:string){
    return <label className="fb-check"><input type="checkbox" checked={v[key]} onChange={e=>update({[key]:e.target.checked})}/>{title}</label>;
  }
  const name=label??nativeLabel(tool);
  const axisNames=['X','Y','Z'];
  const distance=v.extent?'Длина':'Шаг';
  return <dialog ref={ref} className="fusion-body-dialog" aria-label={name} data-object-command={tool} onKeyDown={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header>{name}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        {fields??<>
        <strong>Исходные тела · {ids.size} из {items.length}</strong>
        <div className="fb-seeds">
          {items.map((item,index)=><label className="fb-check" key={item.id}>
            <input type="checkbox" checked={ids.has(item.id)} disabled={!selectable(item)}
              aria-label={item.name} onChange={e=>{
                const next=new Set(ids);
                if(e.target.checked)next.add(item.id);else next.delete(item.id);
                setIds(next);setError('');
              }}/>
            <i style={{background:item.color}}/>{index+1}. {item.name}
            {!selectable(item)&&<small>{item.hidden?'Скрыто':item.shape?.cut?'Отверстие':'Заблокировано'}</small>}
          </label>)}
        </div>
        {mode==='move'&&<>
          <strong>Смещение по осям модели, мм</strong>
          <div className="fb-row">{number('x','X')}{number('y','Y')}{number('z','Z')}</div>
          {!copyOnly&&check('copy','Создать копию')}
        </>}
        {mode==='scale'&&<>
          {number('factor','Коэффициент масштаба')}
          <strong>Базовая точка, мм</strong>
          <div className="fb-row">{number('x','X')}{number('y','Y')}{number('z','Z')}</div>
          <div className="fb-row">
            <button type="button" onClick={()=>update({x:0,y:0,z:0})}>Начало координат</button>
            <button type="button" disabled={!center} onClick={()=>center&&update(center)}>Центр выбранных тел</button>
          </div>
          <p>Меняются размеры исходных фигур и шаги связанных массивов. Размеры последующих операций сохраняются.</p>
        </>}
        {mode==='mirror'&&<>
          <div className="fb-row">
            {direction('axis','Плоскость',['YZ','XZ','XY'])}
            {number('offset','Координата '+axisNames[v.axis]+', мм')}
          </div>
          <p>Для каждого выбранного тела создаётся зеркальная копия. Исходные тела сохраняются.</p>
        </>}
        {mode==='grid'&&<>
          {check('extent','Задать общую длину вместо шага')}
          <div className="fb-row">
            {direction('axis','Ось 1')}{number('count','Количество 1')}{number('gap',distance+' 1, мм')}
          </div>
          <div className="fb-row">
            {direction('other','Ось 2')}{number('rows','Количество 2')}{number('rowGap',distance+' 2, мм')}
          </div>
          <p>Количество включает исходное тело. Для одного ряда укажите 1 по второй оси.</p>
        </>}
        {mode==='ring'&&<>
          <div className="fb-row">{direction('axis','Вокруг оси')}{number('count','Количество')}</div>
          <strong>Точка на оси, мм</strong>
          <div className="fb-row">{number('x','X')}{number('y','Y')}{number('z','Z')}</div>
          {check('partial','Указать угол вместо полного круга')}
          {v.partial&&number('angle','Угол от первого до последнего, °')}
          {!warning&&<p>Шаг вращения · {+(v.partial?v.angle/(v.count-1):360/v.count).toFixed(4)}°</p>}
        </>}
        {!warning&&(mode==='grid'||mode==='ring')&&<p>Связанный массив · {v.rows*v.count} экз.</p>}
        </>}
        {(warning||error)&&<p role="alert">{error||warning}</p>}
      </fieldset></div>
      <footer>
        <button type="button" onClick={close} disabled={busy}>Отмена</button>
        <button type="submit" disabled={busy||!!warning}>{busy?'Расчёт…':'Применить'}</button>
      </footer>
    </form>
  </dialog>;
}
