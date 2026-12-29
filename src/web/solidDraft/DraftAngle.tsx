import React, { useEffect, useState, useSyncExternalStore } from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { PartModelStageProps } from '../PartModelStage';
import { getFusionBoxStateFor, subscribeFusionBox } from '../fusion/FusionBoxSession';
import { getFusionRevolveStateFor, subscribeFusionRevolve } from '../fusion/FusionRevolveSession';
import { closeDraft, commitDraft, updateDraft, useDraftActive, type DraftSettings } from './useDraftAngle';
import './DraftAngle.css';

export function useDraftScene(part: CadPartDocument | null, modelContent: React.ReactNode, blocked: boolean) {
  const settings = useDraftActive(part);
  const box = useSyncExternalStore(subscribeFusionBox, () => getFusionBoxStateFor(part).open, () => false);
  const revolve = useSyncExternalStore(subscribeFusionRevolve, () => getFusionRevolveStateFor(part).open, () => false);
  const hidden = blocked || box || revolve;
  useEffect(() => { if (hidden) closeDraft(part); }, [part, hidden]);
  if (hidden || !part || !settings || !React.isValidElement<PartModelStageProps>(modelContent)) {
    return { modelContent, panel: null };
  }
  const { picking, plane, target, fixed } = settings;
  const baseline=plane==='edge'&&picking==='fixed';
  const stage = React.cloneElement(modelContent, {
    selectionMode: baseline?'edge':'face',
    selectedPick: baseline&&fixed?fixed:target,
    fixedPick: baseline&&fixed?target:fixed,
    onPick(pick) {
      if (pick.kind !== (baseline?'edge':'face') || !pick.sourceFeatureId || settings.busy) return;
      if (picking === 'fixed') updateDraft(part, { fixed: pick, picking: !target ? 'target' : 'fixed' });
      else updateDraft(part, { target: pick, picking: (plane === 'face'||plane==='edge') && !fixed ? 'fixed' : 'target' });
    },
  });
  return { modelContent: stage, panel: <DraftPanel part={part} settings={settings} /> };
}

function DraftPanel({ part, settings: s }: { part: CadPartDocument; settings: DraftSettings }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!s.busy) closeDraft(part);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [part, s.busy]);
  const update = (fields: Partial<DraftSettings>) => updateDraft(part, fields);
  const angle = Number(s.angle);
  const valid = Number.isFinite(angle) && Math.abs(angle) >= 0.01 && Math.abs(angle) <= 89.99;
  const edge=s.plane==='edge',pickBase=edge||s.plane==='face';
  const ready = valid && s.target && (!pickBase || s.fixed) && !s.busy;
  const submit = () => { if (ready) void commitDraft(part); };
  const pick = (slot: DraftSettings['picking'], name: string) => (
    <button type="button" aria-label={name} data-draft-pick={slot} data-selected={!!s[slot]}
      aria-pressed={s.picking === slot} disabled={s.busy} onClick={() => update({ picking: slot })}>
      {name}{s[slot] && ' ✓'}
    </button>
  );
  return <section className="live-parameters live-shell-parameters draft-angle" role="dialog" aria-label="Уклон"
    data-command="part.draft">
    <header>
      <button type="button" aria-label={collapsed ? 'Развернуть параметры' : 'Свернуть параметры'}
        aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? '+' : '−'}</button>
      <strong>{edge?'Уклон от базовой линии':'Уклон'}</strong>
      <button type="button" aria-label="Отменить команду" disabled={s.busy} onClick={() => closeDraft(part)}>×</button>
    </header>
    {!collapsed && <>
      <div className="live-param-body">
        <label className="live-param-row"><span>Плоскость</span>
          <select aria-label="Опорная плоскость" value={s.plane} disabled={s.busy} onChange={e => {
            const plane = e.target.value as DraftSettings['plane'];
            update({ plane, fixed: null, picking: plane === 'face'||plane==='edge'&&s.target ? 'fixed' : 'target' });
          }}>
            <option>XY</option><option>XZ</option><option>YZ</option>
            <option value="face">По грани</option>
            <option value="edge">По ребру</option>
          </select>
        </label>
        <div className="draft-picks">
          {pick('target', 'Грань уклона')}
          {pickBase && pick('fixed', edge?'Базовое ребро':'Опорная грань')}
        </div>
        <div className="live-param-row"><span>Угол, °</span>
          <div>
            <input type="number" step="any" min={-89.99} max={89.99} aria-label="Угол уклона"
              value={s.angle} aria-invalid={!valid} disabled={s.busy} onChange={e => update({ angle: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); } }} />
            <button type="button" title="Обратное направление" aria-label="Обратное направление"
              aria-pressed={angle < 0} disabled={!valid || s.busy} onClick={() => update({ angle: String(-angle) })}>±</button>
          </div>
        </div>
        {s.error || !valid ? <p role="alert" className="live-param-error">{s.error ?? 'Модуль угла от 0,01° до 89,99°'}</p>
          : <p className="live-param-note" aria-live="polite">{!ready
            ? edge?s.picking==='fixed'?'Укажите прямое ребро на выбранной грани':'Укажите плоскую грань для наклона':
              s.picking === 'fixed' ? 'Выберите неподвижную плоскую грань' : 'Выберите боковую грань, перпендикулярную плоскости'
            : edge?'Базовое ребро останется на месте':'Опорное сечение останется на месте'}</p>}
      </div>
      <footer>
        <button type="button" className="live-commit" disabled={!ready} onClick={submit}>{s.busy ? 'Расчёт…' : 'ОК'}</button>
        <button type="button" disabled={s.busy} onClick={() => closeDraft(part)}>Отмена</button>
      </footer>
    </>}
  </section>;
}
