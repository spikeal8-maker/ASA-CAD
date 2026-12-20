import React from 'react';
import type { CadDocument, CadSketch } from '../../contracts/document';
import { FusionOffsetPanel } from '../fusion/FusionOffsetPanel';
import { FusionSketchFilletPanel } from '../fusion/FusionSketchFilletPanel';
import { activeFusionTrimExtendState, closeFusionTrimExtend, subscribeFusionTrimExtend } from '../fusion/FusionTrimExtend';
import './kompas-sketch-tools.css';

// Selection and preview layers are shared by both presentations via
// SketchDirectToolLayers. These are the corresponding in-canvas controls.
export function KompasSketchTools({ doc, sketch, selected, command }: {
  doc: Readonly<CadDocument>; sketch: Readonly<CadSketch>; selected: string | null; command: string | null;
}) {
  const state = React.useSyncExternalStore(subscribeFusionTrimExtend, activeFusionTrimExtendState);
  if (doc.kind !== 'part') return null;
  const props = { document: doc, activeSketch: sketch, activeCommand: command };
  return <div className="k-sketch-tools">
    <FusionOffsetPanel {...props} selectedSketchEntityId={selected}/>
    <FusionSketchFilletPanel {...props}/>
    {state?.tool && state.sketchId === sketch.id && !command &&
      <button type="button" className="k-finish-trim" disabled={state.busy} onClick={() => closeFusionTrimExtend(doc)}>
        {state.tool === 'trim' ? 'Завершить усечение' : 'Завершить удлинение'}
      </button>}
  </div>;
}
