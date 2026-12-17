import React from 'react';
import type { CadDimension, CadSketchEntity } from '../../contracts/document';
import type { CadDimensionId } from '../../contracts/ids';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';
import { sketchEntityAnchor } from './sketchPresentation';
import { sketchLocalPerPixel } from './sketchVisualGeometry';
import { sketchLineDimensionLayout } from './sketchDimensionLayout';
import type { CameraAffine } from './SketchScreenGeometry';
import { inverseMatrix, projectSvgPoint } from './SketchScreenGeometry';

interface Props {
  dimensions: readonly CadDimension[];
  entities: readonly CadSketchEntity[];
  displayedIds: ReadonlySet<string>;
  unitPerPixel: number;
  editable: boolean;
  onEdit: (id: CadDimensionId) => void;
  camera?: CameraAffine | null;
}

/** Render only: dimensions and solved geometry belong to the shared CAD owners.
 * A06A: with a live camera the label text is counter-transformed into readable
 * stage-local CSS and stays clickable; geometry, labels and intent are unchanged. */
export function SketchDimensionAnnotations({ dimensions, entities, displayedIds, unitPerPixel, editable, onEdit, camera = null }: Props) {
  const byId = new Map(entities.map(entity => [entity.id, entity]));
  const inv = camera ? inverseMatrix(camera) : null;
  const toScreen = (x: number, y: number) => (camera && inv ? projectSvgPoint(camera, x, y) : null);
  const px = sketchLocalPerPixel(camera, unitPerPixel);
  return <>{dimensions.map((dimension, index) => {
    if (!dimension.entityIds.every(id => displayedIds.has(id))) return null;
    const entity = byId.get(dimension.entityIds[0]);
    if (!entity) return null;
    const name = dimension.name && !['width', 'height', 'diameter'].includes(dimension.name)
      ? dimension.name : dimensionLabel(dimension.name, dimension.type);
    const prefix = dimension.type === 'diameter' ? 'Ø' : dimension.type === 'radius' ? 'R' : '';
    const unit = dimensionUnit(dimension.type);
    const description = `${name} = ${prefix}${Number(dimension.value.toFixed(3))}${unit === '°' ? '' : ' '}${unit}`;
    const textProps: React.SVGProps<SVGTextElement> = {
      className: 'cad-sketch-dimension-text', textAnchor: 'middle', fill: '#1d2326',
      fontFamily: 'Arial, "Segoe UI", sans-serif', fontWeight: 400,
      'aria-label': description, stroke: '#fff', strokeWidth: 4 * px, paintOrder: 'stroke', strokeLinejoin: 'round',
      style: { pointerEvents: editable ? 'all' : 'none', cursor: editable ? 'pointer' : 'default' },
      onPointerDown: event => event.stopPropagation(),
      onDoubleClick: event => { event.preventDefault(); event.stopPropagation(); onEdit(dimension.id); },
    };
    const title = <title>{`${description} — двойной щелчок для изменения`}</title>;
    const label = (at: { x: number; y: number } | null, cam: (p: { x: number; y: number }) => React.SVGProps<SVGTextElement>,
      legacy: React.SVGProps<SVGTextElement>, content: React.ReactNode) => at
      ? <g transform={inv as string}><text {...textProps} {...cam(at)}>{title}{content}</text></g>
      : <text {...textProps} {...legacy}>{title}{content}</text>;
    const unitGap = camera && inv ? 2 : 2 * px;
    const unitSpan = unit === '°' ? null : <tspan className="cad-sketch-dimension-unit" dx={unitGap} fontSize=".74em" fill="#4c5960">{unit}</tspan>;
    const line = sketchLineDimensionLayout(dimension, entity, px);
    if (line) {
      const at = toScreen(line.label.point[0], line.label.point[1]);
      return <g key={dimension.id} className="cad-sketch-dimension" data-sketch-dimension-id={dimension.id}
        data-dimension-value={dimension.value} data-dimension-unit={unit}
        data-dimension-presentation={line.kind} data-dimension-placement="automatic" data-dimension-arrows-outside={line.arrowsOutside}>
        {line.extensionLines.map((extension, i) => <line key={i} className="cad-sketch-dimension-extension"
          data-dimension-extension={i} x1={extension.from[0]} y1={extension.from[1]}
          x2={extension.to[0]} y2={extension.to[1]} stroke="#556168" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <line className="cad-sketch-dimension-line" data-dimension-line="true"
          x1={line.dimensionLine.from[0]} y1={line.dimensionLine.from[1]}
          x2={line.dimensionLine.to[0]} y2={line.dimensionLine.to[1]}
          stroke="#1d2326" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
        {line.arrowHeads.map((points, i) => <polygon key={i} className="cad-sketch-dimension-arrow" data-dimension-arrow={i}
          points={points.map(point => point.join(',')).join(' ')} fill="#1d2326" />)}
        {label(at, p => ({ fontSize: 14, transform: `translate(${p.x} ${p.y}) rotate(${line.label.angle})`, strokeWidth: 4 }),
          { fontSize: 14 * px, transform: `translate(${line.label.point.join(' ')}) rotate(${line.label.angle})` },
          <>{dimension.value.toFixed(2)}{unitSpan}</>)}
      </g>;
    }
    if (dimension.type === 'diameter' && entity.type === 'circle') {
      const [x, centerY] = entity.data.center, y = -centerY, radius = entity.data.diameter / 2;
      const left = x - radius, right = x + radius, arrow = Math.min(9 * px, radius / 2), half = 2.5 * px;
      const labelY = y - 9 * px, at = toScreen(x, labelY);
      return <g key={dimension.id} className="cad-sketch-dimension" data-sketch-dimension-id={dimension.id}
        data-dimension-value={dimension.value} data-dimension-unit={unit} data-dimension-presentation="diameter">
        <line className="cad-sketch-dimension-line" data-dimension-line="true" x1={left} y1={y} x2={right} y2={y}
          stroke="#1d2326" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
        <path className="cad-sketch-dimension-arrow" data-dimension-arrow="0"
          d={`M ${left} ${y} L ${left + arrow} ${y - half} L ${left + arrow} ${y + half} Z M ${right} ${y} L ${right - arrow} ${y - half} L ${right - arrow} ${y + half} Z`}
          fill="#1d2326" />
        {label(at, p => ({ x: p.x, y: p.y, fontSize: 14, strokeWidth: 4 }), { x, y: labelY, fontSize: 14 * px },
          <>Ø{dimension.value.toFixed(2)}{unitSpan}</>)}
      </g>;
    }
    // Radial/angular placement and unsupported endpoint semantics retain the
    // existing descriptive label; no unverified arc or witness geometry is invented.
    const anchor = sketchEntityAnchor(entity), y = -anchor[1] - px * (20 + (index % 3) * 18), at = toScreen(anchor[0], y);
    return <g key={dimension.id} className="cad-sketch-dimension" data-sketch-dimension-id={dimension.id}
      data-dimension-value={dimension.value} data-dimension-unit={unit} data-dimension-presentation="text-fallback">
      <line className="cad-sketch-dimension-leader" x1={anchor[0]} y1={-anchor[1]} x2={anchor[0]} y2={y + 4 * px}
        stroke="#7a8a93" strokeWidth="1" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
      {label(at, p => ({ x: p.x, y: p.y, fontSize: 12.5, strokeWidth: 3.5 }), { x: anchor[0], y, fontSize: 12.5 * px, strokeWidth: 3 * px }, description)}
    </g>;
  })}</>;
}
