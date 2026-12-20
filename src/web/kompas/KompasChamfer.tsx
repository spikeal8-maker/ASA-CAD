import {useSyncExternalStore} from 'react';
import type {ParameterPanelProps} from '../ParameterPanel';
import {fusionChamferStore,commitFusionChamfer} from '../fusion/FusionChamferState';
import {NumberField} from './KompasSketchToolPanel';
import {KompasParameterFrame} from './KompasParameterFrame';

export function KompasChamfer({panel,compact=false}:{panel:ParameterPanelProps;compact?:boolean}) {
  const {distance,error,busy}=useSyncExternalStore(fusionChamferStore.subscribe,fusionChamferStore.snapshot);
  const issue=!Number.isFinite(distance)||distance<=0?'Укажите расстояние больше нуля':error;
  const selected=panel.selectedPick?.kind==='edge' && !!panel.selectedPick.sourceFeatureId;
  const hint=issue??(selected?'Ребро выбрано. Отступы равны по обеим сторонам.':'Укажите ребро на модели');
  const valid=!!selected&&!busy&&Number.isFinite(distance)&&distance>0;
  const submit=()=>{if(valid)void commitFusionChamfer();};
  const input=<NumberField label="Расстояние" value={distance} onChange={v=>fusionChamferStore.setDistance(v)}
    onEnter={submit} disabled={busy}/>;
  if(compact)return <section className="live-parameters" role="dialog" aria-label="Фаска" data-command-title="Фаска">
    <div className="live-param-body"><label className="live-param-row"><span>Фаска</span><div>{input}<small>мм</small></div></label>
      <p role={issue?'alert':'status'}>{hint}</p></div>
    <footer>
      <button type="button" className="live-commit" data-param-commit="" disabled={!valid} onClick={submit}>Создать объект</button>
      <button type="button" disabled={busy} onClick={panel.onCancel}>Отмена</button>
    </footer>
  </section>;
  return <KompasParameterFrame title="Фаска" icon="chamfer3d" canCommit={valid}
    onCommit={submit} onCancel={panel.onCancel} message={hint} error={!!issue}>
    <div className="k-pp-row">
      <span className="k-pp-label">Ребро</span><span>{selected?'Выбрано 1':'Не выбрано'}</span>
    </div>
    <div className="k-pp-row">
      <span className="k-pp-label">Расстояние</span><div className="k-pp-fieldwrap">{input}</div><span>мм</span>
    </div>
  </KompasParameterFrame>;
}
