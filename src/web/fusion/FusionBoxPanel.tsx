import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {action} from './liveActions';
import {
  BOX_SIZE_MAX,BOX_SIZE_MIN,boxSizeError,closeFusionBox,commitFusionBox,
  getFusionBoxState,setFusionBoxField,subscribeFusionBox,type FusionBoxField,
} from './FusionBox';

const fields:ReadonlyArray<{key:FusionBoxField;name:string}>= [
 {key:'sizeX',name:'Длина'},{key:'sizeY',name:'Ширина'},{key:'sizeZ',name:'Высота'},
];
const invalid=(value:number)=>!Number.isFinite(value)||value<BOX_SIZE_MIN||value>BOX_SIZE_MAX;

export function FusionBoxPanel({activeCommand}:{activeCommand?:string|null}){
 const state=useSyncExternalStore(subscribeFusionBox,getFusionBoxState,getFusionBoxState);
 const [collapsed,setCollapsed]=useState(false);
 const sizeError=boxSizeError(state.sizeX,state.sizeY,state.sizeZ);
 const error=sizeError??state.error;
 useEffect(()=>{if(state.open)setCollapsed(false);},[state.open]);
 useEffect(()=>{if(state.open&&activeCommand)closeFusionBox();},[state.open,activeCommand]);
 useEffect(()=>{
  if(!state.open)return;
  const key=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||event.defaultPrevented)return;
   if((event.target as Element|null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard'))return;
   event.preventDefault();event.stopPropagation();closeFusionBox();
  };
  document.addEventListener('keydown',key,true);
  return()=>document.removeEventListener('keydown',key,true);
 },[state.open]);
 if(!state.open)return null;
 const title=action('part.box')?.label||'Брусок';
 const submit=()=>{if(!sizeError&&!state.busy)void commitFusionBox();};
 return <section className="live-parameters live-box-parameters" role="dialog" aria-label={title} data-command="part.box"
  onKeyDown={event=>{
   if(event.key==='Enter'&&(event.target as Element).matches('input')&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();submit();}
   if(event.key==='Escape'){event.stopPropagation();closeFusionBox();}
  }}>
  <header style={{cursor:'default'}}>
   <button type="button" aria-label={collapsed?'Развернуть параметры':'Свернуть параметры'} aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}>{collapsed?'+':'−'}</button>
   <strong>{title}</strong>
   <button type="button" aria-label="Отменить команду" onClick={closeFusionBox}>×</button>
  </header>
  {!collapsed&&<>
   <div className="live-param-body">
    {fields.map(field=><label className="live-param-row" key={field.key}><span>{field.name}</span><div>
     <input type="number" aria-label={field.name} aria-invalid={invalid(state[field.key])} min={BOX_SIZE_MIN} max={BOX_SIZE_MAX} step="any"
      value={Number.isFinite(state[field.key])?state[field.key]:''} disabled={state.busy}
      onChange={event=>setFusionBoxField(field.key,event.target.value===''?NaN:Number(event.target.value))}/>
     <small>мм</small>
    </div></label>)}
    <p className="live-param-note">Брусок строится на плоскости XY с центром в начале координат. В существующей детали он объединяется с телом.</p>
    {error&&<p role="alert" className="live-param-error">{error}</p>}
   </div>
   <footer>
    <small>мм</small>
    <button type="button" className="live-commit" disabled={!!sizeError||state.busy} onClick={submit}>{state.busy?'Расчёт…':'ОК'}</button>
    <button type="button" disabled={state.busy} onClick={closeFusionBox}>Отмена</button>
   </footer>
  </>}
 </section>;
}
