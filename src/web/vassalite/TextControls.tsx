import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {checkPrimitive,type Primitive} from '../../contracts/primitive';
import type {Block} from '../../contracts/objects';
import type {Draft} from './Inspector';
import {plain,type LetterStyle} from './Lettering';
import {typeset} from './TextOutline';
import './textControls.css';

interface Props {original?:Primitive;p:Primitive;change(next:Primitive):void;apply?(mode?:string):void;cancel?():void;error?:string;wrap?(p:Primitive):void}

export function TextControls({p,original=p,change,apply,cancel,error,wrap}:Props){
  const style=p.lettering??plain;
  const noto=original.lettering?.family==='noto'||style.family==='noto';
  const [face,setFace]=useState<typeof import('./NotoOutline')>();
  const [attempt,retry]=useState(0);
  const [failed,mark]=useState(false);
  useEffect(()=>{
    if(!noto||face)return;
    let active=true;
    mark(false);
    void import('./NotoOutline').then(module=>{if(active)setFace(module);},()=>{if(active)mark(true);});
    return ()=>{active=false;};
  },[noto,face,attempt]);
  if(noto&&!face)return failed?<button type="button" onClick={()=>retry(x=>x+1)}>Заново загрузить Noto Sans</button>
    :<small role="status">Загружаем шрифт…</small>;
  function write(text:string,font:LetterStyle){
    let result:ReturnType<typeof typeset>;
    try{result=typeset(original,text,font,face?.vectorFont);}
    catch{change({...p,text,outlines:[]});return;}
    const {width,length,outlines}=result;
    const scale=p.wrapRadius&&p.wrapRadius>0?Math.min(1,Math.PI*1.98*p.wrapRadius/width):1;
    change({...p,text,lettering:font,outlines,width:width*scale,length:length*scale});
  }
  const set=(patch:Partial<LetterStyle>)=>write(p.text??'',{...style,...patch});
  return <div className="a3-text" onBlur={e=>{
    if(!e.currentTarget.closest('.a3-editor')?.querySelector('.a3-wrap')&&!e.currentTarget.contains(e.relatedTarget as Node|null))
      apply?.(e.relatedTarget?.matches(':active')?(e.relatedTarget as HTMLElement).dataset.mode:undefined);
  }} onKeyDown={e=>{
    if(!apply||e.nativeEvent.isComposing||e.target instanceof HTMLButtonElement)return;
    if(e.key==='Enter'){e.preventDefault();apply();}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel?.();}
  }}>
    <label>Текст<input aria-label="Текст надписи" required maxLength={32} value={p.text??''} enterKeyHint="done"
      onFocus={e=>e.target.select()} onChange={e=>write(e.target.value,style)}/></label>
    {apply&&<button type="button" title="Применить надпись" aria-label="Применить надпись"
      onPointerDown={e=>e.preventDefault()} onClick={()=>apply?.()}>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none"><path d="m3 10 5 5 9-10" stroke="currentColor" strokeWidth="2"/></svg>
    </button>}
    <label>Шрифт<select aria-label="Шрифт надписи" value={style.family??style.font}
      onChange={e=>set(e.target.value==='noto'?{font:'sans',family:'noto'}:{font:e.target.value as LetterStyle['font'],family:undefined})}>
      {face&&<option value="noto">Noto Sans</option>}
      <option value="sans">Arial</option><option value="serif">Georgia</option><option value="mono">Consolas</option>
    </select></label>
    {face&&style.family==='noto'&&<small><a href={face.license} target="_blank" rel="noreferrer">Лицензия Noto Sans</a></small>}
    {(['rounding','arc'] as const).map(key=>{
      const curve=key==='arc',name=curve?'По дуге':'Скругление';
      return <label key={key}>{name}<input type="range" aria-label={name+' надписи'}
        min={curve?-180:0} max={curve?180:100} step={curve?5:1}
        value={style[key]} onChange={e=>set({[key]:e.target.valueAsNumber})}/>
        <output>{style[key]}{curve?'°':'%'}</output></label>;
    })}
    {apply&&<label>{p.cut?'Глубина':'Рельеф'}, мм<input type="number" min=".01" max="100000"
      aria-label="Толщина надписи, мм" step="any" value={p.height||''}
      onChange={e=>change({...p,height:e.target.valueAsNumber||0})}/></label>}
    <div className="a3-wrap-row">
      {wrap&&<button type="button" aria-label="Нанести на цилиндр" title="Укажите круглую стенку"
        disabled={!!error} onPointerDown={e=>e.preventDefault()} onClick={()=>wrap(p)}>
        <svg width="16" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
          <ellipse cx="10" cy="4" rx="6.5" ry="2.6"/><path d="M3.5 4v11c0 4 13 4 13 0V4M1 9q9 6 18 0m-3 0h3v3"/>
        </svg>{p.wrapLink?'Сменить опору':'На поверхность'}</button>}
      {p.wrapLink?<button type="button" className="a3-linked" title="Надпись следует за диаметром. Нажмите, чтобы снять связь"
        aria-label="Снять привязку надписи" onClick={()=>change({...p,wrapLink:undefined})}>
        <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" fill="none">
          <path d="M8 7l3-3a4 4 0 0 1 6 6l-3 3M12 13l-3 3a4 4 0 0 1-6-6l3-3M7 13l6-6"/>
        </svg>Ø{Number((p.wrapRadius!*2).toFixed(2))}</button>:<label title="Радиус цилиндра, мм. 0 для плоской надписи">R
        <input type="number" aria-label="Радиус оборачивания, мм" step="any" min={0} max={100000}
          placeholder="мм" value={p.wrapRadius??''}
          onChange={e=>change({...p,wrapRadius:e.target.valueAsNumber||undefined})}/>
      </label>}
      {p.wrapRadius&&<button type="button" title="Развернуть в плоскость" aria-label="Развернуть надпись"
        onClick={()=>change({...p,wrapRadius:undefined,wrapLink:undefined})}>×</button>}
    </div>
    {error&&<small role="alert">{error}</small>}
  </div>;
}

interface Edit {wrap(p:Primitive):void;item:Block;preview(d?:Draft):void;commit(p:Primitive):void}
export function EditText(props:Edit){
  // A partially entered value must never undo a later move, material change or undo.
  return <TextDraft key={JSON.stringify(props.item)} {...props}/>;
}
function TextDraft({item,preview,commit,wrap}:Edit){
  const [next,set]=useState<Primitive>();
  const [error,warn]=useState('');
  const changed=useRef(false);
  useLayoutEffect(()=>()=>preview(),[preview]);
  const cancel=()=>{changed.current=false;set(undefined);warn('');preview();};
  function change(p:Primitive){
    changed.current=true;set(p);
    try{checkPrimitive(p,true);}
    catch(e){preview();warn(!p.text?.trim()?'Введите надпись':(e as Error).message);return;}
    warn('');preview({value:p,color:item.color,z:item.z,edit:item.id});
  }
  function apply(mode?:string){
    if(!changed.current||error||!next)return;
    cancel();
    if(mode&&next.cut!==(mode==='cut')){commit({...next,cut:mode==='cut'});return;}
    if(next.wrapLink!==item.shape.wrapLink||next.height!==item.shape.height||next.text!==item.shape.text||next.wrapRadius!==item.shape.wrapRadius||JSON.stringify(next.lettering)!==JSON.stringify(item.shape.lettering))
      commit(next);
  }
  return <TextControls original={item.shape} wrap={wrap} p={next??item.shape} change={change} apply={apply} cancel={cancel} error={error}/>;
}
