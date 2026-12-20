import React from 'react';
import type { CadPlaneName } from '../../contracts/commands';
import { selectPartSketch, useSelectedPartSketchId } from '../PartSketchSelection';
import type { CadDimensionId } from '../../contracts/ids';
import type { CadSketch, CadSketchEntity } from '../../contracts/sketch';
import type { DocumentTreeProps } from '../DocumentTree';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';
import { GuideEye } from './KompasGuides';
import { KIcon } from './KompasIcon';
import { TreeDetails, TreeTools, useTreeTools } from './KompasTreeTools';
import { treeModel } from './kompasTreeData';
import { useFeatureEditor } from '../useFeatureEditor';

const PLANE_ICON_CLASS: Record<CadPlaneName, string> = { XY: 'k-ic-xy', XZ: 'k-ic-zx', YZ: 'k-ic-zy' };
const FEATURE_ICON: Record<string, string> = { extrude: 'extrude', 'cut-extrude': 'cut', fillet: 'fillet', chamfer: 'chamfer3d', shell: 'shell', draft: 'draft', 'full-fillet': 'fullfillet', 'face-prism': 'moveface', revolve: 'rotate', 'cut-revolve': 'rotate' };

interface RowProps {
  depth: number;
  icon: string;
  iconClass?: string;
  label: string;
  expanded?: boolean;
  onToggle?(): void;
  disclosure?: Record<string, string>;
  selected?: boolean;
  guide?: CadPlaneName | 'origin';
  dot?: boolean;
  aux?: string;
  onClick?(): void;
  onDoubleClick?(): void;
  data?: Record<string, string | undefined>;
  children?: React.ReactNode;
}

/** KOMPAS tree row with visibility and auxiliary columns. */
function Row(props: RowProps) {
  const hasToggle = props.expanded !== undefined;
  return (
    <div
      className={`k-tree-row${props.selected ? ' k-sel' : ''}`}
      role="treeitem"
      aria-level={props.depth + 1}
      aria-selected={Boolean(props.selected)}
      aria-expanded={hasToggle ? props.expanded : undefined}
      tabIndex={props.onClick ? 0 : undefined}
      onKeyDown={e => {
        if (e.target !== e.currentTarget || !props.onClick || !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        props.onClick();
      }}
      onClick={props.onClick}
      onDoubleClick={props.onDoubleClick}
      {...props.data}
    >
      <span className="k-c-eye">
        {props.guide && <GuideEye name={props.guide} label={props.label} />}
      </span>
      <span className="k-c-aux">{props.aux ?? ''}</span>
      <span className="k-c-main" style={{ paddingLeft: 6 + props.depth * 14 }}>
        {hasToggle ? (
          <button type="button" className="k-tri" {...props.disclosure} aria-expanded={props.expanded} aria-label={`${props.expanded ? 'Свернуть' : 'Развернуть'} ${props.label}`}
            onClick={(event) => { event.stopPropagation(); props.onToggle?.(); }}>
            <KIcon name="caret" size={9} />
          </button>
        ) : <span className="k-tri-sp" />}
        <KIcon name={props.icon} size={16} className={props.iconClass} />
        {props.dot && <span className="k-odot">●</span>}
        <span className="k-lbl" title={props.label}>{props.label}</span>
        {props.children}
      </span>
    </div>
  );
}

function entityName(entities: readonly CadSketchEntity[], index: number): string {
  const entity = entities[index]!;
  const ordinal = entities.slice(0, index + 1).filter((item) => item.type === entity.type).length;
  return `${entity.type === 'line' ? 'Отрезок' : entity.type === 'circle' ? 'Окружность' : 'Дуга'} ${ordinal}`;
}

/** Build tree of the KOMPAS shell over the real Part document and the shared selection. */
export function KompasTree(props: DocumentTreeProps) {
  const { document } = props;
  const part = document.kind === 'part' ? document : null;
  // Commands also mutate a live document in place. Build rows and their IDs from the same snapshot.
  const model = treeModel(part);
  const controls = useTreeTools();
  const editor = useFeatureEditor();
  const selectedSketch = useSelectedPartSketchId(document);
  const shared = props.activeSketchId ?? selectedSketch ?? props.selectedPlane ?? props.selectedBodyId;
  const [focus, setFocus] = React.useState<string | null>(null);
  React.useEffect(() => setFocus(null), [shared, document.documentId]);
  const selected = editor.editingId ?? focus ?? shared ?? 'root';
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const normalize = (s: string) => s.toLowerCase().replaceAll(',', '.').replaceAll('ё', 'е');
  const q = normalize(controls.query.trim());
  const { filter, structured, numbered } = controls;
  const parameters = filter === 'parameters';
  const visible = (s: string) => !q || normalize(s).includes(q);
  const show = (kind: string) => filter === 'all' || filter === kind;
  const scope = q || filter !== 'all' ? 'results:' : '';
  const isOpen = (key: string) => open[scope + key] ?? true;
  const toggle = (key: string) => setOpen(old => ({ ...old, [scope + key]: !isOpen(key) }));
  const expand = (value: boolean) => {
    const keys = ['root', 'origin', 'features', 'sketches', 'bodies', ...(part?.sketches.map(s => 'sketch:' + s.id) ?? [])];
    setOpen(old => ({ ...old, ...Object.fromEntries(keys.map(key => [scope + key, value || key === 'root'])) }));
  };
  const number = (id: string) => numbered ? String(model.numbers.get(id) ?? 0) : undefined;
  const rows: React.ReactNode[] = [];
  const title = part ? `${document.title} (Тел-${part.bodies.length})` : document.title;
  rows.push(
    <Row key="root" depth={0} icon="part" label={title} onClick={() => setFocus('root')}
      expanded={isOpen('root')} onToggle={() => toggle('root')} disclosure={{ 'data-tree-disclosure': 'part-root' }}
      data={{ 'data-tree-branch': 'part-root' }} />,
  );
  if (part && isOpen('root')) {
    const planes = part.origin.planes.filter(p => visible('Плоскость ' + p) || visible('Начало координат'));
    if (show('origin') && planes.length) {
      rows.push(<Row key="origin" depth={1} icon="origin" label="Начало координат" aux={number('origin')}
        expanded={isOpen('origin')} onToggle={() => toggle('origin')} guide="origin" dot
        disclosure={{ 'data-tree-disclosure': 'origin' }} data={{ 'data-tree-branch': 'origin' }} />);
      if (isOpen('origin')) for (const plane of planes) rows.push(
        <Row key={plane} depth={2} icon="planeTree" iconClass={PLANE_ICON_CLASS[plane]} label={'Плоскость ' + plane}
          guide={plane} selected={plane === selected} onClick={() => { setFocus(null); props.onSelectPlane?.(plane); }}
          data={{ 'data-plane-id': plane, 'data-tree-node': 'plane-' + plane.toLowerCase() }} />);
    }
    const entries = new Map<string, React.ReactNode>();
    const sketches: string[] = [], features: string[] = [], bodies: string[] = [];
    if (show('sketches') || parameters) for (const sketch of part.sketches) {
      const branch = sketchBranch(sketch);
      if (branch) { entries.set(sketch.id, branch); sketches.push(sketch.id); }
    }
    if (show('features') || parameters) for (const feature of part.features) {
      const editable = editor.canEdit(feature);
      const values = model.nodes.get(feature.id)!.properties.map(([k, v]) => k + ': ' + v)
        .filter(s => visible(s) || visible(feature.name));
      if (!values.length && (parameters || !visible(feature.name))) continue;
      features.push(feature.id);
      const edit = () => editor.edit(feature);
      entries.set(feature.id, <React.Fragment key={feature.id}>
        <Row depth={structured ? 2 : 1} icon={FEATURE_ICON[feature.type] ?? 'extrude'} label={feature.name}
          aux={number(feature.id)} selected={selected === feature.id} onClick={() => setFocus(feature.id)}
          onDoubleClick={editable ? edit : undefined} data={{ 'data-feature-id': feature.id }}>
          {editable && <button type="button" className="k-row-edit" data-feature-edit-id={feature.id}
            aria-label={'Редактировать ' + feature.name} data-tip="Редактировать операцию"
            onClick={e => { e.stopPropagation(); edit(); }}><KIcon name="pipette" size={14} /></button>}
        </Row>
        {(parameters || q) && values.map((label, i) =>
          <Row key={i} depth={structured ? 3 : 2} icon="params" label={label} onClick={() => setFocus(feature.id)} />)}
      </React.Fragment>);
    }
    if (show('bodies')) for (const body of part.bodies) {
      if (!visible(body.name)) continue;
      bodies.push(body.id);
      entries.set(body.id, <Row key={body.id} depth={structured ? 2 : 1} icon="ts_solid" label={body.name}
        selected={selected === body.id} onClick={() => { setFocus(null); props.onSelectBody(body.id); }}
        data={{ 'data-body-id': body.id }} />);
    }
    if (structured) {
      const section = (key: string, name: string, ids: string[]) => {
        if (!ids.length) return;
        rows.push(<Row key={key} depth={1} icon="collection" label={name} expanded={isOpen(key)}
          onToggle={() => toggle(key)} data={{ 'data-tree-section': key }} />);
        if (isOpen(key)) rows.push(...ids.map(id => entries.get(id)));
      };
      section('sketches', 'Эскизы', sketches);
      section('features', 'Операции', features);
      section('bodies', 'Тела', bodies);
    } else {
      for (const id of [...model.history, ...bodies]) if (entries.has(id)) rows.push(entries.get(id));
    }
    if (rows.length === 1 && scope) rows.push(<div key="empty" role="status" className="k-muted-note">Нет подходящих объектов</div>);
  }

  function sketchBranch(sketch: CadSketch): React.ReactNode {
    if (!part) return null;
    const key = `sketch:${sketch.id}`;
    const children: React.ReactNode[] = [];
    if (!parameters) sketch.entities.forEach((entity, index) => {
      const label = entityName(sketch.entities, index);
      if (visible(label)) children.push(<Row key={entity.id} depth={structured ? 3 : 2} icon={entity.type} label={label} data={{ 'data-tree-sketch-entity-id': entity.id, 'data-sketch-entity-type': entity.type }} />);
    });
    for (const dimension of part.dimensions.filter((item) => sketch.dimensionIds.includes(item.id))) {
      const label = `${dimensionLabel(dimension.name, dimension.type)}: ${dimension.value} ${dimensionUnit(dimension.type)}`;
      if (visible(label) || parameters && visible(sketch.name)) {
        children.push(<Row key={dimension.id} depth={structured ? 3 : 2} icon="dimlin" label={label} onClick={() => props.onEditDimension(dimension.id as CadDimensionId)} data={{ 'data-dimension-id': dimension.id }} />);
      }
    }
    if ((parameters || !visible(sketch.name)) && !children.length) return null;
    return (
      <div key={key} role="group" aria-label={sketch.name} data-sketch-branch-id={sketch.id}>
        <Row depth={structured ? 2 : 1} icon="ts_sketch" label={sketch.name} aux={number(sketch.id) ?? '∈'} selected={selected === sketch.id}
          expanded={isOpen(key)} onToggle={() => toggle(key)} disclosure={{ 'data-sketch-disclosure': sketch.id }}
          onClick={() => { setFocus(null); props.onSelectBody(null, undefined, sketch.name); selectPartSketch(document, sketch.id); }}
          onDoubleClick={() => props.onEditSketch(sketch.id)}
          data={{ 'data-tree-branch': key, 'data-sketch-id': sketch.id }}>
          {sketch.id === selected && sketch.id !== props.activeSketchId && (
            <button type="button" className="k-row-edit" data-sketch-edit-id={sketch.id} aria-label={`Редактировать ${sketch.name}`} data-tip="Редактировать эскиз (двойной щелчок)"
              onClick={(event) => { event.stopPropagation(); props.onEditSketch(sketch.id); }}>
              <KIcon name="pipette" size={14} />
            </button>
          )}
        </Row>
        {isOpen(key) && <div data-sketch-children={sketch.id}>{children}</div>}
      </div>
    );
  }

  return (
    <div className="k-tree-panel" data-selected-sketch-id={selectedSketch ?? ''}>
      <TreeTools {...controls} expand={expand} />
      <div className="k-tree-rows" role="tree" aria-label="Дерево построения">
        {rows}
        <div className="k-tree-end" aria-hidden="true" />
      </div>
      <TreeDetails model={model} id={selected} />
    </div>
  );
}
