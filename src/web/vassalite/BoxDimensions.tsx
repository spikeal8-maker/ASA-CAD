import { useState } from 'react';
import { createPortal } from 'react-dom';
import { commitPartEdit } from '../../application/CommitSourceObjects';
import { OperationParameters } from '../OperationParameters';
import { createCadUiActions } from '../CadUiAction';
import type { ShapeProps } from './ShapePanel';
import { boxControls } from './boxControls';

export function BoxDimensions(props: ShapeProps & {sketchOnly?:boolean}) {
  const [editing, edit] = useState<string | null>(null);
  const [height,changeHeight]=useState(false);
  const [error,warn]=useState('');
  const controls = boxControls(props.doc);
  if (!props.busy && (!props.model || props.app.getState().recompute.status !== 'clean')) {
    return <p>Откройте эскиз в Компасе или Fusion для изменения этой детали.</p>;
  }
  const fields = controls ? [{field:controls.x,label:'Ширина X'}, {field:controls.y,label:'Длина Y'}]
    : props.doc.dimensions.filter(d=>d.driving).map(field=>{
      const sketch = props.doc.sketches.findIndex(s=>s.dimensionIds.includes(field.id));
      const name = field.type === 'diameter' ? 'Диаметр' : field.type==='radius'?'Радиус':
        field.type==='angular'?'Угол':field.type==='horizontal'?'Горизонтальный':field.type==='vertical'?'Вертикальный':field.name === 'width' ? 'Ширина' :
        field.name === 'height' ? 'Длина' : field.name || 'Размер';
      return { field, label: 'Э' + (sketch + 1) + ' · ' + name };
    });
  if (!fields.length) return <p>Операций в детали · {props.doc.features.length}</p>;

  return <section className="a3-sizes" aria-label="Управляющие размеры">
    {fields.map(({field, label}) => {
      const axis = field.id;
      const unit=field.type==='angular'?'°':' мм';
      const id = 'part.dimension.setValue';
      const [action] = createCadUiActions([
        { id, labelRu: label, status: 'implemented', milestone: 'D1', backendCommand: id },
      ], { [id]: { enabled: !props.busy && props.app.getCommandAvailability(id).enabled, execute: () => edit(axis) } });
      if (axis !== editing) return <button key={axis} data-dimension-id={field.id} data-command-id={id}
        disabled={!action.enabled || !!editing} onClick={() => action.execute()}>
        <span>{label}</span> <b>{field.value}{unit}</b></button>;
      return <form key={field.id + '-' + field.value} onSubmit={event => {
        event.preventDefault();
        const value = Number(new FormData(event.currentTarget).get('value'));
        if (value === field.value) { edit(null); return; }
        void props.run(async () => {
          props.clearSelection();
          warn('');
          try{
            const applied=await commitPartEdit(props.app,props.doc,{id,payload:{dimensionId:field.id,value}});
            if(!applied)throw Error('Деталь изменилась. Выберите размер заново.');
            edit(null);
            props.setNotice('Размер изменён');
          }catch(e){warn(e instanceof Error?e.message:'Не удалось изменить размер');}
        });
      }} onKeyDown={event => { if (!props.busy && event.key === 'Escape') edit(null); }}>
        <label>{label}<input type="number" autoFocus aria-label={label} name="value" defaultValue={field.value}
          required min="0.01" max={field.type==='angular'?179.99999:100000} step="any" disabled={props.busy} />{unit}</label>
        {error&&<p role="alert">{error}</p>}
        <div><button type="button" disabled={props.busy} onClick={() => {warn('');edit(null);}}>Отмена</button>
          <button type="submit" disabled={props.busy}>Применить</button></div>
      </form>;
    })}
    {controls&&!props.sketchOnly&&<button disabled={props.busy||!!editing} onClick={()=>changeHeight(true)}>
      <span>Высота Z</span> <b>{controls.distance} мм</b></button>}
    {height&&controls&&createPortal(<OperationParameters app={props.app} part={props.doc}
      feature={props.doc.features[0]} close={()=>changeHeight(false)}/>,document.body)}
  </section>;
}
