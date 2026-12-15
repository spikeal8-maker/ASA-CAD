import { useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadPartDocument } from '../../contracts/document';
import type { CadCommandMap } from '../../contracts/commands';
import type { CadRenderModel } from '../../contracts/render';
import { createCadUiActions } from '../CadUiAction';

export interface ShapeProps {
  doc: CadPartDocument;
  app: CadApplication;
  model: CadRenderModel | null;
  busy: boolean;
  run(operation: () => Promise<void>): Promise<void>;
  clearSelection(): void;
  setNotice(message: string): void;
}

const initial: CadCommandMap['feature.box'] = { sizeX: 60, sizeY: 40, sizeZ: 10 };
const axes = [['sizeX', 'Ширина X'], ['sizeY', 'Длина Y'], ['sizeZ', 'Высота Z']] as const;

export function ShapePanel(props: ShapeProps) {
  const { doc, app, model, busy } = props;
  const [adding, setAdding] = useState(false);
  const availability = app.getCommandAvailability('feature.box');
  const [box] = createCadUiActions([
    { id: 'feature.box', labelRu: 'Брусок', milestone: 'D1', status: 'implemented', backendCommand: 'feature.box' },
  ], { 'feature.box': { enabled: !busy && availability.enabled, execute: () => setAdding(true) } });

  async function insert(data: FormData) {
    const payload = { sizeX: Number(data.get('sizeX')), sizeY: Number(data.get('sizeY')), sizeZ: Number(data.get('sizeZ')) };
    props.clearSelection();
    const result = await app.execute({ id: 'feature.box', payload });
    if (!result.ok) { props.setNotice(result.error?.message ?? 'Не удалось создать брусок'); return; }
    setAdding(false);
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    props.setNotice(rebuilt.ok ? 'Брусок добавлен' : rebuilt.error?.message ?? 'Не удалось построить тело');
  }

  const bounds = model?.bounds;
  return <aside aria-label="Фигуры">
    {availability.enabled ? <>
      <h2>Простые фигуры</h2>
      <button className="a3-tile" disabled={!box.enabled} data-command-id={box.id} aria-pressed={adding}
        onClick={() => box.execute()}>
        <svg viewBox="0 0 100 76" aria-hidden="true">
          <path fill="#ed493e" d="M8 28 54 48v23L8 50Z"/>
          <path fill="#b73331" d="m54 48 38-20v22L54 71Z"/>
          <path fill="#ff7968" d="M8 28 46 8l46 20-38 20Z"/>
        </svg>
        <strong>{box.label}</strong>
      </button>
      {adding ? <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void props.run(() => insert(data));
      }} onKeyDown={event => { if (!busy && event.key === 'Escape') setAdding(false); }}>
        {axes.map(([key, label]) => <label key={key}>{label}
          <input type="number" aria-label={label} name={key} required min="0.01" max="100000" step="any"
            defaultValue={initial[key]} disabled={busy} /> мм</label>)}
        <div><button type="button" disabled={busy} onClick={() => setAdding(false)}>Отмена</button>
          <button type="submit" disabled={busy}>Добавить</button></div>
      </form> : <p>Выберите брусок и задайте размеры в миллиметрах.</p>}
    </> : <>
      <h2>Деталь</h2>
      {bounds && <div className="a3-measure">{[bounds.maxX - bounds.minX, bounds.maxY - bounds.minY,
        bounds.maxZ - bounds.minZ].map(n => +n.toFixed(3)).join(' × ')} мм</div>}
      <p>Эскизов {doc.sketches.length} · Тел {doc.bodies.length}</p>
      <p>Для работы с эскизом и операциями выберите Компас или Fusion в верхней панели.</p>
    </>}
  </aside>;
}
