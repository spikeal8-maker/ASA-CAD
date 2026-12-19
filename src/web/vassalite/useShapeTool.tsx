import type { Block } from '../../contracts/objects';
import { objectScene } from './arrange';
import { useObjects } from './useObjects';
import { useRuler } from './Ruler';
import { useMemo, useEffect, useLayoutEffect, useState, type PointerEvent } from 'react';
import { turned } from '../../contracts/primitive';
import type { ShapeProps } from './ShapePanel';
import type { Draft } from './Inspector';
import { createPlacement } from './Placement';
import { rememberTint, tintFor, type Tile, titleFor } from './catalog';

export function useShapeTool(props:ShapeProps) {
  const { app,doc,busy,clearSelection,run,setNotice }=props;
  const [tool] = useState(createPlacement);
  const [draft, modify] = useState<Draft>();
  const [previous, repeat] = useState<Draft>();
  const [selected, select] = useState('');
  const [show, inspect] = useState(true);
  const [step, snap] = useState(1);
  const objects=useObjects(props,tool,step);
  const free=objects.active;
  const scene=useMemo(()=>free?objectScene(props.model):props.model,[props.model,free]);
  const ruler = useRuler(tool.ruler,tool.pick,step);
  const [grid, toggle] = useState(true);
  const body = doc.bodies[0]?.id;
  const [tint, color] = useState(() => tintFor(doc.documentId, body));
  useLayoutEffect(()=>color(tintFor(doc.documentId, body)),[doc.documentId, body]);
  useLayoutEffect(()=>{
    tool.update({ pending: busy ? null : draft?.value ?? null, tint, color: draft?.color ?? tint, grid,
      colors:objects.colors,z:draft?.z,edit:draft?.edit });
  }, [tool,draft,tint,busy,grid,objects.colors]);
  function close() { modify(undefined); select(''); inspect(false); }
  useEffect(()=>{
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !document.querySelector('dialog[open]')) { if (draft) close(); if (ruler.active) ruler.stop(); }
    };
    window.addEventListener('keydown', escape);
    return ()=>window.removeEventListener('keydown', escape);
  },[busy,draft,ruler.active]);
  function paint(hex: string) {
    if (body) rememberTint(doc.documentId, body, hex);
    color(hex);
  }
  function choose(tile: Tile, x?: number, y?: number) {
    if (busy) return;
    const hit = x !== undefined && y !== undefined ? tool.pick(x, y, step) : { x: 0, y: 0 };
    if (!hit) { setNotice('Перетащите фигуру внутрь рабочей плоскости'); return; }
    ruler.stop();
    const value = { ...tile.value, x: hit.x, y: !free&&turned(tile.value.kind) ? 0 : hit.y };
    if(free)objects.pick();
    modify(free?{value,color:tile.color,z:0,name:tile.name+' '+(objects.items.length+1)}:{ value, color: body ? tint : tile.color });
    select(tile.name);
    setNotice(!free&&turned(value.kind) ? 'Выберите положение вдоль оси X' : 'Укажите центр на сетке или введите координаты');
  }
  function place(e: PointerEvent) {
    if (busy || !draft || !e.isPrimary || !(e.target instanceof HTMLCanvasElement)) return;
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return;
      e.target.setPointerCapture(e.pointerId);
    } else if (!(e.buttons & 1) || !e.target.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const hit = tool.pick(e.clientX,e.clientY,step);
    if (!hit) { setNotice('Выберите точку на сетке. Для вида сверху нажмите «Верх»'); return; }
    const value = { ...draft.value, x: hit.x, y: !free&&turned(draft.value.kind) ? 0 : hit.y };
    modify({...draft, value});
    setNotice('Центр X ' + value.x + ' · Y ' + value.y + ' мм');
  }
  async function commit(current: Draft) {
    const { value } = current;
    if(current.z!==undefined){
      await objects.apply(current);
      close();
      return;
    }
    const original = app.getModelVolume?.();
    clearSelection();
    const result = await app.execute({ id: 'feature.primitive', payload: value });
    if (!result.ok) throw Error(result.error?.message ?? 'Не удалось добавить фигуру');
    const part = app.getDocument();
    const feature = result.createdIds?.[0];
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    if (part.kind !== 'part' || part !== app.getDocument() || part.features.at(-1)?.id !== feature) return;
    const volume = app.getModelVolume?.();
    const unchanged = original != null && volume != null && Math.abs(original - volume) < 1e-8;
    if (!rebuilt.ok || unchanged || (volume != null && volume <= 0)) {
      const rollback = await app.discardLastChange?.();
      if (!rollback?.ok) throw Error('Проверьте результат операции и отмените изменение');
      throw Error(unchanged ? value.cut ? 'Вырез не пересекает деталь' : 'Фигура уже внутри детали'
        : 'Не удалось построить фигуру. Проверьте пересечение и размеры');
    }
    if (!value.cut) {
      rememberTint(part.documentId, part.bodies[0].id, current.color);
      color(current.color);
    }
    repeat(current);
    close();
    inspect(true);
    setNotice((value.cut ? 'Вырез' : 'Фигура') + ' · ' + titleFor(value));
  }
  function duplicate() {
    if (!previous || busy) return;
    ruler.stop();
    const value = { ...previous.value, x: previous.value.x + 10 };
    modify({value, color:tint});
    select(titleFor(value));
  }
  function edit(member?:Block){
    const root=objects.one;
    if(!root||!objects.allowed)return;
    const item=member??root;
    if(item.children){objects.tab('members');objects.open(true);return;}
    ruler.stop();
    modify({value:item.shape,color:item.color,z:item.z,edit:item.id,name:item.name,source:JSON.stringify(root)});
  }
  return { objects,scene,free,edit,draft, modify, choose, selected, close, paint, tint, inspect, show, step, snap, grid, toggle,
    ruler, cube: tool.cube, grips: tool.grips, attach: tool.attach, place, duplicate, canRepeat: !!previous,
    submit: () => { if (draft) void run(()=>commit(draft)); } };
}
