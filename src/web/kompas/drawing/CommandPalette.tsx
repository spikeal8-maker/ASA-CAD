import { useLayoutEffect, useRef, useState } from 'react';
import { type Actions, Tool } from '../DocumentBar';

export type PaletteGroup=[string,string[],boolean?];
export type Palette={name:string;anchor:HTMLElement;groups:PaletteGroup[]};

export function CommandPalette({palette,actions,close}:{palette:Palette;actions:Actions;close:()=>void}){
  const [query,filter]=useState('');
  const normalize=(s:string)=>s.toLowerCase().replaceAll('ё','е');
  const terms=normalize(query).trim().split(/\s+/);
  const groups=palette.groups.map(([title,ids])=>({
    title,ids:ids.filter(id=>{
      const a=actions.get(id);
      return a&&terms.every(word=>normalize(title+' '+a.label).includes(word));
    })
  })).filter(group=>group.ids.length);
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
    <header>{palette.name}<button aria-label="Закрыть инструменты" onClick={close}>×</button>
      <input type="search" aria-label="Найти инструмент" placeholder="Поиск инструмента" value={query}
        onChange={e=>{filter(e.target.value);ref.current!.scrollTop=0;}}
        onKeyDown={e=>{
          if(e.key!=='Enter'||e.nativeEvent.isComposing)return;
          e.preventDefault();e.stopPropagation();
          if(!e.repeat)ref.current?.querySelector<HTMLButtonElement>('.kd-tool:enabled')?.click();
        }}/>
    </header>
    {!groups.length&&<p role="status">Таких инструментов в группе нет</p>}
    <div className="kd-palette-list" onClick={e=>{
      if((e.target as Element).closest('button:enabled')){ref.current?.close();close();}
    }}>
      {groups.map(({title,ids})=><div key={title}>
        <strong>{title}</strong>
        {ids.map(id=>{
          const a=actions.get(id);
          return a&&<Tool key={id} action={a} label={a.label}/>;
        })}
      </div>)}
    </div>
  </dialog>;
}
