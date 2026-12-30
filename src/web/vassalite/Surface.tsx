import { useEffect,useRef,useState,useLayoutEffect,type PointerEvent } from 'react';
import type { createPlacement } from './Placement';
import { floor,times, type Frame } from '../../contracts/spatial';
import { defaultMat, unitNames, unitSize, type Mat } from './Workplane';
import './surface.css';

const presets=[[200,200],[150,150],[220,220],[250,210],[300,300],[210,297],[420,297]];
const defaults='asa-mat:default';
const steps=[.5,1,2,5,10];
function loadMat(key:string):Mat{
  try{
    const v={...defaultMat,...JSON.parse(localStorage.getItem(key)??localStorage.getItem(defaults)??'null')};
    if([v.width,v.depth].every(n=>Number.isFinite(n)&&n>=20&&n<=1000)&&steps.includes(v.interval)&&[0,.1,.25,.5,1,2,5,10].includes(v.snap)&&
      ['mm','cm','in'].includes(v.units)&&/^#[0-9a-f]{6}$/i.test(v.background)&&Number.isFinite(v.speed)&&v.speed>=.2&&v.speed<=2&&
      [v.shadows,v.visible,v.economy].every(n=>typeof n==='boolean'))return v;
  }catch{/* Local settings optional. */}
  return defaultMat;
}

type Bounds=import('../../contracts/render').CadRenderBounds;
export function useSurface(tool:ReturnType<typeof createPlacement>,key:string,stock?:Bounds){
  const [selecting,pick]=useState(false);
  const [plane,set]=useState<Frame & {base?:boolean}>(floor);
  // The next drop must use the new face height as well as the first object.
  const prior=useRef(stock);
  useLayoutEffect(()=>{
    const old=prior.current;
    if(stock)prior.current=stock;
    if(!plane.base||!stock||!old)return;
    const axis=plane.axes[2].findIndex(x=>Math.abs(x)>1-1e-8);
    if(axis<0)return;
    const origin=[...plane.origin] as Frame['origin'];
    for(const edge of ['min','max']){
      const k=(edge+'XYZ'[axis]) as keyof Bounds;
      if(Math.abs(origin[axis]-old[k])<1e-5&&old[k]!==stock[k]){
        origin[axis]=stock[k];
        set({...plane,origin});
        break;
      }
    }
  },[plane,stock]);
  const [settings,show]=useState(false);
  const [mat,resize]=useState(()=>loadMat(key));
  function reset(){set(floor);pick(false);}
  function place(e:PointerEvent){
    if(!e.isPrimary||e.button!==0||!(e.target instanceof HTMLCanvasElement))return;
    e.stopPropagation();
    const frame=tool.view.support(e.clientX,e.clientY);
    if(frame&&e.shiftKey){
      const [x,y,z]=frame.axes;
      set({...frame,axes:[x,times(y,-1),times(z,-1)]});
    }else set(frame??floor);
    pick(false);
  }
  function save(value:Mat,remember=false){
    resize(value);show(false);
    try{
      localStorage.setItem(key,JSON.stringify(value));
      if(remember)localStorage.setItem(defaults,JSON.stringify(value));
    }catch{/* Session only. */}
  }
  return {mat,save,plane,setPlane:(f:Frame)=>{set(f);pick(false);},selecting,settings,show,reset,pick,place};
}
type Props={surface:ReturnType<typeof useSurface>};
function FieldSettings({surface:s}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const [m,update]=useState(s.mat);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const scale=unitSize[m.units];
  function dimension(k:'width'|'depth',label:string){
    const suffix={mm:'мм',cm:'см',in:'дюймы'}[m.units];
    return <label>{label}, {suffix}
      <input key={m.units+':'+k} type="number" name={k} step="any" required
        aria-label={(k==='depth'?'Глубина':label)+', '+suffix}
        min={+(20/scale).toFixed(6)} max={+(1000/scale).toFixed(6)} defaultValue={+(m[k]/scale).toFixed(6)}
        onChange={e=>update({...m,[k]:+(e.target.valueAsNumber*scale).toFixed(4)})}/>
    </label>;
  }
  function check(k:'shadows'|'visible'|'economy',label:string){
    return <label>{label}<input type="checkbox" disabled={k==='shadows'&&m.economy}
      checked={k==='shadows'?m.shadows&&!m.economy:m[k]} onChange={()=>update({...m,[k]:!m[k]})}/></label>;
  }
  const sizes=(width:number,depth:number)=>{
    update({...m,width,depth});
    const fields=ref.current!.querySelectorAll<HTMLInputElement>('input[type=number]');
    fields[0].value=String(+(width/scale).toFixed(6));fields[1].value=String(+(depth/scale).toFixed(6));
  };
  const length=Number.isFinite(m.width)&&Number.isFinite(m.depth);
  return <dialog ref={ref} className="a3-settings" aria-label="Параметры рабочего пространства"
    onCancel={()=>s.show(false)} onClick={e=>{if(e.target===ref.current)s.show(false);}}>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!length||[m.width,m.depth].some(x=>x<20||x>1000))return;
      s.save(m);
    }}>
      <header>Параметры рабочего пространства
        <button type="button" aria-label="Закрыть параметры" onClick={()=>s.show(false)}>×</button>
      </header>
      <section>
        <label>Цвет фона<input type="color" value={m.background} onChange={e=>update({...m,background:e.target.value})}/></label>
        {check('shadows','Показать тени')}
        {check('visible','Показать сетку')}
        {check('economy','Энергосберегающий режим')}
        <label>Скорость масштабирования<span><input type="range" min=".2" max="2" step=".1"
          value={m.speed} onChange={e=>update({...m,speed:e.target.valueAsNumber})}/>
          <small>Медленно <span>Быстро</span></small></span></label>
      </section>
      <section>
        <label>Единицы поля<select aria-label="Единицы поля" value={m.units} disabled={!length}
          onChange={e=>update({...m,units:e.target.value as Mat['units']})}>
          {Object.entries(unitNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Наборы<select aria-label="Наборы" value={presets.findIndex(([a,b])=>a===m.width&&b===m.depth)}
          onChange={e=>{const [a,b]=presets[+e.target.value];sizes(a,b);}}>
          <option value="-1" disabled>Свой размер</option>
          {presets.map(([a,b],i)=><option key={i} value={i}>{['ASA 3D · ','','','','','A4 · ','A3 · '][i]}{a} × {b} мм</option>)}
        </select></label>
        <div className="a3-dimensions">{dimension('width','Ширина')}{dimension('depth','Длина')}</div>
        <label>Клетка, мм<select aria-label="Клетка, мм" name="interval" value={m.interval}
          onChange={e=>update({...m,interval:+e.target.value})}>
          {steps.map(v=><option value={v} key={v}>{v}</option>)}</select></label>
        <button id="a3-default" type="button" onClick={()=>{if(length&&ref.current?.querySelector('form')?.reportValidity())s.save(m,true);}}>Использовать по умолчанию</button>
      </section>
      <footer><button type="button" onClick={()=>s.save(defaultMat)}>Сбросить</button>
        <button type="submit">Применить</button></footer>
    </form>
  </dialog>;
}
export function FieldControls({surface:s,children}:Props&{children:import('react').ReactNode}){
  return <>
    {s.selecting&&<button className="a3-reading" onClick={()=>s.pick(false)}>Выберите грань · Отмена</button>}
    <div className="a3-field-controls">
    {s.plane!==floor&&<button className="a3-flat" onClick={s.reset}>Вернуться к XY</button>}
    <button className="a3-config" aria-label="Параметры поля" title="Параметры поля" onClick={()=>s.show(true)}>
      <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M2 5h3m4 0h7M2 13h7m4 0h3"/><circle cx="7" cy="5" r="2"/><circle cx="11" cy="13" r="2"/>
      </svg><span>Параметры</span></button>
    {children}
    </div>
    {s.settings&&<FieldSettings surface={s}/>}
  </>;
}
