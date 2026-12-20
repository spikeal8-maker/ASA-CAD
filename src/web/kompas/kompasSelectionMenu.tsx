import type { DocumentTreeProps } from '../DocumentTree';
import { clearPartSketchSelection, resolveSelectedPartSketchId, selectPartSketch } from '../PartSketchSelection';
import { M, S, type KompasMenuEntry } from './kompasMenuTypes';

/** Route named selections through the same callbacks as the tree and 3D view. */
export function selectionMenu(tree: DocumentTreeProps | null, busy: boolean, cancel?: () => void): KompasMenuEntry[] {
  if (!tree || tree.document.kind !== 'part') return [];
  const { document, onSelectBody, onSelectPlane } = tree;
  const model = busy || !!tree.activeSketchId;
  const selectBody = (id: DocumentTreeProps['selectedBodyId']) => {
    clearPartSketchSelection(document);
    onSelectBody(id);
  };
  return [
    ...(cancel ? [M('Выбрать объект', {
      ck: () => !busy, a: () => { if (busy) cancel(); },
    })] : []),
    M('Снять выделение', { a: () => selectBody(null) }),
    M('Тело', {
      i: 'ts_solid', d: model || !document.bodies.length,
      s: () => document.bodies.map(body => M(body.name, {
        ck: () => tree.selectedBodyId === body.id, a: () => selectBody(body.id),
      })),
    }),
    M('Плоскость', {
      i: 'plane', d: !onSelectPlane || !!tree.activeSketchId || busy,
      s: () => document.origin.planes.map(plane => M('Плоскость ' + plane, {
        ck: () => tree.selectedPlane === plane, a: () => {
          clearPartSketchSelection(document);
          onSelectPlane?.(plane);
        },
      })),
    }),
    M('Эскиз', {
      i: 'ts_sketch', d: model || !document.sketches.length,
      s: () => document.sketches.map(sketch => M(sketch.name, {
        ck: () => resolveSelectedPartSketchId(document) === sketch.id,
        a: () => { onSelectBody(null); selectPartSketch(document, sketch.id); },
      })),
    }),
    S,
  ];
}

export function editSketchItem(tree: DocumentTreeProps | null, busy: boolean) {
  const selected = resolveSelectedPartSketchId(tree?.document);
  return M('Редактировать', {
    i: 'pipette', d: !selected || !!tree?.activeSketchId || busy,
    a: () => { if (selected) tree?.onEditSketch(selected); },
  });
}
