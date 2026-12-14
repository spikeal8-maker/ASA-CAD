import {useState} from 'react';
import {anchors,type DraftEntity,type DraftAnchor,type Point} from '../../../contracts/drafting';
import {stepNames,type PathPlan,type Step} from '../../../contracts/pathPlan';

export function Numeric({name,value,onChange}:{name:string;value:number;onChange:(n:number)=>void}){
  return <label>{name}<input required type="number" step="any" aria-label={name}
    value={Number.isFinite(value)?Number(value.toPrecision(12)):''} onChange={e=>onChange(e.currentTarget.valueAsNumber)}/></label>;
}
export function Pair({name,p,set}:{name:string;p:Point;set:(p:Point)=>void}){
  return <>
    <Numeric name={name+' X'} value={p[0]} onChange={n=>set([n,p[1]])}/>
    <Numeric name={name+' Y'} value={p[1]} onChange={n=>set([p[0],n])}/>
  </>;
}

const roleNames:Record<string,string>={start:'Начало',end:'Конец',center:'Центр',middle:'Середина',arcStart:'Начало дуги',arcEnd:'Конец дуги'};
export function PathFields({plan:p,set,list,edit}:{plan:PathPlan;set:(p:PathPlan)=>void;list:DraftEntity[];edit:boolean}){
  const [paste,write]=useState(''),[error,warn]=useState('');
  function read(){
    try{
      const steps=paste.trim().split(/\n|;/).map((text,i):Step=>{
        const [type,...rest]=text.trim().split(/\s+/);
        const types:Record<string,Step['kind']>={Л:'line',С:'delta',Д:'arc',X:'x',Y:'y',З:'close'};
        const kind=types[type.toUpperCase()];
        const link=/^=\d+$/.test(rest.at(-1)??'')?{equal:Number(rest.pop()!.slice(1))-1}:{};
        const [u=0,v=0,w]=rest.map(s=>Number(s.replace(',','.')));
        const n=kind==='close'?0:kind==='x'||kind==='y'?1:2;
        if(!kind||rest.length<n||rest.length>n+1||rest.some(v=>!Number.isFinite(Number(v.replace(',','.')))))
          throw Error('Проверьте строку '+(i+1));
        if(kind==='arc')return {kind,...link,u,v,radius:0,...(w===undefined?{}:{heading:w})};
        return {kind,...link,u:n?u:0,v:n===2?v:0,radius:rest.length>n?Number(rest[n].replace(',','.')):0};
      });
      set({...p,steps});write('');warn('');
    }catch(e){warn((e as Error).message);}
  }
  return <>
    <div className="kd-f-pair">
      <Pair name={p.anchor?'Смещение':'База'} p={p.origin} set={origin=>set({...p,origin})}/>
    </div>
    <select aria-label="Привязка базы" value={p.anchor?JSON.stringify([p.anchor.id,p.anchor.role]):''}
      onChange={e=>{
        const [id,role]=JSON.parse(e.target.value||'[]');
        set({...p,anchor:id?{id,role} as DraftAnchor:undefined});
      }}>
      <option value="">От начала координат</option>
      {list.flatMap((e,i)=>Object.keys(anchors(e)).map(k=>{
        const value=JSON.stringify([e.id,k]);
        return <option key={value} value={value}>№{i+1} · {roleNames[k]??k}</option>;
      }))}
    </select>
    {!edit&&<details><summary>Вставить таблицу размеров</summary>
      <small>Одна строка на участок. Л — длина и угол, С — приращения X и Y. Последним можно добавить радиус в начале стороны. Д — радиус и поворот, затем необязательный угол входа. X или Y — до размера от базы. З — замкнуть. Для одинакового радиуса допишите = и номер предыдущего участка, например =1.</small>
      <textarea rows={4} aria-label="Таблица размеров" placeholder={'Л 80 0\nЛ 40 90 5\nС -80 0 5\nЗ'} value={paste} onChange={e=>write(e.target.value)}/>
      <button type="button" onClick={read}>Заполнить участки</button>
      {error&&<p role="alert">{error}</p>}
    </details>}
    <div className="kd-f-steps">{p.steps.map((s,i)=>{
      const change=(x:Partial<Step>)=>set({...p,steps:p.steps.map((t,j)=>i===j?{...s,...x}:t)});
      const arc=s.kind==='arc',pair=arc||s.kind==='line'||s.kind==='delta';
      return <div key={i} className="kd-f-step">
        <b>{i+1}</b>
        <select aria-label={'Участок '+(i+1)} value={s.kind} disabled={edit}
          onChange={e=>change({kind:e.target.value as Step['kind'],radius:0})}>
          {Object.entries(stepNames).map(([k,t])=><option key={k} value={k}>{t}</option>)}
        </select>
        {!edit&&<button type="button" aria-label={'Убрать участок '+(i+1)} onClick={()=>set({...p,steps:p.steps.filter((_,k)=>k!==i)})}>×</button>}
        <div className="kd-f-pair">
          {s.kind!=='close'&&!(arc&&s.equal!==undefined)&&<Numeric name={(arc?'Радиус':s.kind==='line'?'Длина':s.kind==='delta'?'ΔX':s.kind.toUpperCase())+' '+(i+1)} value={s.u} onChange={u=>change({u})}/>}
          {pair&&<Numeric name={(arc?'Поворот':s.kind==='line'?'Угол':'ΔY')+' '+(i+1)} value={s.v} onChange={v=>change({v})}/>}
          {!arc&&s.equal===undefined&&i>0&&p.steps[i-1].kind!=='arc'&&<Numeric name={'Скругл. '+(i+1)} value={s.radius} onChange={radius=>change({radius})}/>}
          {arc&&s.heading!==undefined&&<Numeric name={'Вход '+(i+1)} value={s.heading} onChange={heading=>change({heading})}/>}
        </div>
        {(arc||s.radius>0)&&i>0&&<select aria-label={'Связь радиуса '+(i+1)} value={s.equal??''}
          onChange={e=>change({equal:e.target.value===''?undefined:Number(e.target.value)})}>
          <option value="">Свой радиус</option>
          {p.steps.slice(0,i).map((t,j)=>t.equal===undefined&&(arc?t.kind==='arc':t.radius>0)?
            <option key={j} value={j}>Как у участка {j+1}</option>:null)}
        </select>}
        {arc&&<label><input type="checkbox" checked={s.heading===undefined} onChange={e=>change({heading:e.target.checked?undefined:0})}/> По касательной</label>}
      </div>;
    })}</div>
    {!edit&&<button type="button" onClick={()=>set({...p,steps:[...p.steps,{kind:'line',u:25,v:0,radius:0}]})}>＋ Участок</button>}
  </>;
}