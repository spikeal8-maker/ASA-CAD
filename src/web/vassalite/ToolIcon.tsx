import {drawings} from './ToolDrawings';
import { useState } from 'react';
import { ViewCube, type ViewProps } from './ViewCube';
const paths = {
  send:'M2 4 22 2l-6 20-5-9-9-2Z M11 13 22 2',
  user:'M6 20a7 7 0 0 1 12 0M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  invite:'M2 20q0-7 7-7 4 0 5 3 M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M18 13v8 M14 17h8',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  save: 'M4 3h13l4 4v14H3V3Z M8 3v6h8V3 M7 21v-8h10v8',
  add: 'M5 3h10l4 4v14H5Z M12 9v8 M8 13h8',
  open: 'M3 18V5h7l2 3h8v3 M3 19l3-8h16l-3 8Z',
  grid: 'M3 3h18v18H3z M9 3v18M15 3v18M3 9h18M3 15h18',
  plus: 'M4 12h16M12 4v16', minus: 'M4 12h16',
  download: 'M12 3v12m-6-6 6 6 6-6M3 15v6h18v-6',
  upload: 'M12 15V3m-6 6 6-6 6 6M3 15v6h18v-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  close: 'M5 5l14 14M19 5 5 19',
  show: 'M9 5l7 7-7 7', hide: 'M15 5l-7 7 7 7',
  list:'M9 5h12M9 12h12M9 19h12M3 4h2v2H3zM3 11h2v2H3zM3 18h2v2H3z',
  multi:'M2 3h9v9H2zM6 7l2 2 5-6M14 12h8v9h-8zM3 17l3 3 4-5',
  edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  array:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',
  focus: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v6m0 8v6M2 12h6m8 0h6',
};
export type Icon = keyof typeof paths | keyof typeof drawings;
export function ToolIcon({name}: {name: Icon}) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name in drawings?drawings[name as keyof typeof drawings]:<path d={paths[name as keyof typeof paths]}/>}</svg>;
}

const views = [['isometric','Изометрия','home'],['fit','Показать всё','fit'],
  ['zoom-in','Приблизить','plus'],['zoom-out','Отдалить','minus']] as const;

export function ViewTools({request, cube}: ViewProps) {
  const [ortho,set]=useState(cube.ortho);
  return <nav aria-label="Камера">
    <ViewCube request={request} cube={cube}/>
    {views.map(([v,label,icon])=><button key={v} aria-label={label} title={v==='isometric'?'Начальный вид':label}
      onClick={()=>request(v)}><ToolIcon name={icon}/></button>)}
    <button aria-label="Параллельная проекция" aria-pressed={ortho} title={ortho?'Перспектива':'Параллельная проекция'}
      onClick={()=>{cube.toggle();set(cube.ortho());}}><ToolIcon name="project"/></button>
  </nav>;
}
