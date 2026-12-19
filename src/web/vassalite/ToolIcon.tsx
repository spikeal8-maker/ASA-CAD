import type { CadViewportViewName } from '../CadViewport';
const paths = {
  save: 'M4 3h13l4 4v14H3V3Z M8 3v6h8V3 M7 21v-8h10v8',
  add: 'M5 3h10l4 4v14H5Z M12 9v8 M8 13h8',
  open: 'M3 18V5h7l2 3h8v3 M3 19l3-8h16l-3 8Z',
  undo: 'M9 4 3 10l6 6 M4 10h10q7 0 7 8v1',
  redo: 'M15 4l6 6-6 6 M20 10H10q-7 0-7 8v1',
  grid: 'M3 3h18v18H3z M9 3v18M15 3v18M3 9h18M3 15h18',
  home: 'M2 11 12 3l10 8 M5 9v12h5v-7h4v7h5V9',
  fit: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6 M8 8h8v8H8z',
  plus: 'M4 12h16M12 4v16', minus: 'M4 12h16',
  download: 'M12 3v12m-6-6 6 6 6-6M3 15v6h18v-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  close: 'M5 5l14 14M19 5 5 19',
  show: 'M9 5l7 7-7 7', hide: 'M15 5l-7 7 7 7',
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

export function ViewTools({request}: {request(v: CadViewportViewName): void}) {
  return <nav aria-label="Камера">
    <div className="a3-cube">
      <button aria-label="Сверху" title="Сверху" onClick={()=>request('top')}>Верх</button>
      <button aria-label="Спереди" title="Спереди" onClick={()=>request('front')}>Перед</button>
      <button aria-label="Справа" title="Справа" onClick={()=>request('right')}>Право</button>
    </div>
    {views.map(([v,label,icon])=><button key={v} aria-label={label} title={label}
      onClick={()=>request(v)}><ToolIcon name={icon}/></button>)}
  </nav>;
}
