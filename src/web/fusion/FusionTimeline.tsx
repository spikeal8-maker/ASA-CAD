import React from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import {useFeatureEditor} from '../useFeatureEditor';
import './history-edit.css';
import { LiveIcon } from './LiveIcon';
import { featureIconId } from './liveActions';

import {HistoryPlayback} from './HistoryPlayback';

export function FusionTimeline(props: {
  part: Readonly<CadPartDocument> | null;
  blocked?:boolean;
  onEditSketch(id: CadSketchId): void;
}) {
  const { part, onEditSketch } = props;
  const editor = useFeatureEditor();
  const [selected, setSelected] = React.useState<string>();
  const pointer = React.useRef('');
  return (
    <div className="live-timeline" aria-label="История построения">
      <HistoryPlayback part={part} blocked={props.blocked||!!editor.editingId}/>
      {part?.sketches.map((sketch) => (
        <button
          key={sketch.id}
          type="button"
          className="live-timeline-sketch"
          data-timeline-sketch={sketch.id}
          title={'Редактировать ' + sketch.name}
          aria-label={'Редактировать ' + sketch.name}
          onClick={() => onEditSketch(sketch.id)}
        >
          <LiveIcon id="SketchCreate" size={22} />
        </button>
      ))}
      {part?.features.map(feature => {
        const source = feature.type === 'objects';
        const icon = <LiveIcon id={source?'PrimitiveBox':featureIconId(feature.type)} size={23} />;
        const attributes = {className:'live-timeline-feature', 'data-timeline-feature':feature.id};
        if (source) return <button type="button" key={feature.id} {...attributes} data-edit-objects=""
          aria-label="Изменить исходные фигуры" title="Размеры и положение исходных фигур"
          disabled={!editor.canEdit(feature)} data-editing={editor.editingId === feature.id}
          onClick={()=>editor.edit(feature)}>{icon}<span>Фигуры</span></button>;
        if (!editor.canEdit(feature)) return (
          <span key={feature.id} {...attributes} title={feature.name}
            data-editing={editor.editingId === feature.id}>{icon}</span>
        );
        return <button key={feature.id} type="button" {...attributes}
          aria-label={'Изменить операцию ' + feature.name}
          title={feature.name + ' · Двойной щелчок для редактирования'}
          aria-pressed={selected === feature.id}
          onPointerDown={e=>{pointer.current=e.pointerType;}}
          onClick={e=>{
            setSelected(feature.id);
            if (!e.detail || pointer.current==='touch' || pointer.current==='pen') editor.edit(feature);
          }}
          onDoubleClick={()=>editor.edit(feature)}>{icon}</button>;
      })}
      <b className="live-timeline-cursor" aria-hidden="true" />
    </div>
  );
}
