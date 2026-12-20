import { homeLabel, LabMark } from '../launcher/LabBrand';
import React from 'react';
import { flushSync } from 'react-dom';
import { M, S } from './kompasMenuTypes';
import { KIcon } from './KompasIcon';
import type { KompasMenuLists } from './kompasMenus';
import { KOMPAS_TOOLSETS, type KompasCommand } from './kompasToolsets';
import { KOMPAS_STATUS_TEXT, anchorOf, kompasShell, useKompasShell } from './kompasShellStore';
import { useCadGoHome } from '../launcher/CadNavigation';

interface SearchHit extends KompasCommand { toolset: string }

/** Every command of every toolset once, as the reference search lists them. */
function allCommands(): SearchHit[] {
  const seen = new Set<string>();
  const out: SearchHit[] = [
    {id:'part.revolve', label:'Элемент вращения', icon:'rotate', kind:'t', toolset:'Моделирование'},
    {id:'part.cutRevolve', label:'Вырезать вращением', icon:'rotate', kind:'t', toolset:'Моделирование'},
    {id:'part.chamfer', label:'Фаска', icon:'chamfer3d', kind:'t', toolset:'Моделирование'},
    {id:'part.hole.counterbore', label:'Отверстие с цековкой', icon:'hole', kind:'t', toolset:'Моделирование'},
    {id:'part.hole.countersink', label:'Отверстие с зенковкой', icon:'hole', kind:'t', toolset:'Моделирование'},
    {id:'system.importBodies', label:'Импорт 3D · STL, OBJ, STEP', icon:'open', kind:'t', toolset:'Файл'},
    {id:'system.export', label:'Экспорт STL, OBJ, STEP', icon:'saveas', kind:'t', toolset:'Файл'},
    {id:'part.createDrawing', label:'Чертёж из детали', icon:'linkdraw', kind:'t', toolset:'Файл'},
  ];
  for (const toolset of Object.values(KOMPAS_TOOLSETS)) {
    for (const panel of toolset.panels) {
      for (const column of [...panel.cols, ...(panel.x ?? [])]) {
        for (const command of column) {
          const key = `${command.label}|${command.id ?? ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ ...command, toolset: toolset.label });
        }
      }
    }
  }
  return out;
}
const ALL_COMMANDS = allCommands();

import { LabAvatar } from '../launcher/LabAvatar';
export function focusKompasPop(level: number) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`.k-pop[data-level="${level}"] .k-mi:not([aria-disabled="true"])`)?.focus());
}

/** Main menu strip: app mark, KOMPAS menus (click opens, hover switches), title tools and command search. */
export function KompasMenuBar(props: { names: readonly string[]; lists: KompasMenuLists }) {
  const shell = useKompasShell();
  const nav = React.useRef<HTMLElement>(null);
  const names = props.names;
  const lists = props.lists;
  const goHome = useCadGoHome();
  const appMark = <LabMark/>;

  const open = React.useCallback((name: string) => {
    const button = nav.current?.querySelector(`[data-menu="${name}"]`);
    const factory = lists.menus[name];
    if (!button || !factory) return;
    kompasShell.set({ panelDrop: null });
    kompasShell.openPop(0, { items: factory(), anchor: anchorOf(button), below: true, label: name }, { menu: name, drop: null });
  }, [lists]);

  React.useEffect(() => {
    kompasShell.setMenuBar({
      step(direction) {
        const current = names.indexOf(kompasShell.get().menu ?? '');
        const next = names[(current + direction + names.length) % names.length];
        if (next) { open(next); focusKompasPop(0); }
      },
      focus(name) { nav.current?.querySelector<HTMLElement>(`[data-menu="${name}"]`)?.focus(); },
    });
    return () => kompasShell.setMenuBar(null);
  }, [names, open]);

  return (
    <header className="k-ui k-main-menu-bar">
      {goHome
        ? <button type="button" className="k-app-mark" title={homeLabel()} aria-label={homeLabel()} onClick={goHome}>
            {appMark}<span className="k-app-name">ASA Lab</span>
          </button>
        : <div className="k-app-mark" title="ASA-CAD">{appMark}</div>}
      <nav className="k-main-menu-items" ref={nav} aria-label="Главное меню">
        {names.map((name) => (
          <button
            key={name}
            type="button"
            className="k-menu-item"
            data-menu={name}
            data-k-pop-trigger=""
            aria-haspopup="menu"
            aria-expanded={shell.menu === name}
            onClick={() => (kompasShell.get().menu === name ? kompasShell.closeAll() : open(name))}
            onPointerMove={event => {
              // Scrolling a narrow strip under a stationary finger may emit a
              // compatibility mouseover on the neighbour after the tap.
              if (event.pointerType !== 'mouse' || event.buttons) return;
              const menu = kompasShell.get().menu;
              if (menu && menu !== name) open(name);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              event.stopPropagation();
              flushSync(() => open(name));
              document.querySelector<HTMLElement>('.k-pop[data-level="0"] .k-mi:not([aria-disabled="true"])')?.focus();
            }}
          >{name}</button>
        ))}
      </nav>
      <div className="k-title-tools">
        <button type="button" data-tip="Раскладка окна" aria-label="Раскладка окна" data-k-pop-trigger="" aria-haspopup="menu" aria-expanded={shell.drop==='layout'}
          onClick={e=>{
            if (shell.drop==='layout') { kompasShell.closeAll(); return; }
            kompasShell.set({panelDrop:null});
            kompasShell.openPop(0,{anchor:anchorOf(e.currentTarget),below:true,label:'Раскладка окна',items:[
              M('Панель управления',{ck:()=>kompasShell.get().panelOpen,a:()=>kompasShell.requestPanel('toggle')}),
              M('Дерево модели',{a:()=>kompasShell.requestPanel('tree')}),
              M('Параметры операции',{a:()=>kompasShell.requestPanel('params')}),
              M('Переменные',{a:()=>kompasShell.requestPanel('vars')}),
              S,M('Показать всё',{id:'view.fit'}),
            ]},{drop:'layout',menu:null});
          }}><KIcon name="layout" size={15} /></button>
        <button type="button" data-tip="Параметры" aria-label="Параметры" onClick={() => kompasShell.set({ dialog: 'settings' })}><KIcon name="gear" size={15} /></button>
      </div>
      <KompasCommandSearch /><LabAvatar/>
    </header>
  );
}

function KompasCommandSearch() {
  const [query, setQuery] = React.useState('');
  const results = React.useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase().replaceAll('ё','е');
  /* ASA-CAD commands first, then the rest of the reference toolsets. */
  const hits = q
    ? ALL_COMMANDS.filter((command) => command.label.toLowerCase().replaceAll('ё','е').includes(q))
      .map((command, index) => ({ command, rank: (kompasShell.commands.status(command.id) === 'implemented' ? 0 : 1000) + index }))
      .sort((a, b) => a.rank - b.rank).slice(0, 9).map((item) => item.command)
    : [];
  const blocked = (hit: SearchHit) => {
    const status = kompasShell.commands.status(hit.id);
    return hit.dis ?? (status==='implemented' ? kompasShell.commands.unavailable(hit.id) : KOMPAS_STATUS_TEXT[status]);
  };
  const runnable = hits.find((hit) => kompasShell.commands.status(hit.id) === 'implemented' && !blocked(hit));
  const pick = (hit: SearchHit) => {
    setQuery('');
    const reason = blocked(hit);
    if (reason) kompasShell.toast(`«${hit.label}»: ${reason}`);
    else kompasShell.run(hit.id, hit.label);
  };

  return (
    <label className="k-command-search" id="k-command-search">
      <KIcon name="search" size={13} />
      <input
        type="text"
        value={query}
        placeholder="Поиск по командам (Alt+/)"
        aria-label="Поиск по командам"
        autoComplete="off"
        onFocus={() => kompasShell.closeAll()}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.stopPropagation(); setQuery(''); event.currentTarget.blur(); }
          else if (event.key === 'Enter' && hits.length) { event.preventDefault(); event.stopPropagation(); pick(runnable ?? hits[0]!); }
          else if (event.key === 'ArrowDown' && hits.length) { event.preventDefault(); event.stopPropagation(); results.current?.querySelector('button')?.focus(); }
        }}
      />
      {q && (
        <div className="k-search-results" ref={results} role="listbox" aria-label="Найденные команды">
          {hits.length ? hits.map((hit, index) => (
            <button
              key={`${hit.label}-${index}`}
              type="button"
              role="option"
              aria-selected={false}
              data-command-id={hit.id ?? undefined}
              data-st={kompasShell.commands.status(hit.id)}
              aria-disabled={blocked(hit) ? true : undefined}
              title={blocked(hit)}
              onClick={(event) => { event.preventDefault(); pick(hit); }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setQuery(''); }
                else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  event.stopPropagation();
                  const sibling = event.key === 'ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
                  (sibling as HTMLElement | null)?.focus();
                }
              }}
            >
              <KIcon name={hit.icon} size={15} /><span>{hit.label}</span><small>{hit.toolset}</small>
            </button>
          )) : <div className="k-search-empty">Ничего не найдено</div>}
        </div>
      )}
    </label>
  );
}
