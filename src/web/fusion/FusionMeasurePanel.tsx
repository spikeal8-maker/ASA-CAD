import React, { useSyncExternalStore } from 'react';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import {
  fusionMeasurePanel, useFusionMeasureHost, type FusionMeasureHostSnapshot,
} from './FusionMeasureState';
import {
  ModelSummaryView, SketchMeasurementsView,
} from './FusionMeasureView';
import { FusionMeasureEdgeAreaView } from './FusionMeasureEdgeAreaView';
import { useFusionMeasureDialogState } from './FusionMeasureData';
import { closeFusionMeasurePanel } from './FusionMeasurePanelActions';
import { LiveIcon } from './LiveIcon';
import './FusionMeasurePanel.css';

export interface FusionMeasurePanelProps {
  document: Readonly<CadPartDocument> | null;
  activeSketch: Readonly<CadSketch> | null;
  selectedSketchEntityId: string | null;
  workspace: string;
}

export function FusionMeasurePanel(props: FusionMeasurePanelProps) {
  const open = useSyncExternalStore(fusionMeasurePanel.subscribe, fusionMeasurePanel.isOpen, fusionMeasurePanel.isOpen);
  const host = useFusionMeasureHost();
  if (!open) return null;
  const showSketch = props.workspace === 'sketch';
  const key = [
    host?.registrationId ?? 0,
    host?.documentEpoch ?? 0,
    props.document?.documentId ?? '',
    showSketch ? `sketch:${props.activeSketch?.id ?? ''}` : 'solid',
  ].join(':');
  return <MeasureDialog key={key} {...props} host={host} showSketch={showSketch} />;
}

function MeasureDialog(props: FusionMeasurePanelProps & {
  host: FusionMeasureHostSnapshot | null;
  showSketch: boolean;
}) {
  const { showSketch, host } = props;
  const data = useFusionMeasureDialogState(props, host, showSketch);
  const edgeArea = data.edgeAreaMode !== 'none';
  return (
    <aside className="live-measure-panel" role="dialog" aria-label="Измерить"
      data-testid="fusion-measure-panel" data-measure-workspace={showSketch ? 'sketch' : 'solid'}
      data-measure-mode={data.edgeAreaMode} data-measure-status={data.modelStatus}>
      <header>
        <LiveIcon id="MeasureCommand" size={27} />
        <div><strong>Измерить</strong><small>{data.subtitle}</small></div>
        <button type="button" className="live-measure-close" aria-label="Закрыть измерения"
          title="Закрыть измерения" onClick={() => closeFusionMeasurePanel()}>×</button>
      </header>
      <div className="live-measure-body">
        {edgeArea ? (
          <FusionMeasureEdgeAreaView />
        ) : showSketch ? (
          data.sketchState.status === 'loading' ? (
            <div className="live-measure-state" role="status">Измерение эскиза…</div>
          ) : data.sketchState.status === 'empty' ? (
            <div className="live-measure-state" role="status" data-measure-empty="true">{data.sketchState.reason}</div>
          ) : data.sketchState.status === 'error' ? (
            <div className="live-measure-state is-error" role="alert">{data.sketchState.message}</div>
          ) : data.sketchResult && (
            <SketchMeasurementsView result={data.sketchResult} sketch={data.activeSketch} activePicks={data.activePicks} />
          )
        ) : (
          data.modelState.status === 'loading' ? (
            <div className="live-measure-state" role="status">Измерение модели…</div>
          ) : data.modelState.status === 'empty' ? (
            <div className="live-measure-state" role="status" data-measure-empty="true">{data.modelState.reason}</div>
          ) : data.modelState.status === 'error' ? (
            <div className="live-measure-state is-error" role="alert">{data.modelState.message}</div>
          ) : (
            <ModelSummaryView result={data.modelState.result} part={props.document} />
          )
        )}
      </div>
      <footer>
        <small>{showSketch ? 'Геометрия документа' : 'B-Rep OpenCascade'}</small>
        <button type="button" className="live-measure-done" onClick={() => closeFusionMeasurePanel()}>Закрыть</button>
      </footer>
    </aside>
  );
}
