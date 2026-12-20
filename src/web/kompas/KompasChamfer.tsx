import {useSyncExternalStore} from 'react';
import type {ParameterPanelProps} from '../ParameterPanel';
import {fusionChamferStore,commitFusionChamfer} from '../fusion/FusionChamferState';
import {NumberField} from './KompasSketchToolPanel';
import {KompasParameterFrame} from './KompasParameterFrame';

export function KompasChamfer({panel,compact=false}:{panel:ParameterPanelProps;compact?:boolean}) {
  const chamfer = useSyncExternalStore(fusionChamferStore.subscribe, fusionChamferStore.snapshot);
  const round = panel.activeCommand === 'part.fillet';
  const title = round ? 'Скругление' : 'Фаска';
  const label = round ? 'Радиус' : 'Расстояние';
  const value = round ? panel.filletRadius : chamfer.distance;
  const busy = !round && chamfer.busy;
  const issue = !(Number.isFinite(value) && value > 0)
    ? (round ? 'Радиус скругления должен быть больше 0' : 'Укажите расстояние больше нуля')
    : round ? null : chamfer.error;
  const selected = panel.selectedPick?.kind === 'edge' && !!panel.selectedPick.sourceFeatureId;
  const hint = issue ?? (!selected ? 'Укажите ребро на модели'
    : round ? 'Задайте радиус скругления' : 'Ребро выбрано. Отступы равны по обеим сторонам.');
  const valid = selected && !busy && Number.isFinite(value) && value > 0;
  const submit = () => { if (valid) void (round ? panel.onFillet() : commitFusionChamfer()); };
  const input = <NumberField label={label} value={value} disabled={busy} onEnter={submit}
    onChange={v => round ? panel.setFilletRadius(v) : fusionChamferStore.setDistance(v)}/>;
  if(compact)return <section className="live-parameters" role="dialog" aria-label={title} data-command-title={title}>
    <div className="live-param-body"><label className="live-param-row"><span>{round?'Радиус':'Фаска'}</span><div>{input}<small>мм</small></div></label>
      <p role={issue?'alert':'status'}>{hint}</p></div>
    <footer>
      <button type="button" className="live-commit" data-param-commit="" disabled={!valid} onClick={submit}>Создать объект</button>
      <button type="button" disabled={busy} onClick={panel.onCancel}>Отмена</button>
    </footer>
  </section>;
  return <KompasParameterFrame title={title} icon={round?'fillet':'chamfer3d'} canCommit={valid}
    onCommit={submit} onCancel={panel.onCancel} message={hint} error={!!issue}>
    <div className="k-pp-row">
      {!round && <span className="k-pp-label">Ребро</span>}<span>{round?(selected?'Ребро выбрано':'Выберите ребро в модели'):(selected?'Выбрано 1':'Не выбрано')}</span>
    </div>
    <div className="k-pp-row">
      <span className="k-pp-label">{label}</span><div className="k-pp-fieldwrap">{input}</div><span>мм</span>
    </div>
  </KompasParameterFrame>;
}
