import {useWrapText} from './WrapText';
import { useDirectDrop } from './useDirectDrop';
import {useTileDrag} from './useTileDrag';
import { useSurface } from './Surface';
import { floor, world } from '../../contracts/spatial';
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
  const field=useSurface(tool,'asa-mat:'+doc.documentId);
  const surface={...field,reset(){
    if(draft&&draft.z!==undefined&&!draft.edit){
      const {basis,...value}=draft.value;
      modify({...draft,value,z:0});
    }
    field.reset();
  }};
  const step=field.mat.snap;
  const snap=(snap:number)=>field.save({...field.mat,snap});
  const objects=useObjects(props,tool,step,surface.plane);
  const free=objects.active;
  useLayoutEffect(()=>{
    if(!free&&(field.selecting||field.plane!==floor))field.reset();
  },[free,field.plane,field.selecting]);
  const direct=useDirectDrop(props,tool,objects,step,surface.plane,modify);
  const drag=useTileDrag(choose,free,(x,y)=>tool.pick(x,y,step),surface.plane,tool.float,direct.locate);
  const [inline,previewText]=useState<Draft>();
  const live=draft??(inline?.edit===objects.one?.id?inline:undefined);
  const scene=useMemo(()=>free?objectScene(props.model):props.model,[props.model,free]);
  const ruler = useRuler(tool.ruler,tool.pick,step,surface.plane,free);
  // A newly opened object tool takes over the canvas from measuring or face picking.
  useLayoutEffect(()=>{
    if(!objects.panel&&!objects.field&&!draft)return;
    if(field.selecting)field.pick(false);
    if(ruler.active)ruler.stop();
  },[objects.panel,objects.field,draft,field.selecting,ruler.active]);
  const wrap=useWrapText(objects,tool.view,props,previewText,
    free&&!draft&&!direct.armed&&!ruler.active&&!surface.selecting&&!objects.field);
  const grid=surface.mat.visible;
  const toggle=(visible:boolean)=>surface.save({...surface.mat,visible});
  const body = doc.bodies[0]?.id;
  const [tint, color] = useState(() => tintFor(doc.documentId, body));
  useLayoutEffect(()=>color(tintFor(doc.documentId, body)),[doc.documentId, body]);
  useLayoutEffect(()=>{
    tool.update({waiting:direct.waiting,mat:surface.mat,plane:surface.plane, pending: busy ? null : live?.value ?? null, tint, color: live?.color ?? tint, grid,
      colors:objects.colors,z:live?.z,edit:live?.edit });
  }, [tool,direct.waiting,live,tint,busy,grid,surface.mat,surface.plane,objects.colors]);
  // Keep the released rotation visible while the solid rebuilds. Clear it on rollback, too.
  useLayoutEffect(()=>{if(!busy)tool.view.restore();},[tool,busy]);
  function close() { modify(undefined); select(''); inspect(false); }
  useEffect(()=>{
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (!busy||direct.waiting.length>0) && !document.querySelector('dialog[open]')) { surface.pick(false);surface.show(false);if (draft) close(); direct.cancel(); drag.cancelDrag(); if (ruler.active) ruler.stop(); }
    };
    window.addEventListener('keydown', escape);
    return ()=>window.removeEventListener('keydown', escape);
  },[busy,draft,ruler.active]);
  function paint(hex: string) {
    if (body) rememberTint(doc.documentId, body, hex);
    color(hex);
  }
  function choose(tile: Tile, x?: number, y?: number) {
    if (busy&&!direct.waiting.length) return;
    if(free){
      if(draft){setNotice('Завершите изменение фигуры или закройте параметры');return;}
      ruler.stop();surface.pick(false);
      direct.begin(tile,x,y);
      return;
    }
    const hit = x !== undefined && y !== undefined ? tool.pick(x, y, step) : { x: 0, y: 0 };
    if (!hit) { setNotice('Разверните вид к рабочей плоскости'); return; }
    ruler.stop();
    surface.pick(false);
    const value={...tile.value,x:hit.x,y:turned(tile.value.kind)?0:hit.y};
    modify({value,color:body?tint:tile.color});
    select(tile.name);
    setNotice(!free&&turned(value.kind) ? 'Выберите положение вдоль оси X' : 'Укажите центр на сетке или введите координаты');
  }
  function place(e: PointerEvent) {
    if (busy || !draft || !e.isPrimary || !(e.target instanceof HTMLCanvasElement)) return;
    if(free){
      if(e.type==='pointerdown'&&e.button===0){e.stopPropagation();close();objects.pick();}
      return;
    }
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return;
      e.target.setPointerCapture(e.pointerId);
    } else if (!(e.buttons & 1) || !e.target.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const hit = tool.pick(e.clientX,e.clientY,step);
    if (!hit) { setNotice('Разверните вид к рабочей плоскости или нажмите «Сверху»'); return; }
    const [x,y]=world(surface.plane,[hit.x,hit.y,0]);
    const value = { ...draft.value, x, y: !free&&turned(draft.value.kind) ? 0 : y };
    modify({...draft,value});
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
    direct.cancel();
    const item=member??root;
    if(item.children){objects.tab('members');objects.open(true);return;}
    ruler.stop();
    modify({value:item.shape,color:item.color,z:item.z,edit:item.id,name:item.name,source:JSON.stringify(root)});
  }
  return { ...drag,direct,surface,objects,wrap,scene,free,edit,draft,previewText,modify, choose, selected:direct.armed?.name??selected, close, paint, tint, inspect, show, step, snap, grid, toggle,
    ruler, frame:tool.frame,cube: tool.cube, grips: tool.grips, attach: tool.attach, place, duplicate, canRepeat: !!previous,
    submit: () => { if (draft) void run(()=>commit(draft)); } };
}
