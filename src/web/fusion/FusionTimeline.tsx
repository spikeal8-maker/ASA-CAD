import React from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import {useFeatureEditor} from '../useFeatureEditor';
import {HistoryButton} from '../history/StepManager';
import {constructionOrder} from '../history/constructionOrder';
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
  React.useEffect(()=>{setSelected(undefined);},[part?.documentId]);
  React.useEffect(()=>{
    if(selected&&!part?.features.some(f=>f.id===selected))setSelected(undefined);
  },[part?.features,selected]);
  const pointer = React.useRef('');
  const entries=new Map<string,React.ReactNode>();
  if(part){
    for(const sketch of part.sketches)entries.set(sketch.id,
        <button
          key={sketch.id}
          type="button"
          className="live-timeline-sketch"
          data-timeline-sketch={sketch.id}
          title={'Редактировать ' + sketch.name}
          aria-label={'Редактировать ' + sketch.name}
          onContextMenu={e=>{if(editor.history){e.preventDefault();editor.history(sketch.id);}}}
          onClick={() => onEditSketch(sketch.id)}
        >
          <LiveIcon id="SketchCreate" size={22} />
        </button>
    );
    for(const feature of part.features) {
        const source = feature.type === 'objects';
        const icon = <LiveIcon id={source?'PrimitiveBox':featureIconId(feature.type)} size={23} />;
        const attributes = {className:'live-timeline-feature', 'data-timeline-feature':feature.id,
          'data-suppressed':feature.suppressed,onContextMenu:(e:React.MouseEvent)=>{
            if(!editor.history)return;
            e.preventDefault();e.stopPropagation();setSelected(feature.id);editor.history(feature.id);
          }};
        if (source&&!feature.suppressed) entries.set(feature.id,<button type="button" key={feature.id} {...attributes} data-edit-objects=""
          aria-label="Изменить исходные фигуры" title="Размеры и положение исходных фигур"
          disabled={!editor.canEdit(feature)} data-editing={editor.editingId === feature.id}
          onClick={()=>editor.edit(feature)}>{icon}<span>Фигуры</span></button>);
        else if (!editor.canEdit(feature)&&editor.history)entries.set(feature.id,
          <button key={feature.id} type="button" {...attributes} aria-label={'Управление · '+feature.name}
            title={feature.name+(feature.suppressed?' · Отключено':'')} onClick={()=>editor.history?.(feature.id)}>{icon}</button>);
        else if (!editor.canEdit(feature)) entries.set(feature.id,
          <span key={feature.id} {...attributes} title={feature.name}
            data-editing={editor.editingId === feature.id}>{icon}</span>
        );
        else entries.set(feature.id,<button key={feature.id} type="button" {...attributes}
          aria-label={'Изменить операцию ' + feature.name}
          title={feature.name + ' · Двойной щелчок для редактирования'}
          aria-pressed={selected === feature.id}
          onPointerDown={e=>{pointer.current=e.pointerType;}}
          onClick={e=>{
            setSelected(feature.id);
            if (!e.detail || pointer.current==='touch' || pointer.current==='pen') editor.edit(feature);
          }}
          onDoubleClick={()=>editor.edit(feature)}>{icon}</button>);
    }
  }
  return (
    <div className="live-timeline" aria-label="История построения">
      <HistoryPlayback part={part} blocked={props.blocked||!!editor.editingId} edit={editor.history}/>
      {editor.history&&<HistoryButton open={()=>editor.history?.(selected)}/>}
      {part&&constructionOrder(part).map(id=>entries.get(id))}
      <b className="live-timeline-cursor" aria-hidden="true" />
    </div>
  );
}
