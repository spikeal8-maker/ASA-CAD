import type { ParameterPanelProps } from './ParameterPanelTypes';
import { KompasParameterFrame } from './kompas/KompasParameterFrame';
import './fullFillet.css';

const title = 'Полное скругление';
const hint = 'Выберите торец и две противоположные грани.';
type Panel = { panel: ParameterPanelProps };

export function FilletKind({panel}:Panel) {
  const f = panel.fullFillet;
  return <div className="cad-fillet-kind" role="group" aria-label="Тип скругления">
    <button type="button" disabled={f.busy} aria-pressed={!f.active}
      onClick={() => { if (f.active) f.standard(); }}>По ребру</button>
    <button type="button" disabled={f.busy} aria-pressed={f.active}
      onClick={() => { if (!f.active) f.begin(); }}>{title}</button>
  </div>;
}

export function FullFilletFields({panel, desktop=false}: Panel & {desktop?:boolean}) {
  const f = panel.fullFillet;
  return <div className="cad-full-fillet">
    <div className="cad-fillet-picks">
      <span>Грани</span>
      {Array.from({length:3},(_,i) => {
        const face = f.faces[i];
        return face ? <button key={i} type="button" disabled={f.busy} aria-label={`Убрать грань ${i+1}`}
          onClick={() => f.pick(face)}>{i+1} ×</button> : <span key={i}>{i+1}</span>;
      })}
    </div>
    {!desktop && <p className={f.error ? 'live-param-error' : 'live-param-note'} role={f.error ? 'alert' : 'status'}>
      {f.error || (f.valid ? 'Радиус равен половине толщины' : hint)}
    </p>}
  </div>;
}

export function KompasFullFillet({panel, compact = false}:Panel & {compact?:boolean}) {
  const f = panel.fullFillet;
  if (compact) return <section className="live-parameters" role="dialog" aria-label={title} data-command-title={title}>
    <div className="live-param-body"><FullFilletFields panel={panel}/></div>
    <footer>
      <button type="button" className="live-commit" data-param-commit="" disabled={!f.valid} onClick={f.commit}>Скруглить</button>
      <button type="button" disabled={f.busy} onClick={panel.onCancel}>Отмена</button>
    </footer>
  </section>;
  return <KompasParameterFrame title={title} icon="fullfillet" canCommit={f.valid} onCommit={f.commit}
    onCancel={panel.onCancel} message={f.error || (f.valid ? 'Радиус равен половине толщины' : hint)} error={!!f.error}>
    <FullFilletFields panel={panel} desktop/>
  </KompasParameterFrame>;
}
