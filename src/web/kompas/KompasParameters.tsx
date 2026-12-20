import { KompasPressPull } from '../fusion/PressPullPanel';
import { KompasExtrusion } from './KompasExtrusion';
import type { ParameterPanelProps } from '../ParameterPanel';
import { KIcon } from './KompasIcon';
import { KompasParameterFrame as Frame, KompasParameterHead as PanelHead } from './KompasParameterFrame';
import { KompasLineParameters } from './KompasLineParameters';
import { KompasArcParameters } from './KompasArcParameters';
import { KompasCircleParameters } from './KompasCircleParameters';
import { SketchToolPanel } from './KompasSketchToolPanel';

/** Parameters panel of the KOMPAS shell for the running product command (KOMPAS markup of #170). */
export function KompasParameters(props: { panel: ParameterPanelProps | null; legacy: React.ReactNode }) {
  const p = props.panel;
  if (!p?.activeCommand) {
    return (
      <>
        <PanelHead />
        <div className="k-muted-note">Параметры появятся, когда вы запустите команду.</div>
      </>
    );
  }
  switch (p.activeCommand) {
    case 'part.offsetFace': return <KompasPressPull p={p} />;
    case 'part.extrude':
    case 'part.cutExtrude': return <KompasExtrusion p={p} />;
    case 'part.sketch.create': return <PlaceSketchPanel p={p} />;
    case 'sketch.line': return <KompasLineParameters input={p.lineInput} onCancel={p.onCancel} />;
    case 'sketch.arc': return <KompasArcParameters input={p.arcInput} onCancel={p.onCancel} />;
    case 'sketch.rectangle': return (
      <SketchToolPanel p={p} title="Прямоугольник" icon="rectangle" onCommit={p.onCreateRectangle} hint="Ширина"
        rows={[['Ширина', p.rectangleWidth, p.setRectangleWidth], ['Высота', p.rectangleHeight, p.setRectangleHeight]]} />
    );
    case 'sketch.circle': return <KompasCircleParameters input={p.circleInput} onCancel={p.onCancel} />;
    default: return (
      <div className="k-params-panel">
        <PanelHead />
        <div className="k-params-body k-legacy-params">{props.legacy}</div>
      </div>
    );
  }
}

function PlaceSketchPanel({ p }: { p: ParameterPanelProps }) {
  const face = p.requiresFaceSelection;
  const picked = face && p.selectedPick?.kind === 'face';
  const value = face ? (picked ? 'Грань выбрана' : '') : `Плоскость ${p.sketchPlane}`;
  return (
    <Frame title="Создать эскиз" icon="ts_sketch" canCommit={!face || picked} onCommit={p.onCreateSketch} onCancel={p.onCancel}
      message="Укажите плоскость или плоскую грань для размещения эскиза">
      <div className="k-pp-row k-pp-select">
        <div className="k-pp-label"><span className="k-pp-link">Опорный объект</span></div>
        <div className="k-pp-fieldwrap"><span className={`k-v${value ? '' : ' k-ph'}`}>{value || 'Укажите объект'}</span></div><span />
      </div>
      {!face && (
        <div className="k-pp-row">
          <div className="k-pp-label">Плоскость:</div>
          <div className="k-pp-iconset">
            {(['XY', 'XZ', 'YZ'] as const).map((plane) => (
              <button key={plane} type="button" aria-pressed={p.sketchPlane === plane} title={`Плоскость ${plane}`} aria-label={`Плоскость ${plane}`} onClick={() => p.setSketchPlane(plane)}>
                <KIcon name="planeTree" size={17} className={plane === 'XY' ? 'k-ic-xy' : plane === 'XZ' ? 'k-ic-zx' : 'k-ic-zy'} />
              </button>
            ))}
          </div><span />
        </div>
      )}
    </Frame>
  );
}
