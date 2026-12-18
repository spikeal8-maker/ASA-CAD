import React, { useEffect, useState } from 'react';
import type { CadPlaneName } from '../contracts/commands';
import type { CadDocument } from '../contracts/document';
import type { CadBodyId, CadDimensionId, CadSketchId } from '../contracts/ids';
import type { CadSketch } from '../contracts/sketch';
import { CadIcon, type CadIconName } from './CadIcon';
import { dimensionLabel, dimensionUnit } from './SketchDimensionPresentation';
import { SketchTreeBranch } from './SketchTreeBranch';

export interface DocumentTreeProps {
  document: CadDocument;
  selectedBodyId: CadBodyId | null;
  activeSketchId: CadSketchId | null;
  onSelectBody(id: CadBodyId | null): void;
  onEditSketch(id: CadSketchId): void;
  onEditDimension(id: CadDimensionId): void;
  /** Shared Part selection: the same origin plane state as scene and parameters. */
  selectedPlane?: CadPlaneName | null;
  onSelectPlane?(plane: CadPlaneName): void;
}

export function DocumentTree({
  document,
  selectedBodyId,
  activeSketchId,
  onSelectBody,
  onEditSketch,
  onEditDimension,
  selectedPlane = null,
  onSelectPlane,
}: DocumentTreeProps) {
  const [selectedSketchId, setSelectedSketchId] = useState<CadSketchId | null>(null);
  const [partExpanded, setPartExpanded] = useState(true);
  const [originExpanded, setOriginExpanded] = useState(true);

  useEffect(() => setSelectedSketchId(null), [document]);
  useEffect(() => {
    setPartExpanded(true);
    setOriginExpanded(true);
  }, [document.documentId]);

  const selectedSketch = document.kind === 'part'
    && selectedSketchId
    && document.sketches.some((item) => item.id === selectedSketchId)
      ? selectedSketchId
      : null;
  const dimensionOwnerCounts = document.kind === 'part'
    ? countDimensionOwners(document.sketches)
    : new Map<CadDimensionId, number>();
  const ownershipIssues = document.kind === 'part'
    ? document.dimensions.filter((dimension) => (dimensionOwnerCounts.get(dimension.id) ?? 0) !== 1)
    : [];

  return (
    <div className="tree-panel" data-selected-sketch-id={selectedSketch ?? ''}>
      <div className="panel-title-row">
        <strong>Дерево</strong>
        <button type="button" title="Параметры дерева">⋯</button>
      </div>
      <div className="tree-search"><CadIcon name="search" size={14} /><input placeholder="Найти в дереве" /></div>
      <div className="tree-root">
        {document.kind === 'part' ? (
          <>
            <TreeBranchRow
              branchId="part-root"
              depth={0}
              icon={kindIcon(document.kind)}
              label={document.title}
              bold
              expanded={partExpanded}
              onToggle={() => setPartExpanded((value) => !value)}
            />
            {partExpanded && (
              <>
                <TreeBranchRow
                  branchId="origin"
                  depth={1}
                  icon="origin"
                  label="Начало координат"
                  expanded={originExpanded}
                  eyeClosed
                  onToggle={() => setOriginExpanded((value) => !value)}
                />
                {originExpanded && document.origin.planes.map((plane) => (
                  <TreeRow
                    key={plane}
                    depth={2}
                    icon="plane"
                    label={`Плоскость ${plane}`}
                    nodeId={`plane-${plane.toLowerCase()}`}
                    planeId={plane}
                    selected={plane === selectedPlane}
                    eye={plane === selectedPlane ? 'open' : 'closed'}
                    onClick={onSelectPlane ? () => onSelectPlane(plane) : undefined}
                  />
                ))}
                {document.sketches.map((sketch) => (
                  <SketchTreeBranch
                    key={sketch.id}
                    sketch={sketch}
                    dimensions={document.dimensions.filter(
                      (dimension) => sketch.dimensionIds.includes(dimension.id)
                        && dimensionOwnerCounts.get(dimension.id) === 1,
                    )}
                    selected={sketch.id === activeSketchId || sketch.id === selectedSketch}
                    showEdit={sketch.id === selectedSketch}
                    onSelect={() => setSelectedSketchId(sketch.id)}
                    onEdit={() => onEditSketch(sketch.id)}
                    onEditDimension={onEditDimension}
                  />
                ))}
                {ownershipIssues.map((dimension) => {
                  const ownerCount = dimensionOwnerCounts.get(dimension.id) ?? 0;
                  return (
                    <TreeRow
                      key={dimension.id}
                      depth={1}
                      icon="info"
                      label={`${ownerCount === 0 ? 'Несвязанный размер' : 'Конфликт владельца размера'}: ${dimensionLabel(dimension.name, dimension.type)}: ${dimension.value} ${dimensionUnit(dimension.type)}`}
                      nodeId={`dimension-ownership-${dimension.id}`}
                      eye="none"
                    />
                  );
                })}
                {document.features.map((feature) => (
                  <TreeRow key={feature.id} depth={1} icon="feature" label={feature.name} />
                ))}
                {document.bodies.map((body) => (
                  <TreeRow
                    key={body.id}
                    depth={1}
                    icon="body"
                    label={body.name}
                    selected={body.id === selectedBodyId}
                    bodyId={body.id}
                    onClick={() => onSelectBody(body.id)}
                  />
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <TreeRow depth={0} icon={kindIcon(document.kind)} label={document.title} bold />
            {document.kind === 'assembly' && <TreeRow depth={1} icon="assembly" label={`Компоненты · ${document.occurrences.length}`} muted />}
            {document.kind === 'drawing' && <TreeRow depth={1} icon="drawing" label={`Листы · ${document.sheets.length}`} muted />}
            {document.kind === 'fragment' && <TreeRow depth={1} icon="drawing" label={`Объекты · ${document.entities.length}`} muted />}
            {document.kind === 'specification' && <TreeRow depth={1} icon="tree" label={`Разделы · ${document.sections.length}`} muted />}
            {document.kind === 'text' && <TreeRow depth={1} icon="text" label={`Страницы · ${document.pages.length}`} muted />}
          </>
        )}
      </div>
    </div>
  );
}

function countDimensionOwners(sketches: readonly CadSketch[]): Map<CadDimensionId, number> {
  const counts = new Map<CadDimensionId, number>();
  for (const sketch of sketches) {
    for (const id of new Set(sketch.dimensionIds)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

function TreeBranchRow(props: {
  branchId: 'part-root' | 'origin';
  depth: number;
  icon: CadIconName;
  label: string;
  bold?: boolean;
  expanded: boolean;
  eyeClosed?: boolean;
  onToggle(): void;
}) {
  return (
    <div
      className={`tree-row tree-branch-row ${props.bold ? 'bold' : ''}`}
      style={{ paddingInlineStart: 10 + props.depth * 18 }}
      data-tree-branch={props.branchId}
    >
      <button
        className="tree-disclosure"
        type="button"
        data-tree-disclosure={props.branchId}
        aria-label={`${props.expanded ? 'Свернуть' : 'Развернуть'} ${props.label}`}
        aria-expanded={props.expanded}
        onClick={props.onToggle}
      >
        <CadIcon name="chevron" size={11} />
      </button>
      <TreeEye closed={props.eyeClosed} />
      <span className="tree-icon"><CadIcon name={props.icon} size={15} /></span>
      <span className="tree-label">{props.label}</span>
    </div>
  );
}

function TreeRow(props: {
  depth: number;
  icon: CadIconName;
  label: string;
  muted?: boolean;
  bold?: boolean;
  selected?: boolean;
  bodyId?: CadBodyId;
  planeId?: CadPlaneName;
  nodeId?: string;
  eye?: 'open' | 'closed' | 'none';
  onClick?: () => void;
}) {
  return (
    <button
      className={`tree-row ${props.muted ? 'muted' : ''} ${props.bold ? 'bold' : ''} ${props.onClick ? 'interactive' : ''} ${props.selected ? 'selected' : ''}`}
      type="button"
      style={{ paddingInlineStart: 10 + props.depth * 18 }}
      onClick={props.onClick}
      data-body-id={props.bodyId}
      data-plane-id={props.planeId}
      data-tree-node={props.nodeId}
      aria-pressed={props.bodyId || props.planeId ? Boolean(props.selected) : undefined}
    >
      <span className="tree-chevron" aria-hidden="true" />
      {props.eye !== 'none' && <TreeEye closed={props.eye === 'closed'} />}
      <span className="tree-icon"><CadIcon name={props.icon} size={15} /></span>
      <span className="tree-label">{props.label}</span>
    </button>
  );
}

/** Visibility-state glyph of the Fusion browser; presentation only, real geometry stays in the document. */
function TreeEye({ closed = false }: { closed?: boolean }) {
  return <span className="tree-eye" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
      {closed && <path d="m4 4 16 16" />}
    </svg>
  </span>;
}

function kindIcon(kind: CadDocument['kind']): CadIconName {
  switch (kind) {
    case 'part': return 'part';
    case 'assembly': return 'assembly';
    case 'drawing':
    case 'fragment': return 'drawing';
    case 'specification': return 'tree';
    case 'text': return 'text';
  }
}
