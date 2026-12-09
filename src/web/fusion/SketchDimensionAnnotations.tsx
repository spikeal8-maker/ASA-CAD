import React from 'react';
import type { CadDimension, CadSketchEntity } from '../../contracts/document';
import type { CadDimensionId } from '../../contracts/ids';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';
import { sketchEntityAnchor } from './sketchPresentation';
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
      textAnchor: 'middle', fill: '#000', fontFamily: 'Arial, sans-serif',
      fontSize: 16 * unitPerPixel, 'aria-label': description,
      style: { pointerEvents: editable ? 'all' : 'none', cursor: 'pointer' },
      onPointerDown: event => event.stopPropagation(),
      onDoubleClick: event => { event.preventDefault(); event.stopPropagation(); onEdit(dimension.id); },
    };
    const title = <title>{`${description} — двойной щелчок для изменения`}</title>;
    const label = (at: { x: number; y: number } | null, cam: (p: { x: number; y: number }) => React.SVGProps<SVGTextElement>,
      legacy: React.SVGProps<SVGTextElement>, content: string) => at
      ? <g transform={inv as string}><text {...textProps} {...cam(at)}>{title}{content}</text></g>
      : <text {...textProps} {...legacy}>{title}{content}</text>;
    const line = sketchLineDimensionLayout(dimension, entity, unitPerPixel);
    if (line) {
      const at = toScreen(line.label.point[0], line.label.point[1]);
      return <g key={dimension.id} data-sketch-dimension-id={dimension.id} data-dimension-value={dimension.value}
        data-dimension-presentation={line.kind} data-dimension-placement="automatic" data-dimension-arrows-outside={line.arrowsOutside}>
        {line.extensionLines.map((extension, i) => <line key={i} data-dimension-extension={i}
          x1={extension.from[0]} y1={extension.from[1]} x2={extension.to[0]} y2={extension.to[1]}
          stroke="#000" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <line data-dimension-line="true" x1={line.dimensionLine.from[0]} y1={line.dimensionLine.from[1]}
          x2={line.dimensionLine.to[0]} y2={line.dimensionLine.to[1]}
          stroke="#000" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {line.arrowHeads.map((points, i) => <polygon key={i} data-dimension-arrow={i}
          points={points.map(point => point.join(',')).join(' ')} fill="#000" />)}
        {label(at, p => ({ fontSize: 16, transform: `translate(${p.x} ${p.y}) rotate(${line.label.angle})` }),
          { transform: `translate(${line.label.point.join(' ')}) rotate(${line.label.angle})` }, dimension.value.toFixed(2))}
      </g>;
    }
    if (dimension.type === 'diameter' && entity.type === 'circle') {
      const [x, centerY] = entity.data.center, y = -centerY, radius = entity.data.diameter / 2;
      const left = x - radius, right = x + radius, arrow = Math.min(9 * unitPerPixel, radius / 2), half = 2.5 * unitPerPixel;
      const at = toScreen(x, y - 7 * unitPerPixel);
      return <g key={dimension.id} data-sketch-dimension-id={dimension.id} data-dimension-value={dimension.value} data-dimension-presentation="diameter">
        <line x1={left} y1={y} x2={right} y2={y} stroke="#000" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={`M ${left} ${y} L ${left + arrow} ${y - half} L ${left + arrow} ${y + half} Z M ${right} ${y} L ${right - arrow} ${y - half} L ${right - arrow} ${y + half} Z`} fill="#000" />
        {label(at, p => ({ x: p.x, y: p.y, fontSize: 16 }), { x, y: y - 7 * unitPerPixel }, `Ø${dimension.value.toFixed(2)}`)}
      </g>;
    }
    // Radial/angular placement and unsupported endpoint semantics retain the
    // existing descriptive label; no unverified arc or witness geometry is invented.
    const anchor = sketchEntityAnchor(entity), y = -anchor[1] - unitPerPixel * (18 + (index % 3) * 17);
    const at = toScreen(anchor[0], y);
    return <g key={dimension.id} data-sketch-dimension-id={dimension.id} data-dimension-value={dimension.value}
      data-dimension-presentation="text-fallback">
      <line x1={anchor[0]} y1={-anchor[1]} x2={anchor[0]} y2={y + 3 * unitPerPixel}
        stroke="#71858e" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {label(at, p => ({ x: p.x, y: p.y, fontSize: 12, stroke: '#fff', strokeWidth: 3, paintOrder: 'stroke' }),
        { x: anchor[0], y, fontSize: 12 * unitPerPixel, stroke: '#fff', strokeWidth: 3 * unitPerPixel, paintOrder: 'stroke' }, description)}
    </g>;
  })}</>;
}
