import React from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import {useFeatureEditor} from '../useFeatureEditor';
import './history-edit.css';
import { LiveIcon } from './LiveIcon';
import { featureIconId } from './liveActions';

const HISTORY_TITLE = 'Прокрутка истории пока не реализована';

const PLAYBACK: ReadonlyArray<{ key: string; label: string; path: string }> = [
  { key: 'start', label: 'В начало истории', path: 'M2.5 3h2v10h-2zM13 3 5 8l8 5z' },
  { key: 'back', label: 'Предыдущий элемент', path: 'M10.5 3 3.5 8l7 5z' },
  { key: 'play', label: 'Воспроизвести историю', path: 'M4.5 3 13 8l-8.5 5z' },
  { key: 'forward', label: 'Следующий элемент', path: 'M5.5 3 12.5 8l-7 5z' },
  { key: 'end', label: 'В конец истории', path: 'M3 3l8 5-8 5zM11.5 3h2v10h-2z' },
];

/**
 * Fusion parametric history bar. Playback stays explicitly disabled until
 * history rollback exists; feature/sketch tiles keep their shared selectors.
 */
export function FusionTimeline(props: {
  part: Readonly<CadPartDocument> | null;
  onEditSketch(id: CadSketchId): void;
}) {
  const { part, onEditSketch } = props;
  const editor = useFeatureEditor();
  const [selected, setSelected] = React.useState<string>();
  const pointer = React.useRef('');
  return (
    <div className="live-timeline" aria-label="История построения">
      <div
        className="live-timeline-playback"
        role="group"
        aria-label="Прокрутка истории (пока не реализована)"
      >
        {PLAYBACK.map((control) => (
          <button
            key={control.key}
            type="button"
            disabled
            data-timeline-control={control.key}
            aria-label={`${control.label} — прокрутка истории пока не реализована`}
            title={HISTORY_TITLE}
          >
            <svg className="live-timeline-icon" viewBox="0 0 16 16" width="19" height="19" aria-hidden="true" focusable="false">
              <path d={control.path} fill="currentColor" />
            </svg>
          </button>
        ))}
      </div>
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
