import React,{useEffect,useMemo,useState} from 'react';
import {mmPerUnit} from '../../application/drawingViews';
import {commitSourceObjects} from '../../application/CommitSourceObjects';
import {assignRule,nest,plastic,program} from '../../application/Workshop';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import {materialOf} from '../../contracts/partMaterial';
import {objectsOf,type Item} from '../../contracts/objects';
import {constructionTools,makesBody} from '../../contracts/construction';
import {getFusionMeasureHost} from './FusionMeasureState';
import {workshop} from './WorkshopActions';

type Props={app:CadApplication;part:CadPartDocument;tool:string;close():void;rule():void};
function download(name:string,data:string,type:string){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const read=(s:string)=>s.trim()?Number(s.replace(',','.')):NaN;
const text=(e:unknown)=>e instanceof Error?e.message:'Проверьте параметры';
function Impact({part}:{part:CadPartDocument}){
  const [volume,set]=useState(0),[error,fail]=useState('');
  const [density,d]=useState(String(materialOf(part)?.density??''));
  const [factor,f]=useState('');
  useEffect(()=>{
    let current=true;
    const host=getFusionMeasureHost();
    if(!host||!part.bodies.length){fail('Постройте тело');return;}
    host.adapter.measure(part,{kind:'model-summary'}).then(v=>{
      if(v.kind!=='model-summary')throw Error('Не удалось измерить тело');
      if(current)set(v.volume*mmPerUnit[part.units]**3);
    }).catch(e=>{if(current)fail(text(e));});
    return ()=>{current=false;};
  },[part]);
  const kg=read(density)*volume/1e6;
  return error?<span role="alert">{error}</span>:<>
    <label>Плотность, г/см³<input value={density} inputMode="decimal" onChange={e=>d(e.target.value)}/></label>
    <label>Выбросы производства, кг CO₂-экв. на кг
      <input value={factor} inputMode="decimal" onChange={e=>f(e.target.value)}/></label>
    <small>Укажите коэффициент поставщика. Расчёт по объёму модели для одного материала без отходов и перевозки.</small>
    {kg>0&&Number.isFinite(kg)&&<output>Масса {Number(kg.toPrecision(5))} кг
      {read(factor)>=0&&Number.isFinite(read(factor))?' · '+Number((kg*read(factor)).toPrecision(5))+' кг CO₂-экв.':''}</output>}
  </>;
}
function Layout({items}:{items:Item[]}){
  const [size,resize]=useState(['300','200','3']);
  const [thickness,setThickness]=useState('');
  const gauges=Array.from(new Set(items.flatMap(o=>o.shape&&!o.hidden&&!o.shape.cut?o.shape.height:[])));
  const [w,h]=size.map(read);
  let preview:React.ReactNode;
  try{
    const rows=nest(thickness?items.filter(o=>o.shape?.height===Number(thickness)):items,w,h,read(size[2]));
    const cells=rows.map(({x,y,w,h})=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>').join('');
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="0 0 '+w+' '+h+'"><g fill="none" stroke="black" stroke-width=".1">'+cells+'</g></svg>';
    preview=<><svg style={{maxHeight:180,width:'100%'}} viewBox={'0 0 '+w+' '+h}>
      <rect width={w} height={h} fill="#e1edf5"/>
      {rows.map(({x,y,w,h,name},i)=><rect key={i} x={x} y={y} width={w} height={h} stroke="#fff" fill="#28718e"><title>{name}</title></rect>)}
    </svg>
    <span>На листе {rows.length} из {items.length} заготовок</span>
    <button type="button" onClick={()=>download('layout.svg',svg,'image/svg+xml')}>Скачать раскрой SVG</button></>;
  }catch(e){preview=<span role="alert">{text(e)}</span>;}
  return <>
    <small>Прямоугольные заготовки в XY одной толщины. Проверяйте состав перед резкой.</small>
    <select aria-label="Толщина листа" value={thickness} onChange={e=>setThickness(e.target.value)}>
      <option value="">Все заготовки</option>
      {gauges.map(t=><option key={t} value={t}>{+t.toFixed(5)} мм</option>)}
    </select>
    {['Ширина','Длина','Зазор'].map((name,i)=><label key={i}>{name}, мм
      <input value={size[i]} inputMode="decimal" onChange={e=>resize(size.map((s,k)=>k===i?e.target.value:s))}/></label>)}
    {preview}
  </>;
}
const sample='{"nodes":[["a",10],["b","a","*",2]],"bodies":[["wall","0 0 0","$b 0 0",2,"$a","0 0 1"]]}';
export function WorkshopDialog({app,part,tool,close,rule}:Props){
  const [busy,lock]=useState(false),[error,warn]=useState('');
  const [source,write]=useState(sample);
  const items=objectsOf(part)??[];
  const rules=part.constructions?.filter(c=>c.tool==='plasticRule')??[];
  const [id,choose]=useState('');
  const selected=rules.find(c=>c.id===id)??rules[0];
  const rows=selected?plastic(items,selected):[];
  const title=workshop[tool][0];
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)close();};
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[busy,close]);
  const job=useMemo(()=>{
    if(!['automation','graph'].includes(tool))return;
    try{return {output:program(source)};}catch(e){return {error:text(e)};}
  },[source,tool]);
  const apply=async()=>{
    if(app.getDocument()!==part||busy)return;
    warn('');lock(true);
    try{
      const changed=job?.output?[...items,...job.output.items]:assignRule(items,selected!);
      if(await commitSourceObjects(app,part,changed))close();
    }catch(e){warn(text(e));}finally{lock(false);}
  };
  return <section className="cad-construction" role="dialog" aria-label={title} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>{title}</strong><button disabled={busy} onClick={close} aria-label="Закрыть">×</button></header>
    <div className="construct-fields">
      {tool==='impact'?<Impact part={part}/>:tool==='nest'?<Layout items={items}/>:job?<>

        <small>Локальный сценарий ASA в формате JSON. Узлы задают числа или вычисления (+, −, *, /). Ссылки в параметрах тел начинаются с $. Сценарии Autodesk не выполняются.</small>
        <textarea value={source} maxLength={24000} rows={6} aria-label="Сценарий ASA" onChange={e=>write(e.target.value)}/>
        <input type="file" accept=".json" aria-label="Открыть сценарий" onChange={async e=>{
          const file=e.target.files?.[0];if(!file)return;
          if(file.size>48000){warn('Сценарий больше 48 КБ');return;}
          try{write(await file.text());warn('');}catch(e){warn(text(e));}
        }}/>
        <details><summary>Команды создания тел</summary>{Object.entries(constructionTools).filter(([id])=>makesBody(id)&&!id.startsWith('cut')).map(([id,t])=>
          <p key={id}><b>{id}</b> · {t.title} · {t.fields.map(f=>f[0]).join(' / ')}</p>)}</details>
        {job.error?<span role="alert">{job.error}</span>:job.output&&<>
          <output>{[...job.output.data].map(([n,v])=>n+' = '+v).join(' · ')}</output>
          {job.output.items.map((o,i)=><span key={i}>{o.name} · {[o.shape.width,o.shape.length,o.shape.height].map(n=>+n.toFixed(3)).join(' × ')} мм</span>)}
          <button onClick={()=>download('asa-program.json',source,'application/json')}>Сохранить сценарий</button>
        </>}
      </>:<>
        <button onClick={rule}>Создать или изменить правило</button>
        {selected&&<select value={selected.id} aria-label="Правило" onChange={e=>choose(e.target.value)}>
          {rules.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select>}
        <small>Сравнение толщины стенок, рёбер и защёлок в исходных параметрах. Проверено {rows.length} из {items.length}.</small>
        {rows.map(r=><span key={r.item.id}>{r.item.name} · {r.warnings.join(' · ')||'соответствует'}</span>)}
      </>}
      {error&&<span role="alert">{error}</span>}
    </div>
    {(job||tool==='assign')&&<footer><button disabled={busy||!(job?.output||tool==='assign'&&rows.some(r=>r.warnings.length))} onClick={apply}>
      {job?'Построить':'Применить к проверенным фигурам'}</button></footer>}
  </section>;
}
