import {PaletteGlyph} from './PaletteGlyph';
import './facePalette.css';
import React, {useEffect, useState} from 'react';
import type {CadUiAction} from '../CadUiAction';
import type {CadSketchSolveSnapshot} from '../../application/SketchSolveSession';
import {run} from './liveActions';
import {registerSketchSelect, requestSketchCompute, useSketchView} from './sketchView';
import type {SketchDisplayOption} from './sketchView';

export type {SketchDisplayOption} from './sketchView';
export interface SketchPaletteProps {
  settings: Readonly<Record<SketchDisplayOption, boolean>>;
  onToggle(option: SketchDisplayOption): void;
  linkedProfile?:boolean;
  supportLabel: string;
  onLookAt(): void;
  parameters?: React.ReactNode;
  construction: CadUiAction|null;
  constructionChecked: boolean;
  finish: CadUiAction|null;
}

const options: ReadonlyArray<[SketchDisplayOption, string, string]> = [
  ['profiles', 'Профили', 'Показать профили'],
  ['points', 'Точки', 'Показать точки'],
  ['dimensions', 'Размеры', 'Показать размеры'],
  ['constraints', 'Ограничения', 'Показать ограничения'],
  ['construction', 'Вспомогательная геометрия', 'Показать вспомогательную геометрию'],
];

function solverLabel(snapshot: Readonly<CadSketchSolveSnapshot>|null, entityCount: number): string {
  if (!snapshot) return 'Нет данных';
  if (snapshot.status === 'solving') return 'Вычисление…';
  switch (snapshot.constraintState) {
    case 'under-constrained': return 'Недоопределён';
    case 'fully-constrained': return 'Полностью определён';
    case 'over-constrained': return 'Переопределён';
  }
  if (snapshot.status === 'error') return 'Ошибка решения';
  if (snapshot.status === 'solved') return 'Решён';
  return entityCount === 0 ? 'Пустой эскиз' : 'Не рассчитан';
}

function useMedia(media:string) {
  const [matches,setMatches] = useState(()=>typeof matchMedia==='function' && matchMedia(media).matches);
  useEffect(()=>{
    if(typeof matchMedia!=='function')return;
    const query=matchMedia(media);
    const sync=()=>setMatches(query.matches);
    sync();
    query.addEventListener('change',sync);
    return ()=>query.removeEventListener('change',sync);
  },[media]);
  return matches;
}

/** Native-observed layout; solver, geometry changes and finish remain product actions. */
export function SketchPalette(p: SketchPaletteProps) {
  const view = useSketchView();
  const [desktopCollapsed, setCollapsed] = useState(false);
  const [showSettings, setShowSettings] = useState<boolean|null>(null);
  const phone = useMedia('(max-width:599px) and (orientation:portrait), (max-width:899px) and (orientation:landscape)');
  const short = useMedia('(max-width:599px) and (orientation:portrait) and (max-height:740px)');
  useEffect(()=>registerSketchSelect(()=>{ if(phone) setShowSettings(false); }),[phone]);
  useEffect(()=>setShowSettings(null),[view.active?.id]);
  const collapsed = !phone && desktopCollapsed;
  const settings = showSettings ?? (!short && !(phone&&p.linkedProfile) && view.active?.projection !== 'stable-reference');
  const enteringTool = !!p.parameters;
  useEffect(()=>{ if(short && enteringTool)setShowSettings(false); },[short,enteringTool]);
  const reduced = phone && (!settings || !!p.parameters);
  const expand = () => phone ? setShowSettings(!settings) : setCollapsed(value=>!value);
  const [statusOpen, setStatusOpen] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(true);
  const solving = view.solve?.status === 'solving';
  const entityCount = view.active?.entityCount ?? 0;
  const computeEnabled = view.computeReady && !solving;
  const computeReason = solving ? 'Вычисление уже выполняется.' : entityCount === 0
    ? 'Пустой эскиз: вычислять нечего.' : !view.computeReady
      ? 'Завершите текущий ввод или перемещение, чтобы пересчитать эскиз.'
      : 'Пересчитать активный эскиз существующим решателем.';
  const diagnostic = view.solve?.diagnostics[0]?.message;
  const solveDetails = [view.solve?.degreesOfFreedom === null || view.solve?.degreesOfFreedom === undefined
    ? null : 'Степеней свободы: '+view.solve.degreesOfFreedom, diagnostic].filter(Boolean).join('. ');
  const collapseLabel = collapsed || reduced ? 'Развернуть палитру эскиза' : 'Свернуть палитру эскиза';

  function displayToggle(key: SketchDisplayOption, label: string, accessibleLabel: string) {
    return <label key={key} className="sketch-palette-native-row sketch-palette-toggle">
      <span>{label}</span><input type="checkbox" aria-label={accessibleLabel} data-sketch-option={key}
        checked={p.settings[key]} onChange={()=>p.onToggle(key)}/>
    </label>;
  }

  return <aside className={'live-sketch-palette'+(collapsed?' is-collapsed':'')+(reduced?' face-condensed':'')}
    aria-label="Палитра эскиза" data-testid="sketch-palette" data-collapsed={collapsed || reduced}>
    <header>
      <button type="button" aria-label={collapseLabel} aria-expanded={!collapsed && !reduced}
        onClick={expand}>{collapsed||reduced?'+':'−'}</button>
      <strong>{phone?'Палитра':'ПАЛИТРА ЭСКИЗА'}</strong>
      <button type="button" className="sketch-palette-dock" aria-label={collapsed?'Показать содержимое палитры':'Свернуть содержимое палитры'}
        title={collapseLabel} onClick={expand}><span aria-hidden="true">{collapsed?'‹‹':'››'}</span></button>
    </header>
    <div className="sketch-palette-content" hidden={collapsed}>
      <div className="sketch-palette-scroll">
        <section className="sketch-palette-status" data-open={statusOpen} aria-label="Состояние решения эскиза">
          <button type="button" className="sketch-palette-section-heading" aria-expanded={statusOpen}
            onClick={()=>setStatusOpen(value=>!value)} title={solveDetails || undefined}>
            <i aria-hidden="true"/><span data-testid="sketch-palette-solve-status"
              data-solve-status={view.solve?.status ?? 'unavailable'} data-constraint-state={view.solve?.constraintState ?? 'unknown'}
              data-solve-request-id={view.solve?.requestId ?? ''}>
              Статус: {solverLabel(view.solve, entityCount)}
            </span>
          </button>
          {statusOpen && <div className="sketch-palette-native-row sketch-palette-compute" title={computeReason}>
            <span>Вычислить эскиз</span><button type="button" aria-label="Вычислить эскиз" data-palette-command="sketch.compute"
              disabled={!computeEnabled} onClick={()=>requestSketchCompute()}><PaletteGlyph kind="compute"/></button>
          </div>}
        </section>
        {p.parameters}
        <section className="sketch-palette-options" aria-label="Параметры отображения эскиза">
          <button type="button" className="sketch-palette-section-heading" aria-expanded={optionsOpen}
            onClick={()=>setOptionsOpen(value=>!value)}><i aria-hidden="true"/><span>Параметры</span></button>
          {optionsOpen && <div className="sketch-palette-option-rows">
            <div className="sketch-palette-native-row sketch-palette-linetype">
              <span>Тип линии</span>
              <div className="sketch-palette-line-buttons">
                <label title={p.construction?.enabled?'Переключить тип выбранного отрезка':'Выберите отрезок эскиза'}>
                  <input type="checkbox" aria-label="Вспомогательная геометрия" checked={p.constructionChecked}
                    disabled={!p.construction?.enabled} onChange={()=>run('sketch.construction')}/>
                  <PaletteGlyph kind="construction"/>
                </label>
              </div>
            </div>
            <div className="sketch-palette-native-row sketch-palette-look-at">
              <span>Вид на эскиз</span><button type="button" aria-label="Вид на эскиз" onClick={p.onLookAt}
                disabled={!view.navigationReady} title={'Показать эскиз по нормали к опоре '+p.supportLabel}><PaletteGlyph kind="look-at"/></button>
            </div>
            {displayToggle('grid', 'Сетка эскиза', 'Сетка эскиза')}
            {displayToggle('snap', 'Привязка', 'Привязка')}
            {options.map(([key, label, accessibleLabel])=>displayToggle(key, label, accessibleLabel))}
          </div>}
        </section>
      </div>
      <footer><button type="button" data-palette-command="sketch.finish" disabled={!p.finish?.enabled}
        onClick={()=>run('sketch.finish')}>Завершить эскиз</button></footer>
    </div>
  </aside>;
}
