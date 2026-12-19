import { useState } from 'react';
import { ViewCube, type ViewProps } from './ViewCube';
const paths = {
  lock:'M5 10h14v11H5Z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  unlock:'M5 10h14v11H5Z M8 10V7a4 4 0 1 1 8 0 M12 14v3',
  hideBody:'M3 3l18 18M5 7l-4 5q6 8 15 5M8 5q8-2 15 7l-3 3M9 9a4 4 0 0 0 6 6',
  ruler: 'M3 3h5v13h13v5H3Z M3 6h2M3 10h3M3 14h2M8 21v-2M12 21v-3M16 21v-2',
  plane:'M2 6l20-4v20L2 18z M6 5.2v13.6M10.6 4.3v15.4M16 3.2v17.6M2 9l20-2M2 12h20M2 15l20 2',
  note:'M3 5Q3 3 5 3H19Q21 3 21 5V16Q21 18 19 18H14L9 22V18H5Q3 18 3 16Z M7 7H17 M7 10.5H17M7 14H13',
  project:'M3 7 12 3l9 4v9l-9 6-9-6Z M3 7l9 5 9-5 M12 12v10 M1 14l11 8 11-8',
  send:'M2 4 22 2l-6 20-5-9-9-2Z M11 13 22 2',
  user:'M6 20a7 7 0 0 1 12 0M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  invite:'M2 20q0-7 7-7 4 0 5 3 M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M18 13v8 M14 17h8',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  save: 'M4 3h13l4 4v14H3V3Z M8 3v6h8V3 M7 21v-8h10v8',
  add: 'M5 3h10l4 4v14H5Z M12 9v8 M8 13h8',
  open: 'M3 18V5h7l2 3h8v3 M3 19l3-8h16l-3 8Z',
  undo: 'M9 4 3 10l6 6 M4 10h10q7 0 7 8v1',
  redo: 'M15 4l6 6-6 6 M20 10H10q-7 0-7 8v1',
  grid: 'M3 3h18v18H3z M9 3v18M15 3v18M3 9h18M3 15h18',
  home: 'M2 11 12 3l10 8 M5 9v12h5v-7h4v7h5V9',
  fit: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6 M7 9l5-3 5 3v6l-5 3-5-3z M7 9l5 3 5-3m-5 3v6',
  plus: 'M4 12h16M12 4v16', minus: 'M4 12h16',
  download: 'M12 3v12m-6-6 6 6 6-6M3 15v6h18v-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  close: 'M5 5l14 14M19 5 5 19',
  show: 'M9 5l7 7-7 7', hide: 'M15 5l-7 7 7 7',
  list:'M9 5h12M9 12h12M9 19h12M3 4h2v2H3zM3 11h2v2H3zM3 18h2v2H3z',
  multi:'M2 3h9v9H2zM6 7l2 2 5-6M14 12h8v9h-8zM3 17l3 3 4-5',
  group:'M3 3h18v18H3zM6 6h8v8H6zM10 14v4h8v-8h-4',
  union:'M3 3h12v6a7 7 0 1 1-6 6H3z',
  common:'M3 3h12v12H3zM9 15a6 6 0 1 1 12 0 6 6 0 1 1-12 0M10 14l4-4',
  apart:'M2 2h8v8H2zM14 14h8v8h-8zM15 4h5v5M20 4l-6 6M4 15v5h5M4 20l6-6',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  down:'M3 20h18M12 3v13l-5-5m5 5 5-5',
  tape:'M3 19h11a8 8 0 1 0-11-7z M7 11a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M15 15h7v6M19 15v3',
  magnet:'M5 12V8a7 7 0 0 1 14 0v7h-5V8a2 2 0 0 0-4 0v7H5z M5 11h5m4 0h5 M2 20q3-4 9 0t11 0',
  mirror:'M12 2v20 M9 4 2 20h7z M15 4l7 16h-7z',
  reveal:'M8 17h8m-7 3h6M7 14a7 7 0 1 1 10 0l-1 2H8z',
  align:'M12 2v20M3 5h18v5H3zM6 14h12v5H6z',
  array:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',
  paste:'M8 5H4v17h16V5h-4M8 3h8v5H8zM8 12h8M8 16h8',
  copy:'M3 3h12v4M3 3v13h4M8 8h13v13H8z',
  duplicate: 'M9 9h12v12H9z M5 15H3V3h12v2',
  focus: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v6m0 8v6M2 12h6m8 0h6',
};
export type Icon = keyof typeof paths;
export function ToolIcon({name}: {name: Icon}) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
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
