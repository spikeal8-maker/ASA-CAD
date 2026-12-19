import { useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadPartDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import { createCadUiActions } from '../CadUiAction';
import { catalog, type Tile } from './catalog';
import { Thumbnail } from './Thumbnail';
import { ToolIcon } from './ToolIcon';

export interface ShapeProps {
  doc: CadPartDocument;
  app: CadApplication;
  model: CadRenderModel | null;
  busy: boolean;
  run(operation: () => Promise<void>): Promise<void>;
  clearSelection(): void;
  setNotice(message: string): void;
}

interface Props extends ShapeProps {
  selected?: string;
  choose(tile: Tile, x?: number, y?: number): void;
}

export function ShapePanel(props: Props) {
  const [query, search] = useState('');
  const [group, filter] = useState('all');
  const items = catalog.filter(t => (group === 'all' || (group === 'cut') === t.value.cut) &&
    t.name.toLowerCase().includes(query.trim().toLowerCase()));
  const availability = props.app.getCommandAvailability('feature.primitive');
  return <aside aria-label="Фигуры">
    <div className="a3-filter">
      <select aria-label="Категория фигур" value={group} onChange={e=>filter(e.target.value)}>
        <option value="all">Основные фигуры</option>
        <option value="solid">Тела</option><option value="cut">Отверстия</option>
      </select>
      <label><ToolIcon name="search"/><input type="search" aria-label="Поиск фигур"
        placeholder="Поиск фигур" value={query} onChange={e=>search(e.target.value)}/></label>
    </div>
    <div className="a3-list">
      {!items.length && <span>Фигуры не найдены</span>}
      {items.map(tile => {
        const id = 'feature.primitive';
        const [action] = createCadUiActions([
          { id, labelRu: tile.name, milestone: 'U2', status: 'implemented', backendCommand: id },
        ], { [id]: { enabled: !props.busy && availability.enabled, execute: () => props.choose(tile) } });
        return <button key={tile.name} className="a3-tile" disabled={!action.enabled} data-command-id={id}
          aria-pressed={props.selected === tile.name} aria-label={tile.name} title={tile.name} onClick={()=>action.execute()}
          draggable onDragStart={e=>{
            e.dataTransfer.effectAllowed = 'copy';
            e.dataTransfer.setData('application/x-asa-shape', tile.name);
          }}>
          <Thumbnail tile={tile}/><span>{tile.name === 'Прямоугольный вырез' ? 'Вырез' : tile.name}</span>
        </button>;
      })}
    </div>
  </aside>;
}
