import { homeLabel, LabBrand } from '../launcher/LabBrand';
import { curveIcons } from './drawing/curveIcons';
import { usePortable } from './usePortable';
import { PartEditorSelect } from '../launcher/PartEditorSelect';
import { ProjectTabs } from '../launcher/ProjectTabs';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { LabMode } from '../launcher/LabProject';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createCadUiActions, executeCadUiAction, indexCadUiActions, searchCadUiActions,
  type CadUiAction, type CadUiActionBindings, type CadUiCommandDefinition } from '../CadUiAction';
import registry from '../../../spec/ui/command-registry.v1.json';
import { useCadGoHome } from '../launcher/CadNavigation';
import { documentNames } from '../CadDocumentPresentation';
import { KIcon } from './KompasIcon';
import { kompasShell, useKompasShell } from './kompasShellStore';
import type { WorkspaceProps } from './WorkspaceProps';

const files = ['system.new','system.open','system.save'];
const history = ['system.undo','system.redo'];
export function actionsFor(props: WorkspaceProps, bindings: CadUiActionBindings) {
  const definitions = registry.commands.filter(c => c.id in bindings) as CadUiCommandDefinition[];
  return indexCadUiActions([...files.map(props.getAction), ...history.map(props.getAction),
    ...createCadUiActions(definitions, bindings)]);
}
export type Actions = ReadonlyMap<string,CadUiAction>;
export function run(actions: Actions, id: string) {
  const action = actions.get(id);
  if (action) void executeCadUiAction(action);
}

const icons: Record<string,string> = {
  'draft.removeSheet':'del','draft.circleTwo':'circle','draft.circleThree':'circle','draft.arcThree':'arc',
  'draft.centerRect':'rectangle','draft.tiltedRect':'rectangle','draft.halfPoint':'ctrlpoint','draft.bisector':'dimang',
  'draft.normalMid':'normal','draft.guideX':'auxline','draft.guideY':'auxline','draft.parallelLine':'parallel',
  'draft.normalLine':'normal','draft.tangentLine':'line','draft.polarArray':'gridpat','draft.divide':'split',
  'draft.copyVector':'copyobj','draft.reflectLine':'mirror','draft.explode':'split',
  'draft.linear':'dimlin', 'draft.dimension.linear':'dimlin','draft.dimension.angular':'dimang',
  'draft.dimension.radius':'dimrad','draft.dimension.diameter':'dimdia','drawing.annotation.centerline':'centerline',
  'drawing.annotation.centerMark':'autoaxis','drawing.annotation.leader':'leader',
  'drawing.layer':'layers','draft.finish':'check','draft.point':'ctrlpoint','draft.text':'textT','draft.delete':'del','draft.copy':'copyobj','draft.edit':'params',
  'draft.pan':'move','draft.svg':'saveas','draft.zoomIn':'zoomin','draft.zoomOut':'zoomout',
  'draft.ortho':'normal','drawing.sheet':'linkdraw','drawing.stamp':'stamp','draft.toPart':'extrude','draft.view':'v_front','draft.standard':'layout','draft.section':'sectionview','draft.distance':'measure','draft.horizontalSize':'dimh','draft.verticalSize':'dimv','draft.fillet':'sfillet','draft.chamfer':'schamfer',
  'draft.array':'gridpat','draft.length':'area','draft.aux':'auxline','draft.newSheet':'doc','draft.properties':'params',
  'draft.printPreview':'preview','draft.help':'helpq',
  'draft.saveAs':'saveas','draft.import':'open','draft.dxf':'saveas','draft.download':'save','view.fit':'zoomwin',
};
const custom: Record<string,string> = {
  ...curveIcons,
  'draft.openSource':'M3 7 12 2 21 7V17L12 22 3 17ZM3 7 12 12 21 7M12 12V22',
  'draft.linkViews':'M9 10 14 5a4 4 0 0 1 6 6l-5 5M15 14l-5 5a4 4 0 0 1-6-6l5-5M8 16l8-8',
  'draft.rebuildViews':'M20 10a8.5 8.5 0 1 0-1 7M20 4v6h-6',
  'draft.triEllipse':'M2 12a10 6 0 1 0 20 0a10 6 0 1 0-20 0M12 3V21M1 12H23','draft.diamond':'M12 3 22 12 12 21 2 12Z',
  'draft.select':'M5 3 19 14H12L9 21Z','draft.ellipse':'M2 12a10 6 0 1 0 20 0a10 6 0 1 0-20 0Z',
  'draft.polygon':'M2 12 7 3H17L22 12 17 21H7Z','drawing.hatch':'M3 3H21V21H3ZM3 10 10 3M3 17 17 3M6 21 21 6M13 21 21 13',
};
export function DocIcon({id,size=19}:{id:string;size?:number}) {
  return custom[id] ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinejoin="round" aria-hidden><path d={custom[id]}/></svg>
    : <KIcon name={icons[id] ?? id.split('.').at(-1)!} size={size}/>;
}
export function Tool({action:a, label, size}: {action:CadUiAction; label?:string; size?:number}) {
  return <button type="button" className="kd-tool" aria-pressed={a.checked} disabled={!a.enabled}
    data-command-id={a.id} aria-label={a.label} title={a.disabledReason ?? a.label}
    onClick={() => void executeCadUiAction(a)}><DocIcon id={a.id} size={size}/>{label && <span>{label}</span>}</button>;
}

const keys: Record<string,string> = { KeyS:'system.save', KeyN:'system.new', KeyO:'system.open', KeyZ:'system.undo',
  KeyY:'system.redo',KeyP:'draft.print', KeyD:'draft.copy' };

import { LabAvatar } from '../launcher/LabAvatar';
export function DocumentBar({ info,actions,menus={},children, shortcuts }: {
  info: WorkspaceProps; actions: Actions; menus?: Record<string,string[]>; children:ReactNode;
  shortcuts?: Record<string,string>;
}) {
  const local=useContext(LocalEditorContext);
  const projectTitle=useContext(LabMode)?.title;
  const drawing=info.doc.kind==='drawing'||info.doc.kind==='fragment';
  const home = useCadGoHome(), {theme} = useKompasShell();
  const [menu, open] = useState(''), [query, search] = useState('');
  const header = useRef<HTMLElement>(null), input=useRef<HTMLInputElement>(null);
  const items = Object.entries({Файл:[...files,'draft.saveAs','draft.download','draft.import','draft.dxf','draft.svg','draft.printPreview','draft.print'],Правка:[...history,'draft.edit','draft.copy','draft.delete'],...menus});
  const hits = searchCadUiActions([...actions.values()],query);
  function invoke(id:string) { search(''); open(''); run(actions,id); }
  useEffect(() => { document.documentElement.dataset.kTheme = theme; },[theme]);
  useEffect(() => {
    const close = (e:PointerEvent) => { if (!header.current?.contains(e.target as Node)) { open(''); search(''); } };
    function key(e:KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open], [role=dialog]')) return;
      if (e.altKey && e.code === 'Slash') { e.preventDefault(); input.current?.focus(); return; }
      if (e.key === 'Escape' && (menu || query)) { open(''); search(''); input.current?.blur(); return; }
      const ctrl = e.ctrlKey || e.metaKey;
      const editing = (e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable=true]');
      if (editing && e.key !== 'Escape' && !(ctrl && ['KeyS','KeyO','KeyN','KeyP'].includes(e.code))) return;
      const id = ctrl ? (e.shiftKey && e.code === 'KeyS' ? 'draft.saveAs' : e.shiftKey && e.code === 'KeyZ' ? 'system.redo' : keys[e.code]) : shortcuts?.[e.key];
      if (id && actions.has(id)) { e.preventDefault(); invoke(id); }
    }
    window.addEventListener('keydown',key);
    document.addEventListener('pointerdown',close);
    return () => { window.removeEventListener('keydown',key); document.removeEventListener('pointerdown',close); };
  });
  const portable=usePortable();
  const popup = (list:CadUiAction[]) => <div className="kd-dropdown" role="menu">
    {list.length ? list.map(a => <button key={a.id} disabled={!a.enabled} data-command-id={a.id} role="menuitem" onClick={()=>invoke(a.id)}>
      <DocIcon id={a.id}/>{a.label}</button>) : <span>Команды не найдены</span>}
  </div>;
  return <div className="cad-app kd-workspace" data-document-kind={info.doc.kind} data-shortcuts="central">
    <header className="kd-head" ref={header}>
      <div className="kd-menu">
        <button className="kd-brand" disabled={!home} aria-label={homeLabel()} onClick={home ?? undefined}><LabBrand/></button>
        {items.map(([name,ids]) => <div key={name}>
          <button aria-expanded={menu===name} onClick={() => { search(''); open(menu===name?'':name); }}>{name}</button>
          {menu===name && popup(ids.filter(id => actions.has(id)).map(id => actions.get(id)!))}
        </div>)}
        <div className="kd-search"><input type="search" ref={input} value={query} aria-label="Поиск по командам"
          placeholder="Поиск по командам (Alt+/)" title="Поиск по командам (Alt+/)" onChange={e => {open('');search(e.target.value);}}
          onKeyDown={e=>{if(e.key==='Enter' && hits[0]) { e.preventDefault(); invoke(hits[0].id); e.currentTarget.blur(); }}}/>
          {query && popup(hits)}</div>
        <button aria-label="Переключить тему" onClick={()=>kompasShell.setTheme(theme==='dark'?'light':'dark')}>
          <KIcon name={theme==='dark'?'sun':'moon'}/></button>{!(drawing&&portable)&&<LabAvatar/>}
      </div>
      <div className="kd-tabs">
        {drawing?<><button aria-label="Начальная страница" title="На главную" disabled={!home} onClick={home??undefined}><KIcon name="home" size={16}/></button><Tool action={actions.get('system.new')!}/>
          {portable&&['system.save','system.undo','system.redo'].map(id=><span className="kd-quick" key={id}><Tool action={actions.get(id)!}/></span>)}</>:[...files,...history].map(id=><Tool key={id} action={actions.get(id)!}/>)}
        {local ? <ProjectTabs create={drawing?()=>invoke('system.new'):undefined}/>:<div className="kd-title" data-document-dirty={info.dirty}><KIcon name={info.doc.kind==='text'?'textT':'linkdraw'}/>
          <strong>{projectTitle ?? info.doc.title}{info.dirty?' *':''}</strong><span>{documentNames[info.doc.kind]}</span></div>}
        {(info.doc.kind==='drawing'||info.doc.kind==='fragment') && <PartEditorSelect kind={info.doc.kind}/>}
        {drawing&&portable&&<LabAvatar/>}
        <span className="kd-message" role="status">{info.notice}</span>
      </div>
    </header>
    {children}
  </div>;
}
