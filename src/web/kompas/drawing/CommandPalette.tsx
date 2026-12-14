import { useLayoutEffect, useRef } from 'react';
import { type Actions, Tool } from '../DocumentBar';

export type PaletteGroup=[string,string[],boolean?];
export type Palette={name:string;anchor:HTMLElement;groups:PaletteGroup[]};

export function CommandPalette({palette,actions,close}:{palette:Palette;actions:Actions;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    const position=()=>{
      const anchor=palette.anchor.getBoundingClientRect();
      const top=Math.max(6,Math.min(anchor.bottom+1,innerHeight-160));
      dialog.style.maxHeight=(innerHeight-top-6)+'px';
      dialog.style.top=top+'px';
      dialog.style.left=Math.max(6,Math.min(anchor.left,innerWidth-dialog.offsetWidth-6))+'px';
    };
    position();
    window.addEventListener('resize',position);
    return ()=>{window.removeEventListener('resize',position);dialog.close();};
  },[palette]);
  return <dialog ref={ref} className="kd-palette" aria-label={palette.name}
    onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{
      const r=e.currentTarget.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
    }}>
    <header>{palette.name}<button aria-label="Закрыть инструменты" onClick={close}>×</button></header>
    <div className="kd-palette-list" onClick={e=>{
      if((e.target as Element).closest('button:enabled')){ref.current?.close();close();}
    }}>
      {palette.groups.map(([title,ids])=>ids.some(id=>actions.has(id))&&<div key={title}>
        <strong>{title}</strong>
        {ids.map(id=>{
          const a=actions.get(id);
          return a&&<Tool key={id} action={a} label={a.label}/>;
        })}
      </div>)}
    </div>
  </dialog>;
}
