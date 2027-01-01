import React, { useEffect, useRef, useState } from 'react';
import type { TreeModel } from './kompasTreeData';
import {HistoryButton} from '../history/StepManager';
import { KIcon } from './KompasIcon';
import './kompas-tree-modes.css';

const sections = {
  all: 'Все объекты', origin: 'Начало координат', sketches: 'Эскизы',
  features: 'Операции', bodies: 'Тела', parameters: 'Параметры',
};
type Section = keyof typeof sections;
type ToolProps = {
  query: string; search(q: string): void;
  filter: Section; setFilter(s: Section): void;
  structured: boolean; setStructured(value: boolean): void;
  numbered: boolean; setNumbered(value: boolean): void;
  expand(value: boolean): void;
  history?:()=>void;
};

export function useTreeTools() {
  const [query, search] = useState('');
  const [structured, setStructured] = useState(false);
  const [numbered, setNumbered] = useState(false);
  const [filter, setFilter] = useState<Section>('all');
  return { query, search, structured, setStructured, numbered, setNumbered, filter, setFilter };
}

export function TreeTools(p: ToolProps) {
  const [menu, show] = useState<'filter' | 'options' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!header.current?.getClientRects().length) return;
      if (e.ctrlKey && e.code === 'Slash') {
        e.preventDefault();
        show(null);
        input.current?.select();
      } else if (e.key === 'Escape' && (menu || e.target === input.current)) {
        e.stopPropagation();
        e.preventDefault();
        if (menu) show(null);
        else if (p.query) p.search('');
        else input.current?.blur();
      }
    }
    function close(event: PointerEvent) {
      if (!header.current?.contains(event.target as Node)) show(null);
    }
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', close, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', close, true);
    };
  }, [menu, p.query, p.search]);
  const popup = (kind: 'filter' | 'options', label: string, icon: string) =>
    <button type="button" aria-label={label} title={label} aria-expanded={menu === kind}
      data-active={kind === 'filter' && p.filter !== 'all'}
      onClick={() => show(menu === kind ? null : kind)}><KIcon name={icon} size={15} /></button>;
  return <div className="k-tree-tools" ref={header}>
    <div className="k-panel-head"><span>Дерево</span>{popup('options', 'Настройки дерева', 'gear')}</div>
    <div className="k-tree-toolbar" role="group" aria-label="Представление дерева">
      {(['История построения', 'Структурное представление'] as const).map((title, i) =>
        <button type="button" key={title} aria-label={title} title={title}
          aria-pressed={p.structured === !!i} onClick={() => { p.setStructured(!!i); show(null); }}>
          <KIcon name={i ? 'collection' : 'tree'} />
        </button>)}
      {p.history&&<HistoryButton open={p.history}/>}
      <span>{p.filter === 'all' ? p.structured ? 'Структура' : 'История построения' : sections[p.filter]}</span>
    </div>
    <div className="k-tree-search">
      {popup('filter', 'Фильтр дерева', 'filter')}
      <label><KIcon name="search" size={13} /><input ref={input} type="text" placeholder="Поиск (Ctrl+/)"
        aria-label="Поиск в дереве" aria-keyshortcuts="Control+/" value={p.query}
        onFocus={() => show(null)} onChange={e => p.search(e.target.value)} /></label>
      {(p.filter !== 'all' || p.query) && <button type="button" aria-label="Сбросить фильтр и поиск"
        onClick={() => { p.search(''); p.setFilter('all'); show(null); }}><KIcon name="cross" size={13} /></button>}
    </div>
    {menu && <div className="k-tree-options" role="group" aria-label={menu === 'options' ? 'Настройки дерева' : 'Фильтр дерева'}>
      {menu === 'filter' ? (Object.keys(sections) as Section[]).map(key =>
        <button type="button" key={key} aria-pressed={p.filter === key}
          onClick={() => { p.setFilter(key); show(null); }}>{sections[key]}</button>)
        : <>
          <button type="button" aria-pressed={p.numbered}
            onClick={() => { p.setNumbered(!p.numbered); show(null); }}>Порядковый номер</button>
          {[true, false].map(value => <button key={String(value)} type="button"
            onClick={() => { p.expand(value); show(null); }}>{value ? 'Развернуть ветви' : 'Свернуть ветви'}</button>)}
        </>}
    </div>}
  </div>;
}

type RelationsProps = { model: TreeModel; trail: string[]; direction: 'from' | 'to' };

/** Don't expand every path through a shared dependency graph on first paint. */
function LinkedObject({ model, trail, direction }: RelationsProps) {
  const [open, setOpen] = useState(false);
  const source = model.nodes.get(trail[trail.length - 1]!)!;
  const children = source[direction].filter(key => !trail.includes(key));
  if (!children.length) return <div>{source.name}</div>;
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{source.name}</summary>
    {open && children.map(key =>
      <LinkedObject key={key} model={model} trail={[...trail, key]} direction={direction} />)}
  </details>;
}

export function TreeDetails({ model, id }: { model: TreeModel; id: string }) {
  const [tab, setTab] = useState<'relations' | 'variables' | null>(null);
  const selected = model.nodes.get(id) ?? model.nodes.get('root');
  if (!selected) return null;
  const all = selected.id === 'root';
  const values = all ? [...model.nodes.values()].filter(n => n.properties.length) : [selected];
  return <div className="k-tree-lower" data-open={!!tab}>
    <div className="k-lower-tabs" role="group" aria-label="Данные объекта">
      {(['relations', 'variables'] as const).map(key =>
        <button type="button" key={key} aria-expanded={tab === key} onClick={() => setTab(tab === key ? null : key)}>
          <KIcon name={key === 'relations' ? 'tree' : 'fx'} size={15} />
          {key === 'relations' ? 'Отношения' : 'Переменные'}
        </button>)}
    </div>
    {tab && <div className="k-tree-info" data-tree-details={tab} key={selected.id + tab}>
      <strong>{selected.name}</strong>
      {tab === 'relations' ? <>
        {all && <div>Выберите объект в дереве</div>}
        {!all && (['from', 'to'] as const).map(direction =>
          <details key={direction} open>
            <summary>{direction === 'from' ? 'Исходные объекты' : 'Производные объекты'}</summary>
            {selected[direction].length ? selected[direction].map(key =>
              <LinkedObject key={key} model={model} direction={direction} trail={[selected.id, key]} />) : <div>Нет</div>}
          </details>)}
      </> : values.some(n => n.properties.length) ? values.map(n =>
        <React.Fragment key={n.id}>
          {all && n !== selected && <strong>{n.name}</strong>}
          {n.properties.map(([name, value], i) => <div className="k-tree-value" key={i}><span>{name}</span><span>{value}</span></div>)}
        </React.Fragment>) : <div>Нет переменных</div>}
    </div>}
  </div>;
}
