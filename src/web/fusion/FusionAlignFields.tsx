import {useMemo,useState} from 'react';
import type {Item} from '../../contracts/objects';
import {bodyPicks,placement,type Alignment} from './FusionAlign';
import {selectable} from './FusionBodyAction';

export function useAlignment(items:Item[],active:boolean,ids?:ReadonlySet<string>){
  const picks=useMemo(()=>active?bodyPicks(items):[],[items,active]);
  const [v,set]=useState<Alignment>(()=>{
    const from=picks.find(p=>selectable(p.item)&&ids?.has(p.item.id))?.item.id??picks.find(p=>selectable(p.item))?.item.id??'';
    const to=picks.find(p=>p.item.id!==from&&ids?.has(p.item.id))??picks.find(p=>p.item.id!==from);
    return {from,to:to?.item.id??'',fromAnchor:0,toAnchor:0,offset:0,
      flip:false,turn:0,axes:[true,true,true]};
  });
  const plan=active?placement(picks,v):undefined;
  const fields=active?<FusionAlignFields state={{picks,v,set,plan}}/>:null;
  return {plan,fields};
}

type State={picks:ReturnType<typeof bodyPicks>;v:Alignment;set:(next:Alignment)=>void;plan:ReturnType<typeof placement>|undefined};
function FusionAlignFields({state}:{state:State}){
  const {picks,v,set,plan}=state;
  const update=(change:Partial<Alignment>)=>set({...v,...change});
  function body(key:'from'|'to'){
    const anchor=key==='from'?'fromAnchor':'toAnchor';
    const options=picks.find(c=>c.item.id===v[key])?.anchors??[];
    const title=key==='from'?'Перемещаемое тело':'Неподвижное тело';
    const label=key==='from'?'Откуда':'Куда';
    return <>
      <label>{title}
        <select aria-label={title} value={v[key]} onChange={event=>{
          const id=event.target.value;
          if(key==='from'&&id===v.to)update({from:id,to:v.from,fromAnchor:0,toAnchor:0});
          else update({[key]:id,[anchor]:0});
        }}>
          {picks.map(({item},i)=><option key={item.id} value={item.id}
            disabled={key==='from'?!selectable(item):item.id===v.from}>{i+1}. {item.name}</option>)}
        </select>
      </label>
      <label>{label}
        <select aria-label={label} value={v[anchor]} onChange={e=>update({[anchor]:Number(e.target.value)})}>
          {options.map((a,i)=><option key={i} value={i}>{a.name}</option>)}
        </select>
      </label>
    </>;
  }
  return <>
    {body('from')}
    {body('to')}
    {!v.fromAnchor&&!v.toAnchor&&<div className="fb-row">
      {v.axes.map((enabled,i)=><label key={i} className="fb-check">
        <input type="checkbox" checked={enabled} onChange={()=>update({axes:v.axes.map((a,k)=>i===k?!a:a)})}/>
        Ось {'XYZ'[i]}
      </label>)}
    </div>}
    {v.toAnchor>0&&<label>Смещение по нормали, мм
      <input aria-label="Смещение по нормали, мм" type="number" step="any" required
        value={Number.isFinite(v.offset)?v.offset:''} onChange={e=>update({offset:e.target.valueAsNumber})}/>
    </label>}
    {v.fromAnchor>0&&v.toAnchor>0&&<div className="fb-row">
      <label className="fb-check"><input type="checkbox" checked={v.flip}
        onChange={()=>update({flip:!v.flip})}/>Развернуть</label>
      <label>Поворот
        <select aria-label="Поворот" value={v.turn} onChange={e=>update({turn:Number(e.target.value)})}>
          {[0,90,180,270].map(n=><option value={n} key={n}>{n}°</option>)}
        </select>
      </label>
    </div>}
    {plan&&typeof plan!=='string'&&<p>Смещение X / Y / Z · {plan.delta.map(n=>+n.toFixed(3)).join(' / ')} мм</p>}
  </>;
}
