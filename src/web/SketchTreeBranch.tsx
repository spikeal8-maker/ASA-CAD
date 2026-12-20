import { useEffect, useState } from 'react';
import type { CadDimension, CadSketch, CadSketchEntity } from '../contracts/sketch';
import type { CadDimensionId } from '../contracts/ids';
import { CadIcon, type CadIconName } from './CadIcon';
import { dimensionLabel, dimensionUnit } from './SketchDimensionPresentation';

interface SketchTreeBranchProps {
  sketch: CadSketch;
  dimensions: readonly CadDimension[];
  selected: boolean;
  showEdit: boolean;
  compact?: boolean;
  onSelect(): void;
  onEdit(): void;
  onEditDimension(id: CadDimensionId): void;
}

export function SketchTreeBranch(props: SketchTreeBranchProps) {
  const { sketch } = props;
  // Keep the solid browser short. Entering edit mode exposes sketch entities
  // and a saved dimension remains directly editable from the tree.
  const [override, setExpanded] = useState<boolean>();
  useEffect(() => { setExpanded(undefined); }, [props.compact]);
  const expanded = override ?? (!props.compact || props.dimensions.length > 0);
  return (
    <div className="tree-sketch-branch" data-sketch-branch-id={sketch.id}>
      <div
        className={`tree-row tree-branch-row tree-sketch-header ${props.selected ? 'selected' : ''}`}
        style={{ paddingInlineStart: 'var(--tree-row-inset, 28px)' }}
        data-tree-branch={`sketch:${sketch.id}`}
      >
        <button
          className="tree-disclosure"
          type="button"
          data-sketch-disclosure={sketch.id}
          aria-label={`${expanded ? 'Свернуть' : 'Развернуть'} ${sketch.name}`}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <CadIcon name="chevron" size={11} />
        </button>
        <span className="tree-eye" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.6" /></svg></span>
        <button
          className="tree-sketch-select"
          type="button"
          data-sketch-id={sketch.id}
          aria-pressed={props.selected}
          onClick={props.onSelect}
          onDoubleClick={(event) => { event.preventDefault(); props.onEdit(); }}
        >
          <span className="tree-icon"><CadIcon name="sketch" size={15} /></span>
          <span className="tree-label" title={sketch.name}>{sketch.name}</span>
        </button>
        {props.showEdit && (
          <button
            className="tree-sketch-edit"
            type="button"
            data-sketch-edit-id={sketch.id}
            aria-label={`Редактировать ${sketch.name}`}
            title="Редактировать эскиз (двойной щелчок)"
            onClick={props.onEdit}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" /><path d="m13.5 7.5 3 3" /></svg>
          </button>
        )}
      </div>
      {expanded && (
        <div className="tree-sketch-children" data-sketch-children={sketch.id}>
          {sketch.entities.map((entity, index) => (
            <SketchLeafRow
              key={entity.id}
              icon={entityIcon(entity)}
              label={entityLabel(sketch.entities, index)}
              entityId={entity.id}
              entityType={entity.type}
            />
          ))}
          {props.dimensions.map((dimension) => (
            <SketchLeafRow
              key={dimension.id}
              icon={dimensionIcon(dimension)}
              label={`${dimensionLabel(dimension.name, dimension.type)}: ${dimension.value} ${dimensionUnit(dimension.type)}`}
              dimensionId={dimension.id}
              onClick={() => props.onEditDimension(dimension.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SketchLeafRow(props: {
  icon: CadIconName;
  label: string;
  entityId?: string;
  entityType?: CadSketchEntity['type'];
  dimensionId?: CadDimensionId;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="tree-chevron" aria-hidden="true" />
      <span className="tree-eye" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.6" /></svg></span>
      <span className="tree-icon"><CadIcon name={props.icon} size={15} /></span>
      <span className="tree-label">{props.label}</span>
    </>
  );
  const common = {
    className: `tree-row ${props.onClick ? 'interactive' : ''}`,
    style: { paddingInlineStart: 'var(--tree-row-inset, 46px)' },
    'data-tree-sketch-entity-id': props.entityId,
    'data-sketch-entity-type': props.entityType,
    'data-dimension-id': props.dimensionId,
  } as const;
  if (props.onClick) {
    return <button type="button" {...common} onClick={props.onClick}>{content}</button>;
  }
  return <div {...common}>{content}</div>;
}

function entityLabel(entities: readonly CadSketchEntity[], index: number): string {
  const entity = entities[index];
  const ordinal = entities.slice(0, index + 1).filter((item) => item.type === entity.type).length;
  switch (entity.type) {
    case 'line': return `Отрезок ${ordinal}`;
    case 'circle': return `Окружность ${ordinal}`;
    case 'arc': return `Дуга ${ordinal}`;
  }
}

function entityIcon(entity: CadSketchEntity): CadIconName {
  switch (entity.type) {
    case 'line': return 'line';
    case 'circle': return 'circle';
    case 'arc': return 'arc';
  }
}

function dimensionIcon(dimension: CadDimension): CadIconName {
  if (dimension.type === 'diameter') return 'diameter';
  if (dimension.type === 'radius') return 'radius';
  if (dimension.type === 'angular') return 'angle';
  return 'dimension';
}
