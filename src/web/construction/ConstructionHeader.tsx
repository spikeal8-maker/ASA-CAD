import {useState} from 'react';

/** Keep the draft and the viewport preview mounted while inspecting geometry. */
export function ConstructionHeader({title,busy,close}:{title:string;busy:boolean;close():void}){
  const [open,setOpen]=useState(true);
  const label=open?'Свернуть параметры':'Развернуть параметры';
  return <header>
    <button className="construction-toggle" type="button" aria-expanded={open} aria-label={label}
      title={label} onClick={()=>setOpen(!open)}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d={open?'M3 10 8 5 13 10':'M3 6 8 11 13 6'} stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      </svg>
      <strong>{title}</strong>
    </button>
    <button type="button" aria-label="Закрыть" disabled={busy} onClick={close}>×</button>
  </header>;
}
