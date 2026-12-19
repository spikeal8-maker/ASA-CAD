import { useState } from 'react';
import { createCadUiActions } from '../CadUiAction';
import type { ShapeProps } from './ShapePanel';
import { boxControls } from './boxControls';

export function BoxDimensions(props: ShapeProps) {
  const [editing, edit] = useState<string | null>(null);
  const controls = boxControls(props.doc);
  if (!props.model || props.app.getState().recompute.status !== 'clean') {
    return <p>Откройте эскиз в Компасе или Fusion для изменения этой детали.</p>;
  }
  const fields = controls ? [{field:controls.x,label:'Ширина X'}, {field:controls.y,label:'Длина Y'}]
    : props.doc.dimensions.filter(d=>d.driving && (d.type==='linear' || d.type==='diameter')).map(field=>{
      const sketch = props.doc.sketches.findIndex(s=>s.dimensionIds.includes(field.id));
      const name = field.type === 'diameter' ? 'Диаметр' : field.name === 'width' ? 'Ширина' :
        field.name === 'height' ? 'Длина' : field.name || 'Размер';
      return { field, label: 'Э' + (sketch + 1) + ' · ' + name };
    });
  if (!fields.length) return <p>Операций в детали · {props.doc.features.length}</p>;

  return <section className="a3-sizes" aria-label="Управляющие размеры">
    {fields.map(({field, label}) => {
      const axis = field.id;
      const id = 'part.dimension.setValue';
      const [action] = createCadUiActions([
        { id, labelRu: label, status: 'implemented', milestone: 'D1', backendCommand: id },
      ], { [id]: { enabled: !props.busy && props.app.getCommandAvailability(id).enabled, execute: () => edit(axis) } });
      if (axis !== editing) return <button key={axis} data-dimension-id={field.id} data-command-id={id}
        disabled={!action.enabled || !!editing} onClick={() => action.execute()}>
        <span>{label}</span> <b>{field.value} мм</b></button>;
      return <form key={field.id + '-' + field.value} onSubmit={event => {
        event.preventDefault();
        const value = Number(new FormData(event.currentTarget).get('value'));
        if (value === field.value) { edit(null); return; }
        void props.run(async () => {
          props.clearSelection();
          const result = await props.app.execute({ id, payload: { dimensionId: field.id, value } });
          if (!result.ok) { props.setNotice(result.error?.message ?? 'Не удалось изменить размер'); return; }
          edit(null);
          const part = props.app.getDocument();
          const rebuild = await props.app.execute({ id: 'document.rebuild', payload: {} });
          if (!rebuild.ok && part === props.app.getDocument() && part.kind === 'part' &&
            part.dimensions.find(d=>d.id === field.id)?.value === value) await props.app.discardLastChange?.();
          props.setNotice(rebuild.ok ? 'Размер изменён' : rebuild.error?.message ?? 'Не удалось перестроить деталь');
        });
      }} onKeyDown={event => { if (!props.busy && event.key === 'Escape') edit(null); }}>
        <label>{label}<input type="number" autoFocus aria-label={label} name="value" defaultValue={field.value}
          required min="0.01" max="100000" step="any" disabled={props.busy} /> мм</label>
        <div><button type="button" disabled={props.busy} onClick={() => edit(null)}>Отмена</button>
          <button type="submit" disabled={props.busy}>Применить</button></div>
      </form>;
    })}
    {controls && <span>Высота Z <b>{controls.distance} мм</b></span>}
  </section>;
}
